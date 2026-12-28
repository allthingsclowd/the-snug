/**
 * Takes what somebody plays alone with them, from one of their devices to another. Each device plays its own copy, as it
 * always did, and works with no internet. This sends that copy on when it changes, and takes in what another device
 * has played. The server settles which copy is kept: see `apps/server/src/core/progress.ts`.
 */
import { gameById } from '@snug/engine';
import type { solitaire } from '@snug/engine';
import { ApiError, api } from '../api.ts';
import { coached, setCoached } from '../coach/speech.ts';
import { countedElsewhere, forgetTally, ownTally, setOthers } from './boards/solitaire-tally.ts';
import { arrive, newId, onChange, savedSolo } from './kept.ts';
import type { SoloSaved } from './kept.ts';

const KEY = 'snug-progress';
interface Marker {
  /** Which device of whose this is, to the server. A new one after being cut off and added back. */
  device: string;
  /** The last change seen. */
  rev: number;
  /** When the game was last played here. */
  at: number;
  /** Something here hasn't been sent yet. */
  unsent: boolean;
}
interface Answer { rev: number; at: number; game: SoloSaved | null; others: { played: number; won: number }; coached: string[] }

function marker(): Marker | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Marker | null;
  } catch {
    return null;
  }
}
function mark(over: Partial<Marker>): void {
  const m = marker();
  try {
    localStorage.setItem(KEY, JSON.stringify({ device: '', rev: 0, at: 0, unsent: false, ...m, ...over }));
  } catch { /* Private browsing: each device keeps to its own games. */ }
}

/** The device to do this for, or null when it's nobody's yet. */
let me: string | null = null;
let newest = 0;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let work: Promise<void> | null = null;

/** Starts following whoever this device belongs to, or stops. Safe to call again and again. */
export async function follow(device: string | null): Promise<void> {
  if (device === me) return;
  me = device;
  if (!device) return;
  const m = marker();
  if (m?.device !== device) {
    // What an earlier sign-in counted here is already with the server, under that name.
    if (m?.device) forgetTally();
    const game = savedSolo();
    if (game && !game.id) arrive({ ...game, id: newId() });
    // Nobody knows when a game from before this was kept was last played: before anything played since.
    mark({ device, rev: 0, at: game ? Math.max(1, m?.at ?? 0) : 0, unsent: !!game || ownTally().played > 0 || coached().length > 0 });
  }
  await look();
}

/** Something changed on another device. `rev` says how far things have got. */
export function heard(rev: number): Promise<void> {
  newest = Math.max(newest, rev);
  return work ?? (newest > (marker()?.rev ?? 0) ? look() : Promise.resolve());
}

/** Sends what is unsent, and takes in what is new. */
export function look(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  if (!me) return Promise.resolve();
  if (work) {
    again = true;
    return work;
  }
  work = (async () => {
    do {
      again = false;
      await exchange();
    } while (again || (me && newest > (marker()?.rev ?? 0)));
  })().catch((e) => {
    // Tried again at the next change, or when the internet is back. Not if this device has been cut off.
    newest = 0;
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) me = null;
  }).finally(() => { work = null; });
  return work;
}

/** For tests: when nothing is waiting or on its way. */
export const settled = async (): Promise<void> => {
  while (timer || work) await (work ?? look());
};

onChange((played) => {
  if (!me) return;
  mark({ unsent: true, ...(played ? { at: Date.now() } : {}) });
  // A move often changes the count of games as well, a moment later.
  clearTimeout(timer);
  timer = setTimeout(() => void look(), 100);
});

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) void look(); });
}

const same = (a: SoloSaved | null, b: SoloSaved | null) => a?.id === b?.id && a?.seq === b?.seq && a?.minded === b?.minded;

async function exchange(): Promise<void> {
  const before = marker();
  if (!before) return;
  const game = savedSolo();
  let answer: Answer;
  mark({ unsent: false });
  try {
    answer = before.unsent
      ? await api<Answer>('/api/me/progress', { rev: before.rev, at: before.at, game, tally: ownTally(), coached: coached() }, { evenIfClosing: true })
      : await api<Answer>('/api/me/progress');
  } catch (e) {
    if (before.unsent) mark({ unsent: true });
    throw e;
  }
  const played = marker()?.unsent;
  setOthers(answer.others);
  setCoached(answer.coached);
  if (played && (before.unsent ? same(answer.game, game) : true)) {
    // Somebody played on here meanwhile. That goes next, from what was sent, or to be settled against what is there.
    if (before.unsent) mark({ rev: answer.rev });
    again = true;
    return;
  }
  mark({ rev: answer.rev, at: answer.at, unsent: false });
  if (same(answer.game, savedSolo())) return;
  if (answer.game?.setup?.gameId === 'solitaire') {
    try {
      countedElsewhere(gameById('solitaire').view(answer.game.state, 0) as solitaire.View);
    } catch { /* A game this version can't read is counted when it's played. */ }
  }
  arrive(answer.game);
}
