/** The server as the open internet meets it: behind a TLS proxy on the same machine, at one public address. */
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { connect as tcp } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { pretend } from '../src/core/index.ts';
import { report } from '../src/core/errors.ts';
import { clientAddress, overTls, trustedProxies } from '../src/local/guard.ts';
import { startLocal } from '../src/local/server.ts';
import type { LocalOptions } from '../src/local/server.ts';

type Local = Awaited<ReturnType<typeof startLocal>>;
const SITE = 'https://cards.example';
let running: Local[] = [];
afterEach(async () => {
  for (const s of running) await s.close();
  running = [];
});

async function start(over: Partial<LocalOptions> = {}): Promise<Local> {
  const s = await startLocal({ data: ':memory:', port: 0, host: '127.0.0.1', web: null, testPanel: false, publicUrl: SITE, ...over });
  running.push(s);
  return s;
}

interface Answer { status: number; headers: Record<string, string | undefined>; body: Buffer; json: any }

/** One request as Caddy would pass it on. `headers` can change or, with '', leave out any of them. */
function ask(s: Local, method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Answer> {
  const all: Record<string, string> = { host: 'cards.example', origin: SITE, 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7', ...headers };
  for (const k of Object.keys(all)) if (all[k] === '') delete all[k];
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port: s.port, method, path, headers: all }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json: unknown = null;
        try { json = JSON.parse(buf.toString()); } catch { /* not JSON */ }
        done({ status: res.statusCode!, headers: res.headers as Record<string, string | undefined>, body: buf, json });
      });
    });
    req.on('error', fail);
    req.end(body);
  });
}

const as = (token: string) => ({ authorization: `Bearer ${token}` });

