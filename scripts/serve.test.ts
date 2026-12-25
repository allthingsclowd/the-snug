/** Runs the real production entry as its own process. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = mkdtempSync(join(tmpdir(), 'snug-web-'));
writeFileSync(join(web, 'index.html'), '<!doctype html><title>The Snug</title>');

const children: ReturnType<typeof spawn>[] = [];
afterEach(() => { for (const c of children.splice(0)) c.kill('SIGKILL'); });

function serve(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'scripts/serve.ts')], { env: { PATH: process.env.PATH ?? '', PORT: '0', SNUG_WEB: web, ...env } });
  children.push(child);
  let out = '';
  const exit = new Promise<number | null>((done) => child.on('exit', done));
  const open = new Promise<number>((done, fail) => {
    const see = (d: Buffer) => {
      out += String(d);
      const m = /open on 127\.0\.0\.1:(\d+)/.exec(out);
      if (m) done(Number(m[1]));
    };
    child.stdout!.on('data', see);
    child.stderr!.on('data', see);
    void exit.then((code) => fail(new Error(`Stopped with ${code}: ${out}`)));
  });
  open.catch(() => undefined);
  return { child, exit, open, out: () => out };
}

const get = (port: number, path: string, method = 'GET', body?: string, cookie = '') => new Promise<{ status: number; body: string; cookie: string }>((done, fail) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers: { host: 'cards.example', origin: 'https://cards.example', 'x-forwarded-proto': 'https', cookie } }, (res) => {
    let text = '';
    res.on('data', (d) => (text += String(d)));
    res.on('end', () => done({ status: res.statusCode!, body: text, cookie: (res.headers['set-cookie']?.[0] ?? '').split(';')[0]! }));
  });
  req.on('error', fail);
  req.end(body);
});

describe('the production server', () => {
  it('refuses to start without an https address or a data folder', async () => {
    const data = mkdtempSync(join(tmpdir(), 'snug-serve-'));
    for (const env of [{ SNUG_DATA: data }, { SNUG_DATA: data, SNUG_URL: 'http://cards.example' }, { SNUG_DATA: data, SNUG_URL: 'https://cards.example/app' }, { SNUG_URL: 'https://cards.example' }] as Record<string, string>[]) {
      const s = serve(env);
      expect(await s.exit).toBe(1);
      expect(s.out()).toMatch(/did not start/);
    }
  });

  it('gives phones in a voice chat the helpers it was told of, and won’t start with ones it can’t use', async () => {
    const env = { SNUG_DATA: mkdtempSync(join(tmpdir(), 'snug-serve-')), SNUG_URL: 'https://cards.example' };
    for (const bad of [{ SNUG_STUN: 'https://stun.example' }, { SNUG_RELAY: 'turns:turn.example:443?transport=tcp' }] as Record<string, string>[]) {
      const s = serve({ ...env, ...bad });
      expect(await s.exit).toBe(1);
      expect(s.out()).toMatch(/did not start/);
    }
    const s = serve({ ...env, SNUG_STUN: 'stun:one.example:3478, stun:two.example:3478', SNUG_RELAY: 'turns:turn.example:443?transport=tcp', SNUG_RELAY_SECRET: 'a secret for the test' });
    const port = await s.open;
    const secret = readFileSync(join(env.SNUG_DATA, 'owner-link'), 'utf8').trim().split('/').at(-1)!;
    const cookie = (await get(port, `/api/invites/${secret}/sit`, 'POST', '{"device":"Phone","name":"Pat"}')).cookie;
    const post = async (path: string, body: unknown) => JSON.parse((await get(port, path, 'POST', JSON.stringify(body), cookie)).body);
    const { id } = await post('/api/groups', { name: 'Family' });
    await post(`/api/groups/${id}`, { talk: true });
    const { iceServers } = await post(`/api/groups/${id}/talk`, { join: true });
    expect(iceServers[0]).toEqual({ urls: ['stun:one.example:3478', 'stun:two.example:3478'] });
    expect(iceServers[1]).toEqual({ urls: ['turns:turn.example:443?transport=tcp'], username: expect.stringMatching(/^\d+:/), credential: expect.any(String) });
    expect(JSON.stringify(iceServers) + s.out()).not.toContain('a secret for the test');
  });

  it('keeps the owner link in a private file and out of the log, and stops cleanly', async () => {
    const data = mkdtempSync(join(tmpdir(), 'snug-serve-'));
    const env = { SNUG_DATA: data, SNUG_URL: 'https://cards.example' };
    const s = serve(env);
    const port = await s.open;
    const file = join(data, 'owner-link');
    const link = readFileSync(file, 'utf8').trim();
    expect(link).toMatch(/^https:\/\/cards\.example\/#\/join\/[\w-]{43}$/);
    expect(statSync(file).mode & 0o077).toBe(0);
    const secret = link.split('/').at(-1)!;
    expect(s.out()).not.toContain(secret);
    expect(await get(port, '/healthz')).toMatchObject({ status: 200, body: '{"ok":true}' });
    expect((await get(port, '/test')).status).toBe(404);
    expect((await get(port, `/api/invites/${secret}/sit`, 'POST', '{"device":"Phone","name":"Pat"}')).status).toBe(200);
    s.child.kill('SIGTERM');
    expect(await s.exit).toBe(0);
    // Owned now: the next start removes the spent link.
    const again = serve(env);
    await again.open;
    expect(existsSync(file)).toBe(false);
  });
});
