/** The Live port on WebSockets. A connection signs in with its first message, then only listens. */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { Live, LiveMessage } from '../core/ports.ts';

export interface LocalLive extends Live {
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** Test panel: drop every connection one person has. */
  drop(personId: string): number;
  connected(personId: string): number;
  close(): void;
}

export function localLive(opts: {
  allowed: (req: IncomingMessage) => boolean;
  signIn: (token: string | null, req: IncomingMessage) => Promise<string | null>;
}): LocalLive {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const byPerson = new Map<string, Set<WebSocket>>();

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    let person: string | null = null;
    const timeout = setTimeout(() => ws.close(4001, 'Sign in first'), 10_000);
    ws.on('message', async (data) => {
      if (person) return; // Commands come by POST; anything else sent here is ignored.
      clearTimeout(timeout);
      let token: string | null = null;
      try {
        const msg = JSON.parse(String(data)) as { t?: string; token?: string };
        token = msg.t === 'hello' && typeof msg.token === 'string' ? msg.token : null;
      } catch {
        // Ignored: falls back to the cookie.
      }
      person = await opts.signIn(token, req);
      if (!person) return ws.close(4003, 'Not signed in');
      let set = byPerson.get(person);
      if (!set) byPerson.set(person, (set = new Set()));
      set.add(ws);
      ws.send(JSON.stringify({ t: 'ready' }));
    });
    ws.on('close', () => {
      clearTimeout(timeout);
      if (person) byPerson.get(person)?.delete(ws);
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
      for (const ws of byPerson.get(personId) ?? []) if (ws.readyState === WebSocket.OPEN) ws.send(text);
    },
    upgrade(req, socket, head) {
      if (!opts.allowed(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    drop(personId) {
      const set = byPerson.get(personId);
      const n = set?.size ?? 0;
      for (const ws of set ?? []) ws.terminate();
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