function live(s: Local, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/live`, { headers: { host: 'cards.example', origin: SITE, 'x-forwarded-for': '203.0.113.7', ...headers } });
  ws.on('error', () => undefined);
  const closed = new Promise<number>((done) => ws.on('close', done));
  const opened = new Promise<void>((done) => ws.on('open', done));
  const ready = new Promise<void>((done) => ws.on('message', (d) => String(d).includes('ready') && done()));
  return { ws, closed, opened, ready };
}

describe('one address only', () => {
  it('answers only to its own host name', async () => {
    const s = await start();
    expect((await ask(s, 'GET', '/api/me')).status).toBe(401);
    for (const host of ['198.51.100.4', 'evil.example', 'cards.example.evil.example', 'localhost']) {
      const res = await ask(s, 'GET', '/api/me', { host });
      expect(res.status).toBe(421);
    }
  });

  it('refuses a POST from any other origin, plain http included', async () => {
    const s = await start();
    for (const origin of ['', 'https://evil.example', 'http://cards.example', 'https://cards.example:8443', 'null']) {
      const res = await ask(s, 'POST', `/api/invites/${s.ownerSecret}/sit`, { origin }, '{}');
      expect(res.status).toBe(403);
    }
    expect((await ask(s, 'POST', `/api/invites/${s.ownerSecret}/sit`, {}, '{}')).status).toBe(200);
  });

  it('refuses a live connection from any other origin or host', async () => {
    const s = await start();
    expect(await live(s, { origin: 'https://evil.example' }).closed).toBe(1006);
    expect(await live(s, { origin: 'http://cards.example' }).closed).toBe(1006);
    expect(await live(s, { host: 'evil.example', origin: 'https://evil.example' }).closed).toBe(1006);
  });
});

describe('headers', () => {
  it('sends Strict-Transport-Security over TLS and never over plain HTTP', async () => {
    const s = await start();
    expect((await ask(s, 'GET', '/healthz')).headers['strict-transport-security']).toMatch(/max-age=31536000/);
    expect((await ask(s, 'GET', '/healthz', { 'x-forwarded-proto': 'http' })).headers['strict-transport-security']).toBeUndefined();
  });

  it('lets the page play its own sound and open its own live channel', async () => {
    const s = await start();
    const csp = (await ask(s, 'GET', '/healthz')).headers['content-security-policy']!;
    expect(csp).toContain("media-src 'self'");
    expect(csp).toContain("connect-src 'self' wss://cards.example");
  });

  it('always marks the cookie Secure', async () => {
    const s = await start();
    const res = await ask(s, 'POST', `/api/invites/${s.ownerSecret}/sit`, { 'x-forwarded-proto': '' }, '{}');
    expect(String(res.headers['set-cookie'])).toMatch(/; Secure/);
  });
});

describe('health', () => {
  it('says only that it is up', async () => {
    const s = await start();
    const res = await ask(s, 'GET', '/healthz');
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true });
  });
});

describe('the test panel', () => {
  it('is not there', async () => {
    const s = await start();
    for (const path of ['/test', '/test/panel.js', '/test/api/state']) expect((await ask(s, 'GET', path)).status).toBe(404);
    expect((await ask(s, 'POST', '/test/api/people', {}, '{"name":"Dave"}')).status).toBe(404);
  });

  it('cannot be turned on at a public address', async () => {
    await expect(start({ testPanel: true })).rejects.toThrow(/test panel/i);
  });
});

describe('too many tries', () => {
  it('slows down one address guessing invites, and nobody else', async () => {
    const s = await start();
    const guess = (i: number, from: string) => ask(s, 'GET', `/api/invites/${'x'.repeat(40)}${i}`, { 'x-forwarded-for': from });
    const got = [];
    for (let i = 0; i < 40; i++) got.push((await guess(i, '203.0.113.7')).status);
    expect(got.slice(0, 30).every((x) => x === 404)).toBe(true);
    expect(got.at(-1)).toBe(429);
    // Even the right link has to wait from there, but works from anywhere else.
    expect((await ask(s, 'GET', `/api/invites/${s.ownerSecret}`)).status).toBe(429);
    expect((await ask(s, 'GET', `/api/invites/${s.ownerSecret}`, { 'x-forwarded-for': '203.0.113.8' })).status).toBe(200);
  });

  it('slows down one address guessing sign-ins, but not the people signed in there', async () => {
    const s = await start();
    const mary = await pretend.person(s.ports, 'Mary');
    const got = [];
    for (let i = 0; i < 40; i++) got.push((await ask(s, 'GET', '/api/me', as(`${'y'.repeat(40)}${i}`))).status);
    expect(got[0]).toBe(401);
    expect(got.at(-1)).toBe(429);
    expect((await ask(s, 'GET', '/api/me', as(mary.token))).status).toBe(200);
  });

  it('does not count someone simply not signed in', async () => {
    const s = await start();
    for (let i = 0; i < 40; i++) expect((await ask(s, 'GET', '/api/me')).status).toBe(401);
  });

  it('limits all requests from one address, well above what a family needs', async () => {
    const s = await start();
    const got: number[] = [];
    for (let i = 0; i < 15; i++) got.push(...(await Promise.all(Array.from({ length: 100 }, () => ask(s, 'GET', '/api/me')))).map((r) => r.status));
    expect(got.slice(0, 1000).every((x) => x === 401)).toBe(true);
    expect(got).toContain(429);
    expect((await ask(s, 'GET', '/api/me', { 'x-forwarded-for': '203.0.113.8' })).status).toBe(401);
  });

  it('goes by the address the proxy added, not one the caller made up', async () => {
    const s = await start();
    const got = [];
    for (let i = 0; i < 40; i++) got.push((await ask(s, 'GET', `/api/invites/${'x'.repeat(40)}${i}`, { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` })).status);
    expect(got.at(-1)).toBe(429);
  });
});

