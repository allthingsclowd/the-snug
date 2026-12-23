/** The Mac version: one Node process serving the app, the API, the live channel and the test panel. */
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { COOKIE, handle, liveSignIn, mayHear, ownerInvite, pretend, sameOrigin, tokenOf, wake } from '../core/index.ts';
import type { Ports } from '../core/index.ts';
import { localLive } from './live.ts';
import { localClock, localIds, localReminders } from './parts.ts';
import { sqliteStore } from './sqlite-store.ts';
import { panelCss, panelHtml, panelScript } from './test-panel.ts';

export interface LocalOptions {
  /** Folder for the database. ':memory:' keeps nothing, for tests. */
  data: string;
  port: number;
  host: string;
  /** The built web app. Missing is fine for API-only tests. */
  web: string | null;
  testPanel: boolean;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

/** Loopback address and a loopback Host header: a page on the Wi-Fi can't reach the panel by naming this Mac. */
export function fromThisMac(req: IncomingMessage): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  return fromLoopback(req) && (host === 'localhost' || host === '127.0.0.1' || host === '[::1]');
}

const fromLoopback = (req: IncomingMessage): boolean => {
  const ip = req.socket.remoteAddress ?? '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
};

/**
 * Came over HTTPS: straight to this server over TLS, or through a proxy on this Mac that says so. The header is
 * trusted only from loopback, where nobody on the Wi-Fi can send it.
 */
export function overTls(req: IncomingMessage): boolean {
  if ((req.socket as { encrypted?: boolean }).encrypted === true) return true;
  return fromLoopback(req) && String(req.headers['x-forwarded-proto'] ?? '').split(',')[0]!.trim() === 'https';
}

function securityHeaders(res: ServerResponse): void {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; " +
      "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body ?? null));
}

async function readBody(req: IncomingMessage, limit = 16_384): Promise<unknown> {
  if (req.method !== 'POST') return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new Error('Too big');
    chunks.push(chunk);
  }
  if (!size) return null;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const headersOf = (req: IncomingMessage): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v]));

