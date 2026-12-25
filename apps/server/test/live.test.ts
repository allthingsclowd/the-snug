/** The real local server and its WebSocket live channel, over loopback. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { pretend } from '../src/core/index.ts';
import { startLocal } from '../src/local/server.ts';

type Local = Awaited<ReturnType<typeof startLocal>>;
let running: Local[] = [];
afterEach(async () => {
  for (const s of running) await s.close();
  running = [];
  vi.useRealTimers();
});

async function start(web: string | null = null): Promise<Local> {
  const s = await startLocal({ data: ':memory:', port: 0, host: '127.0.0.1', web, testPanel: false });
  running.push(s);
  return s;
}

function api(s: Local, token: string | null, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const base = `http://127.0.0.1:${s.port}`;
  return fetch(base + path, {
    method,
    headers: { origin: base, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).then(async (r) => ({ status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie') }));
}

/** Opens a live connection and says hello with `token`. */
function connect(s: Local, token: string | null, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/live`, { headers: { origin: `http://127.0.0.1:${s.port}`, ...headers } });
  const got: any[] = [];
  const closed = new Promise<number>((done) => ws.on('close', (code) => done(code)));
  const ready = new Promise<void>((done, fail) => {
    ws.on('message', (data) => {
      const m = JSON.parse(String(data));
      if (m.t === 'ready') done();
      else got.push(m);
    });
    ws.on('close', () => fail(new Error('closed before ready')));
  });
  ready.catch(() => undefined);
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token })));
  return { ws, got, closed, ready };
}

const settle = () => new Promise((done) => setTimeout(done, 150));

describe('the live channel', () => {
  it('sends a device only what it may hear, and closes a removed device', async () => {
    const s = await start();
    const pat = await pretend.person(s.ports, 'Pat', { owner: true });
    const mary = await pretend.person(s.ports, 'Mary');
    const g = (await api(s, pat.token, 'POST', '/api/groups', { name: 'Family' })).body.id as string;
    await pretend.addToGroup(s.ports, g, mary);
    const link = await api(s, mary.token, 'POST', '/api/me/devices');
    const sit = await api(s, null, 'POST', `/api/invites/${link.body.secret}/sit`, { device: 'iPad' });
    const tablet = decodeURIComponent(/snug=([^;]+)/.exec(sit.cookie!)![1]!);

    const main = connect(s, mary.token);
    const waiting = connect(s, tablet);
    await Promise.all([main.ready, waiting.ready]);
    await api(s, pat.token, 'POST', `/api/groups/${g}/messages`, { text: 'Hello Mary' });
    await settle();
    expect(main.got.some((m) => m.t === 'message' && m.message.text === 'Hello Mary')).toBe(true);
    expect(waiting.got.filter((m) => m.groupId !== null)).toEqual([]);

    const pending = (await api(s, mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
    await api(s, mary.token, 'POST', `/api/me/devices/${pending.id}/remove`);
    expect(await waiting.closed).toBe(4003);
    expect(main.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('treats a garbled cookie as signed out and keeps running', async () => {
    const s = await start();
    const c = connect(s, null, { cookie: 'snug=%E0' });
    expect(await c.closed).toBe(4003);
    expect((await api(s, null, 'GET', '/api/me')).status).toBe(401);
  }, 10_000);
});

describe('voice chat', () => {
  it('passes introductions over the live channel, and notices by itself when a phone has gone quiet', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const s = await start();
    const pat = await pretend.person(s.ports, 'Pat', { owner: true });
    const mary = await pretend.person(s.ports, 'Mary');
    const g = (await api(s, pat.token, 'POST', '/api/groups', { name: 'Family' })).body.id as string;
    await pretend.addToGroup(s.ports, g, mary);
    await api(s, pat.token, 'POST', `/api/groups/${g}`, { talk: true });
    const phone = connect(s, pat.token);
    await phone.ready;
    const patIn = (await api(s, pat.token, 'POST', `/api/groups/${g}/talk`, { join: true })).body;
    const maryIn = (await api(s, mary.token, 'POST', `/api/groups/${g}/talk`, { join: true })).body;
    const signals = [{ try: 1, description: { type: 'offer', sdp: 'v=0' } }];
    await api(s, mary.token, 'POST', `/api/groups/${g}/talk/signal`, { from: maryIn.id, to: patIn.id, signals });
    await settle();
    expect(phone.got.filter((m) => m.t === 'signal')).toEqual([{ t: 'signal', groupId: g, from: maryIn.id, to: patIn.id, signals }]);
    expect(phone.got.filter((m) => m.t === 'talk').at(-1).people).toHaveLength(2);

    s.clock.skip(2 * 60_000);
    await api(s, pat.token, 'POST', `/api/groups/${g}/talk`, { id: patIn.id });
    vi.advanceTimersByTime(10_000);
    await settle();
    expect(phone.got.filter((m) => m.t === 'talk').at(-1).people.map((p: any) => p.name)).toEqual(['Pat']);
  });

  it('lets this site use the microphone, and nobody use the camera', async () => {
    const s = await start();
    const policy = (await fetch(`http://127.0.0.1:${s.port}/`)).headers.get('permissions-policy');
    expect(policy).toContain('microphone=(self)');
    expect(policy).toContain('camera=()');
  });
});

describe('the local web server', () => {
  it('marks the cookie Secure when a proxy on this Mac says the request came over HTTPS', async () => {
    const s = await start();
    const sit = await api(s, null, 'POST', `/api/invites/${s.ownerSecret}/sit`, { device: 'Mac', name: 'Pat' }, { 'x-forwarded-proto': 'https' });
    expect(sit.status).toBe(200);
    expect(sit.cookie).toMatch(/; Secure/);
  });

  it('leaves Secure off over plain HTTP', async () => {
    const s = await start();
    const sit = await api(s, null, 'POST', `/api/invites/${s.ownerSecret}/sit`, { device: 'Mac' });
    expect(sit.cookie).toMatch(/HttpOnly/);
    expect(sit.cookie).not.toMatch(/Secure/);
  });

  it('answers a garbled path with 404, not 500', async () => {
    const web = mkdtempSync(join(tmpdir(), 'snug-web-'));
    writeFileSync(join(web, 'index.html'), '<!doctype html><title>Snug</title>');
    const s = await start(web);
    expect((await fetch(`http://127.0.0.1:${s.port}/%E0`)).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${s.port}/`)).status).toBe(200);
  });
});