describe('behind proxies on other machines, as in Kubernetes', () => {
  const req = (peer: string, headers: Record<string, string> = {}) => ({ socket: { remoteAddress: peer }, headers }) as unknown as IncomingMessage;
  const trusted = trustedProxies('10.244.0.0/16, 192.168.1.10/32');

  it('reads back past its own proxies to the caller', () => {
    expect(clientAddress(req('10.244.1.14', { 'x-forwarded-for': '203.0.113.7, 192.168.1.10' }), trusted)).toBe('203.0.113.7');
    // What the caller wrote themselves sits further left, and is never reached.
    expect(clientAddress(req('::ffff:10.244.1.14', { 'x-forwarded-for': '10.244.9.9, 198.51.100.1, 203.0.113.7, 192.168.1.10' }), trusted)).toBe('203.0.113.7');
    expect(clientAddress(req('10.244.1.14'), trusted)).toBe('10.244.1.14');
    expect(clientAddress(req('10.244.1.14', { 'x-forwarded-for': '2001:db8:1:2:3::4, 192.168.1.10' }), trusted)).toBe('2001:db8:1:2');
  });

  it('believes nobody else', () => {
    const forged = { 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https' };
    expect(clientAddress(req('192.168.1.71', forged), trusted)).toBe('192.168.1.71');
    expect(overTls(req('192.168.1.71', forged), trusted)).toBe(false);
    expect(clientAddress(req('10.244.1.14', forged))).toBe('10.244.1.14');
    expect(overTls(req('10.244.1.14', forged), trusted)).toBe(true);
  });

  it('refuses ranges that make no sense, or that mean everybody', () => {
    for (const bad of ['0.0.0.0/0', '10.244.0.0', '10.244.0.0/33', 'traefik/16', '10.244.0.0/', '::/0']) expect(() => trustedProxies(bad), bad).toThrow(/range/);
    expect(trustedProxies(' ')('127.0.0.1')).toBe(true);
  });
});

describe('the live channel in the open', () => {
  it('closes a connection that never signs in', async () => {
    const s = await start({ sockets: { helloMs: 200 } });
    expect(await live(s).closed).toBe(4001);
  });

  it('gives a silent caller’s place to the next one, even if they never hang up', async () => {
    const s = await start({ sockets: { helloMs: 200, waiting: 1 } });
    const silent = live(s);
    await silent.opened;
    (silent.ws as unknown as { _socket: { pause(): void } })._socket.pause(); // never answers the goodbye
    await new Promise((r) => setTimeout(r, 400));
    await live(s).opened;
  });

  it('survives an oversized or broken message from a stranger', async () => {
    const s = await start();
    const big = live(s);
    await big.opened;
    big.ws.send('x'.repeat(10_000));
    expect(await big.closed).toBe(1009);
    expect((await ask(s, 'GET', '/healthz')).status).toBe(200);
  });

  it('holds only so many connections waiting to sign in', async () => {
    const s = await start({ sockets: { waitingPerAddress: 2 } });
    const a = live(s);
    const b = live(s);
    await Promise.all([a.opened, b.opened]);
    expect(await live(s).closed).toBe(1006);
    await live(s, { 'x-forwarded-for': '203.0.113.8' }).opened;
  });

  it('keeps only the newest few connections for one person', async () => {
    const s = await start({ sockets: { perPerson: 2 } });
    const mary = await pretend.person(s.ports, 'Mary');
    const all = [];
    for (let i = 0; i < 3; i++) {
      const c = live(s);
      await c.opened;
      c.ws.send(JSON.stringify({ t: 'hello', token: mary.token }));
      await c.ready;
      all.push(c);
    }
    expect(await all[0]!.closed).toBe(4008);
    expect(s.live.connected(mary.personId)).toBe(2);
  });
});

describe('garbled requests', () => {
  /** Bytes straight down the wire, for what a proper client would refuse to send. */
  const raw = (s: Local, text: string) => new Promise<string>((done) => {
    const sock = tcp(s.port, '127.0.0.1', () => sock.write(text));
    let got = '';
    sock.on('data', (d) => { got += String(d); sock.end(); });
    sock.on('error', () => undefined);
    sock.on('close', () => done(got));
  });

  it('answers a path that is not a path, and keeps running', async () => {
    const s = await start();
    expect(await raw(s, 'GET // HTTP/1.1\r\nHost: cards.example\r\n\r\n')).toMatch(/^HTTP\/1\.1 400/);
    await raw(s, 'GET // HTTP/1.1\r\nHost: cards.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    expect((await ask(s, 'GET', '/healthz')).status).toBe(200);
  });
});

describe('the logs', () => {
  it('name what went wrong without the message or a stack trace', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      report('reading a request', new SyntaxError('Unexpected token in "Mary, 12 Main Street"'));
      const line = said.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(line).toMatch(/^reading a request: SyntaxError at open\.test\.ts:\d+$/);
    } finally {
      said.mockRestore();
    }
  });
});

