/** The real core on an in-memory store, with a clock the test moves and a live channel that records what it sends. */
import { handle, pretend, wake } from '../src/core/index.ts';
import type { LiveMessage, Ports } from '../src/core/index.ts';
import { localIds } from '../src/local/parts.ts';
import { sqliteStore } from '../src/local/sqlite-store.ts';

export const HOST = 'snug.test:8080';

export function harness(start = Date.UTC(2026, 11, 24, 12, 0)) {
  let now = start;
  const sent: { personId: string; message: LiveMessage }[] = [];
  const due = new Map<string, number>();
  const store = sqliteStore(':memory:', () => now);
  const ports: Ports = {
    store,
    clock: { now: () => now },
    ids: localIds(),
    live: { send: (personId, message) => void sent.push({ personId, message: structuredClone(message) }) },
    reminders: {
      at: async (key, time) => void due.set(key, time),
      cancel: async (key) => void due.delete(key),
    },
  };

  async function call(token: string | null, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const [p, q] = path.split('?');
    const res = await handle(ports, {
      method, path: p!, query: new URLSearchParams(q ?? ''), body: body ?? null, secure: false,
      headers: { host: HOST, origin: `http://${HOST}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
    });
    return res as { status: number; body: any; setToken?: string };
  }

  /** Moves pretend time on, firing every reminder that falls due, in order. Returns the keys fired, with times. */
  async function skip(ms: number): Promise<{ key: string; at: number }[]> {
    const end = now + ms;
    const fired: { key: string; at: number }[] = [];
    for (;;) {
      const next = [...due.entries()].filter(([, t]) => t <= end).sort((a, b) => a[1] - b[1])[0];
      if (!next) break;
      due.delete(next[0]);
      now = Math.max(now, next[1]);
      fired.push({ key: next[0], at: now });
      await wake(ports, next[0]);
    }
    now = end;
    return fired;
  }

  const person = async (name: string, opts: { owner?: boolean; timeZone?: string } = {}) => pretend.person(ports, name, opts);

  /** An organiser with a group, and others already in it. */
  async function group(name: string, organiser: pretend.PretendPerson, others: pretend.PretendPerson[] = []) {
    const res = await call(organiser.token, 'POST', '/api/groups', { name });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    const id = res.body.id as string;
    const members: Record<string, string> = {};
    members[organiser.name] = await pretend.addToGroup(ports, id, organiser);
    for (const o of others) members[o.name] = await pretend.addToGroup(ports, id, o);
    return { id, members };
  }

  return { ports, sent, due, call, skip, person, group, now: () => now, setNow: (t: number) => void (now = t) };
}
