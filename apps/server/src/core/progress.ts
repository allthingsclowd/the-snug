/**
 * What follows somebody from one of their devices to another: the game they're playing alone, how many games of
 * Solitaire they have played, and which games the coach has explained. The games themselves are played on the device.
 * The server only keeps the latest copy, for that one person, and never looks inside it.
 */
import { badRequest, forbidden } from './errors.ts';
import { key } from './model.ts';
import { isMain, needWho } from './people.ts';
import type { Who } from './people.ts';
import type { Ports } from './ports.ts';
import { Batch, retrying } from './repo.ts';

interface Tally { played: number; won: number }
/** A game as the device keeps it. `id` is the game's own, and `seq` goes up with every step. */
interface Kept { id: string; seq: number }

interface Progress {
  /** Goes up with every change. A device sends the last one it saw. */
  rev: number;
  /** When the game was last played. */
  at: number;
  game: Kept | null;
  /** Counted by each device for itself, by device, so that nothing is counted twice. */
  tallies: Record<string, Tally>;
  coached: string[];
}

const NOTHING: Progress = { rev: 0, at: 0, game: null, tallies: {}, coached: [] };
const SK = 'PROGRESS';

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isShort = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

function readGiven(raw: unknown): { rev: number; at: number; game: Kept | null; tally: Tally; coached: string[] } {
  const g = isObject(raw) ? raw : {};
  const game = g.game === null || (isObject(g.game) && isShort(g.game.id) && whole(g.game.seq));
  const tally = isObject(g.tally) && whole(g.tally.played) && whole(g.tally.won);
  const coached = Array.isArray(g.coached) && g.coached.length <= 50 && g.coached.every(isShort);
  if (!whole(g.rev) || !whole(g.at) || !game || !tally || !coached) throw badRequest('That request was garbled');
  const { played, won } = g.tally as unknown as Tally;
  return { rev: g.rev, at: g.at, game: g.game as Kept | null, tally: { played, won }, coached: g.coached as string[] };
}

/**
 * Whether the game a device sends takes the place of the one kept. It does if it was played on from that one. If each
 * device went its own way, two copies of one game keep the one further on, and of two games, the one played last. Having
 * no game never takes the place of having one.
 */
function takesOver(kept: Progress, given: { rev: number; at: number; game: Kept | null }): boolean {
  if (given.rev === kept.rev) return true;
  if (!given.game || !kept.game) return !!given.game;
  if (given.game.id === kept.game.id) return given.game.seq > kept.game.seq;
  return given.at > kept.at;
}

function mainDevice(who: Who | null): Who {
  const w = needWho(who);
  if (!isMain(w.device)) throw forbidden('This device keeps its own games');
  return w;
}

/** As one device sees it: the tally is what the others have counted, for it to add its own to. */
function forDevice(p: Progress, deviceId: string) {
  const others = { played: 0, won: 0 };
  for (const [id, t] of Object.entries(p.tallies)) {
    if (id === deviceId) continue;
    others.played += t.played;
    others.won += t.won;
  }
  return { rev: p.rev, at: p.at, game: p.game, others, coached: p.coached };
}

export async function getProgress(ports: Ports, who: Who | null) {
  const w = mainDevice(who);
  const item = await ports.store.get<Progress>(key.person(w.person.id), SK);
  return forDevice(item?.body ?? NOTHING, w.device.id);
}

export async function saveProgress(ports: Ports, who: Who | null, raw: unknown) {
  const w = mainDevice(who);
  const given = readGiven(raw);
  // A clock that is wrong and ahead would otherwise win until that day came.
  given.at = Math.min(given.at, ports.clock.now());
  const next = await retrying(async () => {
    const item = await ports.store.get<Progress>(key.person(w.person.id), SK);
    const kept = item?.body ?? NOTHING;
    const latest = takesOver(kept, given) ? given : kept;
    const next: Progress = {
      rev: kept.rev + 1, at: latest.at, game: latest.game,
      tallies: { ...kept.tallies, [w.device.id]: given.tally },
      coached: [...new Set([...kept.coached, ...given.coached])].slice(-50),
    };
    await new Batch().put(item, key.person(w.person.id), SK, next).commit(ports.store);
    return next;
  });
  ports.live.send(w.person.id, { t: 'progress', rev: next.rev });
  return forDevice(next, w.device.id);
}