export async function startLocal(opts: LocalOptions) {
  if (opts.data !== ':memory:') mkdirSync(opts.data, { recursive: true });
  const clock = localClock();
  const store = sqliteStore(opts.data === ':memory:' ? ':memory:' : join(opts.data, 'snug.sqlite'), clock.now);
  const ids = localIds();
  let ports: Ports;
  const reminders = localReminders(store, clock, (key) => wake(ports, key));
  const live = localLive({
    allowed: (req) => sameOrigin(headersOf(req)),
    signIn: (token, req) => liveSignIn(ports, token ?? tokenOf(headersOf(req))),
    mayHear: (personId, deviceId, groupId) => mayHear(ports, personId, deviceId, groupId),
  });
  ports = { store, clock, ids, reminders, live };

  const webRoot = opts.web && existsSync(join(opts.web, 'index.html')) ? resolve(opts.web) : null;

  const server = createServer(async (req, res) => {
    securityHeaders(res);
    const url = new URL(req.url ?? '/', 'http://local');
    // Plain HTTP on the Wi-Fi in Stage 1. Behind HTTPS, the cookie also gets Secure.
    const secure = overTls(req);
    try {
      if (url.pathname.startsWith('/api/')) {
        let body: unknown;
        try {
          body = await readBody(req);
        } catch {
          return json(res, 400, { error: 'That request was too big or garbled' });
        }
        const out = await handle(ports, { method: req.method ?? 'GET', path: url.pathname, query: url.searchParams, headers: headersOf(req), body, secure });
        if (out.setToken) {
          res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(out.setToken)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${400 * 86_400}${secure ? '; Secure' : ''}`);
        }
        return json(res, out.status, out.body);
      }

      if (url.pathname === '/test' || url.pathname.startsWith('/test/')) {
        if (!opts.testPanel || !fromThisMac(req)) return json(res, 404, { error: 'Not found' });
        return await testPanel(req, res, url);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Not allowed' });
      return serveStatic(res, url.pathname);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) json(res, 500, { error: 'Something went wrong' });
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://local').pathname !== '/live') return socket.destroy();
    live.upgrade(req, socket, head);
  });

  function serveStatic(res: ServerResponse, pathname: string): void {
    if (!webRoot) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('The app has not been built yet. Run `npm start`.');
      return;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return json(res, 404, { error: 'Not found' });
    }
    let file = normalize(join(webRoot, decoded));
    if (!file.startsWith(webRoot + sep) && file !== webRoot) return json(res, 404, { error: 'Not found' });
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(webRoot, 'index.html');
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.end(readFileSync(file));
  }

  /** The panel's own API calls the real API as each pretend person, so it tests the same paths a phone uses. */
  async function asPerson(token: string, method: string, path: string, body: unknown, host: string) {
    return handle(ports, {
      method, path, query: new URLSearchParams(), body, secure: false,
      headers: { authorization: `Bearer ${token}`, origin: `http://${host}`, host },
    });
  }

  async function testPanel(req: IncomingMessage, res: ServerResponse, url: URL) {
    const host = req.headers.host ?? 'localhost';
    if (url.pathname === '/test') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(panelHtml);
    }
    if (url.pathname === '/test/panel.js') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      return res.end(panelScript);
    }
    if (url.pathname === '/test/panel.css') {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      return res.end(panelCss);
    }
    if (req.method === 'POST' && !sameOrigin(headersOf(req))) return json(res, 403, { error: 'Refused' });
    const body = ((await readBody(req)) ?? {}) as Record<string, unknown>;
    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /test/api/state') {
      const people = await pretend.everyone(ports);
      const withGroups = [];
      for (const p of people) withGroups.push({ ...p, groups: await pretend.allGroups(ports, p.personId), connected: live.connected(p.personId) });
      return json(res, 200, { now: clock.now(), people: withGroups });
    }
    if (route === 'POST /test/api/people') {
      const p = await pretend.person(ports, String(body.name ?? 'Someone'), { owner: !!body.organiser, ...(typeof body.timeZone === 'string' ? { timeZone: body.timeZone } : {}) });
      await pretend.remember(ports, p);
      return json(res, 200, { personId: p.personId });
    }
    const personId = String(body.personId ?? '');
    const token = personId ? await pretend.tokenFor(ports, personId) : null;
    if (route === 'POST /test/api/tab') {
      // The tab keeps this token for itself, so several pretend people can share one browser.
      return token ? json(res, 200, { url: `/#/as/${token}` }) : json(res, 404, { error: 'No such person' });
    }
    if (route === 'POST /test/api/groups') {
      if (!token) return json(res, 404, { error: 'No such person' });
      const out = await asPerson(token, 'POST', '/api/groups', { name: body.name }, host);
      return json(res, out.status, out.body);
    }
    if (route === 'POST /test/api/join') {
      if (!token || typeof body.groupId !== 'string') return json(res, 404, { error: 'No such person or group' });
      const name = (await pretend.everyone(ports)).find((p) => p.personId === personId)?.name ?? 'Someone';
      const memberId = await pretend.addToGroup(ports, body.groupId, { personId, name, token });
      return json(res, 200, { memberId });
    }
    if (route === 'POST /test/api/skip') {
      const ms = Number(body.ms);
      if (!Number.isFinite(ms) || ms <= 0 || ms > 30 * 86_400_000) return json(res, 400, { error: 'Bad time' });
      clock.skip(ms);
      await reminders.tick();
      return json(res, 200, { now: clock.now() });
    }
    if (route === 'POST /test/api/drop') return json(res, 200, { dropped: live.drop(personId) });
    return json(res, 404, { error: 'Not found' });
  }

  await new Promise<void>((done) => server.listen(opts.port, opts.host, done));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : opts.port;
  const owner = await ownerInvite(ports);

  return {
    ports,
    clock,
    reminders,
    live,
    port,
    /** The one-time owner link's secret, or null once someone owns this server. */
    ownerSecret: owner,
    async close() {
      reminders.stop();
      live.close();
      await new Promise<void>((done) => server.close(() => done()));
      store.close();
    },
  };
}