describe('the coach’s recordings', () => {
  const sound = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
  function folder(): string {
    const dir = mkdtempSync(join(tmpdir(), 'snug-voice-'));
    const voice = join(dir, 'voice');
    mkdirSync(join(voice, 'rummy'), { recursive: true });
    writeFileSync(join(voice, 'rummy', 'one.mp3'), sound);
    writeFileSync(join(voice, 'notes.txt'), 'private');
    writeFileSync(join(voice, '.hidden.mp3'), 'private');
    writeFileSync(join(dir, 'secret.mp3'), 'private');
    symlinkSync(join(dir, 'secret.mp3'), join(voice, 'link.mp3'));
    return voice;
  }
  async function setup() {
    const s = await start({ voice: folder() });
    const mary = await pretend.person(s.ports, 'Mary');
    const get = (path: string, headers: Record<string, string> = {}, method = 'GET') => ask(s, method, path, { cookie: `snug=${mary.token}`, ...headers });
    return { s, get };
  }

  it('play only for people who are signed in', async () => {
    const { s, get } = await setup();
    for (const path of ['/voice/rummy/one.mp3', '/voice/nothing.mp3']) expect((await ask(s, 'GET', path)).status).toBe(401);
    const res = await get('/voice/rummy/one.mp3');
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'content-length': '1000' });
    expect(res.headers['cache-control']).toMatch(/^private, max-age=\d{7,}/);
    expect(res.body.equals(sound)).toBe(true);
  });

  it('answer 404 for anything else, inside the folder or out', async () => {
    const { get } = await setup();
    for (const path of ['/voice/', '/voice/none.mp3', '/voice/rummy', '/voice/notes.txt', '/voice/.hidden.mp3', '/voice/link.mp3',
      '/voice/..%2fsecret.mp3', '/voice/rummy/%2e%2e%2f%2e%2e%2fsecret.mp3', '/voice/%00.mp3', '/voice/%E0.mp3']) {
      expect([path, (await get(path)).status]).toEqual([path, 404]);
    }
    // This one names a page outside /voice/ altogether, so it gets the app, never the file.
    expect(String((await get('/voice/%2e%2e/secret.mp3')).body)).not.toContain('private');
    expect((await get('/voice/rummy/one.mp3', {}, 'POST')).status).toBe(405);
  });

  it('send parts, as an iPhone asks for them', async () => {
    const { get } = await setup();
    const part = async (range: string) => get('/voice/rummy/one.mp3', { range });
    const probe = await part('bytes=0-1');
    expect([probe.status, probe.headers['content-range'], probe.headers['content-length']]).toEqual([206, 'bytes 0-1/1000', '2']);
    expect(probe.body.equals(sound.subarray(0, 2))).toBe(true);
    const rest = await part('bytes=990-');
    expect([rest.status, rest.headers['content-range']]).toEqual([206, 'bytes 990-999/1000']);
    expect(rest.body.equals(sound.subarray(990))).toBe(true);
    expect((await part('bytes=-10')).body.equals(sound.subarray(990))).toBe(true);
    expect((await part('bytes=500-99999')).headers['content-range']).toBe('bytes 500-999/1000');
    const past = await part('bytes=1000-');
    expect([past.status, past.headers['content-range']]).toEqual([416, 'bytes */1000']);
    // Shapes it doesn't do get the whole file, as the standard allows.
    expect((await part('bytes=0-1,5-6')).status).toBe(200);
    expect((await part('bytes=5-1')).status).toBe(200);
  });

  it('are not sent again when the phone has them', async () => {
    const { get } = await setup();
    const etag = (await get('/voice/rummy/one.mp3')).headers.etag!;
    expect((await get('/voice/rummy/one.mp3', { 'if-none-match': etag })).status).toBe(304);
    expect((await get('/voice/rummy/one.mp3', { range: 'bytes=0-1', 'if-range': '"old"' })).status).toBe(200);
    const head = await get('/voice/rummy/one.mp3', {}, 'HEAD');
    expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, '1000', 0]);
  });

  it('answer 404 when there is no folder', async () => {
    const s = await start();
    const mary = await pretend.person(s.ports, 'Mary');
    expect((await ask(s, 'GET', '/voice/one.mp3', { cookie: `snug=${mary.token}` })).status).toBe(404);
  });
});

describe('invites', () => {
  it('carry 256 random bits', async () => {
    const s = await start();
    expect(Buffer.from(s.ownerSecret!, 'base64url').length).toBe(32);
  });
});
