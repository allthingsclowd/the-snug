/**
 * The Live port on WebSockets. A connection signs in with its first message, as one device, then only listens. Every
 * message is checked against that device as it goes out, so a phone that is waiting, has lost a group or has been
 * removed hears nothing it shouldn't.
 */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { report } from '../core/errors.ts';
import { audienceOf } from '../core/people.ts';
import type { Audience, Hearing } from '../core/people.ts';
import type { Live, LiveMessage } from '../core/ports.ts';

export interface LocalLive extends Live {
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** Test panel: drop every connection one person has. */
  drop(personId: string): number;
  connected(personId: string): number;
  close(): void;
}

export interface SocketLimits {
  /** How long a new connection has to sign in. */
  helloMs: number;
  /** Connections waiting to sign in, from everyone and from one address. */
  waiting: number;
  waitingPerAddress: number;
  /** Open connections one person may have. A newer one replaces the oldest. */
  perPerson: number;
}
const LIMITS: SocketLimits = { helloMs: 5_000, waiting: 100, waitingPerAddress: 20, perPerson: 20 };
/** A phone this far behind is gone or stuck: it reconnects and catches up. */
const BEHIND = 1_000_000;

/** One signed-in connection. `queue` keeps its messages in order while each waits for its check. */
interface Conn {
  ws: WebSocket;
  personId: string;
  deviceId: string;
  queue: Promise<void>;
}

export function localLive(opts: {
  allowed: (req: IncomingMessage) => boolean;
  signIn: (token: string | null, req: IncomingMessage) => Promise<{ personId: string; deviceId: string } | null>;
  mayHear: (personId: string, deviceId: string, audience: Audience) => Promise<Hearing>;
  address: (req: IncomingMessage) => string;
  limits?: Partial<SocketLimits>;
}): LocalLive {
  const limits = { ...LIMITS, ...opts.limits };
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const byPerson = new Map<string, Set<Conn>>();
  /** Connections not signed in yet, by the address they came from. */
  const waiting = new Map<WebSocket, string>();
  const waitingFrom = (address: string) => [...waiting.values()].filter((a) => a === address).length;

  function deliver(conn: Conn, message: LiveMessage, text: string): void {
    const audience = audienceOf(message);
    conn.queue = conn.queue.then(async () => {
      try {
        const hearing = await opts.mayHear(conn.personId, conn.deviceId, audience);
        if (hearing === 'gone') {
          conn.ws.close(4003, 'Signed out');
          byPerson.get(conn.personId)?.delete(conn);
        } else if (hearing === 'hears' && conn.ws.readyState === WebSocket.OPEN) {
          if (conn.ws.bufferedAmount > BEHIND) conn.ws.terminate();
          else conn.ws.send(text);
        }
      } catch (error) {
        // Not sure it may hear this, so it doesn't.
        report('sending a live message', error);
      }
    });
  }

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    let conn: Conn | null = null;
    let signingIn = false;
    // A message over the size limit arrives here as an error. Unheard, it would stop the whole server.
    ws.on('error', () => ws.terminate());
    waiting.set(ws, opts.address(req));
    const timeout = setTimeout(() => {
      // Its place goes to somebody else at once: a caller who never answers the goodbye would hold it for half a minute.
      waiting.delete(ws);
      ws.close(4001, 'Sign in first');
      setTimeout(() => ws.terminate(), 1_000).unref();
    }, limits.helloMs);
    ws.on('message', async (data) => {
      if (conn || signingIn) return; // Commands come by POST; anything else sent here is ignored.
      signingIn = true;
      clearTimeout(timeout);
      let token: string | null = null;
      try {
        const msg = JSON.parse(String(data)) as { t?: string; token?: string };
        token = msg.t === 'hello' && typeof msg.token === 'string' ? msg.token : null;
      } catch {
        // Ignored: falls back to the cookie.
      }
      let signedIn: { personId: string; deviceId: string } | null = null;
      try {
        signedIn = await opts.signIn(token, req);
      } catch (error) {
        // Anyone can reach this before signing in: a failure here must never stop the server.
        report('signing in a live connection', error);
      }
      if (!signedIn) return ws.close(4003, 'Not signed in');
      if (ws.readyState !== WebSocket.OPEN) return;
      conn = { ws, ...signedIn, queue: Promise.resolve() };
      let set = byPerson.get(conn.personId);
      if (!set) byPerson.set(conn.personId, (set = new Set()));
      set.add(conn);
      waiting.delete(ws);
      if (set.size > limits.perPerson) {
        const [oldest] = set;
        set.delete(oldest!);
        oldest!.ws.close(4008, 'Open in too many places');
      }
      ws.send(JSON.stringify({ t: 'ready' }));
    });
    ws.on('close', () => {
      clearTimeout(timeout);
      waiting.delete(ws);
      if (!conn) return;
      const set = byPerson.get(conn.personId);
      set?.delete(conn);
      if (set?.size === 0) byPerson.delete(conn.personId);
    });
  });

  // Keep idle connections from being dropped by home routers, and notice dead ones.
  const alive = new WeakSet<WebSocket>();
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 30_000);
  ping.unref();
  wss.on('connection', (ws: WebSocket) => {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
  });

  return {
    send(personId: string, message: LiveMessage) {
      const text = JSON.stringify(message);
      for (const conn of byPerson.get(personId) ?? []) deliver(conn, message, text);
    },
    upgrade(req, socket, head) {
      if (!opts.allowed(req)) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        return;
      }
      if (waiting.size >= limits.waiting || waitingFrom(opts.address(req)) >= limits.waitingPerAddress) {
        socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    drop(personId) {
      const set = byPerson.get(personId);
      const n = set?.size ?? 0;
      for (const conn of set ?? []) conn.ws.terminate();
      byPerson.delete(personId);
      return n;
    },
    connected: (personId) => byPerson.get(personId)?.size ?? 0,
    close() {
      clearInterval(ping);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
