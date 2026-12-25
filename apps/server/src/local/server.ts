/**
 * One Node process serving the app, the API and the live channel. On a Mac it also has the test panel; at a public
 * address (`publicUrl`) it has none, answers only to that address, and limits how often anyone may ask.
 */
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { COOKIE, handle, liveSignIn, mayHear, ownerInvite, recheckTalk, report, sameOrigin, tokenOf, wake } from '../core/index.ts';
import type { Ports } from '../core/index.ts';
import { clientAddress as addressOf, overTls, publicGuard, trustedProxies } from './guard.ts';
import { headersOf, json, readBody, urlOf } from './http.ts';
import { iceServers } from './ice.ts';
import type { ConnectHelp } from './ice.ts';
import { localLive } from './live.ts';
import type { SocketLimits } from './live.ts';
import { localClock, localIds, localReminders } from './parts.ts';
import { sqliteStore } from './sqlite-store.ts';
import { serveVoice } from './voice.ts';

export interface LocalOptions {
  /** Folder for the database. ':memory:' keeps nothing, for tests. */
  data: string;
  port: number;
  host: string;
  /** The built web app. Missing is fine for API-only tests. */
  web: string | null;
  testPanel: boolean;
  /** The one https address people use. Set only when the server is open to the internet, behind a proxy. */
  publicUrl?: string;
  /** Proxies to believe besides those on this machine, as ranges: "10.244.0.0/16, 192.168.1.10/32". */
  proxies?: string;
  /** Folder of the coach's recordings. Missing is fine. */
  voice?: string | null;
  /** What helps phones in a voice chat reach each other. */
  connectHelp?: ConnectHelp;
  /** Changes to the live channel's limits, for tests. */
  sockets?: Partial<SocketLimits>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function securityHeaders(res: ServerResponse, live: string): void {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; media-src 'self'; " +
      // Older Safari doesn't count wss: as 'self', so a public address names its live channel too.
      `connect-src 'self'${live}; ` +
      "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()');
}

export async function startLocal(opts: LocalOptions) {
  const trusted = trustedProxies(opts.proxies);
  const clientAddress = (req: IncomingMessage) => addressOf(req, trusted);
  const guard = opts.publicUrl ? publicGuard(opts.publicUrl) : null;
  if (guard && opts.testPanel) throw new Error('The test panel can’t run at a public address');
  if (opts.data !== ':memory:') mkdirSync(opts.data, { recursive: true });
  const clock = localClock();
  const store = sqliteStore(opts.data === ':memory:' ? ':memory:' : join(opts.data, 'snug.sqlite'), clock.now);
  const ids = localIds();
  let ports: Ports;
  const reminders = localReminders(store, clock, (key) => wake(ports, key));
  const live = localLive({
    allowed: (req) => (guard
      ? guard.hosts.has((req.headers.host ?? '').toLowerCase()) && req.headers.origin === guard.site.origin && guard.requests.take(clientAddress(req))
      : sameOrigin(headersOf(req))),
    address: clientAddress,
    signIn: async (hello, req) => {
      const token = hello ?? tokenOf(headersOf(req));
      const who = await liveSignIn(ports, token);
      if (!who && token) guard?.signIns.take(clientAddress(req));
      return who;
    },
    mayHear: (personId, deviceId, groupId) => mayHear(ports, personId, deviceId, groupId),
    ...(opts.sockets ? { limits: opts.sockets } : {}),
  });
  const help = opts.connectHelp ?? {};
  iceServers(help, 0); // Stops here, and not in the middle of somebody's evening, if it's no good.
  ports = { store, clock, ids, reminders, live, talking: new Map(), iceServers: () => iceServers(help, clock.now()) };
  const hangUps = setInterval(() => void recheckTalk(ports).catch((e) => report('checking who is in a voice chat', e)), 10_000);
  hangUps.unref();

  const webRoot = opts.web && existsSync(join(opts.web, 'index.html')) ? resolve(opts.web) : null;

  const liveUrl = guard ? ` wss://${guard.site.host}` : '';

  const server = createServer(async (req, res) => {
    securityHeaders(res, liveUrl);
    const tls = overTls(req, trusted);
    if (tls) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    // Plain HTTP on the home Wi-Fi. Behind HTTPS, the cookie also gets Secure; a public address is always HTTPS.
    const secure = tls || !!guard;
    const from = clientAddress(req);
    const tooMany = () => {
      res.setHeader('Retry-After', '60');
      json(res, 429, { error: 'Too many tries just now. Wait a minute and try again.' });
    };
    try {
      const url = urlOf(req);
      if (!url) return json(res, 400, { error: 'That request was garbled' });
      if (guard) {
        if (!guard.hosts.has((req.headers.host ?? '').toLowerCase())) return json(res, 421, { error: 'Not here' });
        if (!guard.requests.take(from)) return tooMany();
        if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== guard.site.origin) return json(res, 403, { error: 'Refused' });
      }

      if (url.pathname === '/healthz') {
        // Reads the database, so "ok" means people can really get in. Says nothing else.
        await store.get('HEALTH', 'NOW');
        return json(res, 200, { ok: true });
      }

      if (url.pathname.startsWith('/api/')) {
        const invite = url.pathname.startsWith('/api/invites/');
        if (invite && guard?.invites.spent(from)) return tooMany();
        let body: unknown;
        try {
          body = await readBody(req);
        } catch {
          return json(res, 400, { error: 'That request was too big or garbled' });
        }
        const out = await handle(ports, { method: req.method ?? 'GET', path: url.pathname, query: url.searchParams, headers: headersOf(req), body, secure });
        if (guard && invite && out.status === 404) guard.invites.take(from);
        if (guard && out.status === 401 && tokenOf(headersOf(req)) && !guard.signIns.take(from)) return tooMany();
        if (out.setToken) {
          res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(out.setToken)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${400 * 86_400}${secure ? '; Secure' : ''}`);
        }
        return json(res, out.status, out.body);
      }

      if (url.pathname === '/test' || url.pathname.startsWith('/test/')) {
        return panel ? await panel(req, res, url) : json(res, 404, { error: 'Not found' });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Not allowed' });
      if (url.pathname.startsWith('/voice/')) {
        const token = tokenOf(headersOf(req));
        if (!(await liveSignIn(ports, token))) {
          if (guard && token && !guard.signIns.take(from)) return tooMany();
          return json(res, 401, { error: 'Please open your invite link again' });
        }
        return await serveVoice(req, res, opts.voice ?? null, url.pathname.slice('/voice/'.length));
      }
      return serveStatic(res, url.pathname);
    } catch (error) {
      report('answering a request', error);
      if (!res.headersSent) json(res, 500, { error: 'Something went wrong' });
    }
  });

  // A caller who sends slowly, or not at all, is let go. The idle time is longer than the proxy's (60 s
  // in infra/server/Caddyfile, 90 s in Traefik), so the proxy never sends a move down a connection this side has just closed.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 100_000;
  server.maxConnections = 1000;

  server.on('upgrade', (req, socket, head) => {
    // Without a listener, a caller hanging up here would stop the whole server.
    socket.on('error', () => socket.destroy());
    if (urlOf(req)?.pathname !== '/live') return socket.destroy();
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

  // Loaded only when asked for: the copy that goes to a public server doesn't contain the file at all.
  const panel = opts.testPanel ? (await import('./test-panel.ts')).testPanel({ ports, clock, reminders, live }) : null;

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(opts.port, opts.host, done);
  });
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
      clearInterval(hangUps);
      live.close();
      // Requests under way get a few seconds to finish.
      const hurry = setTimeout(() => server.closeAllConnections(), 3_000);
      await new Promise<void>((done) => server.close(() => done()));
      clearTimeout(hurry);
      store.close();
    },
  };
}
