/**
 * Where the table gets its game from. One version asks the server; the other runs the engine in the page, which makes
 * the play-the-computer page work with no server at all.
 */
import { cryptoRng, gameById } from '@snug/engine';
import type { BotLevel, Game, Seat, spoilFive } from '@snug/engine';
import { banter, fact, moments } from '@snug/dealer';
import type { Tone } from '@snug/dealer';
import { api, onLive } from '../api.ts';

export type View = spoilFive.View;
export type Move = spoilFive.Move;

export interface Frame {
  seq: number;
  view: View;
  facts: string[];
  line: string | null;
}

export interface SeatInfo {
  name: string;
  bot: boolean;
  minded: boolean;
  canMind?: boolean;
}

export interface TableData {
  id: string;
  name: string;
  gameId: string;
  seq: number;
  you: Seat | null;
  seats: SeatInfo[];
  view: View;
  recent: { seq: number; facts: string[]; line: string | null }[];
  over: boolean;
  pace?: 'live' | 'slow';
  groupId?: string;
}

export interface TableSource {
  readonly solo: boolean;
  load(): Promise<TableData>;
  move(seq: number, move: Move): Promise<{ frames: Frame[]; stale: boolean; table?: TableData }>;
  /**
   * Frames pushed as anyone plays. `reload(true)` after a dropped connection comes back, when frames may have been
   * missed; `reload(false)` when something else changed, such as who is minding a hand.
   */
  listen(onFrames: (frames: Frame[]) => void, reload: (full: boolean) => void): () => void;
  mind(seat: Seat): Promise<void>;
  takeBack(): Promise<void>;
  leave(): Promise<void>;
}

function readSeen(gameId: string): number | null {
  try {
    const v = localStorage.getItem(`snug-seen-${gameId}`);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}
function writeSeen(gameId: string, seq: number): void {
  try {
    localStorage.setItem(`snug-seen-${gameId}`, String(seq));
  } catch {
    // Not saved: "since your last go" will just be empty next time.
  }
}

export function serverSource(gameId: string): TableSource {
  return {
    solo: false,
    async load() {
      // "Since your last go" lists only what this phone hasn't shown yet.
      const seen = readSeen(gameId);
      const t = await api<TableData>(`/api/games/${gameId}${seen === null ? '' : `?since=${seen}`}`);
      if (seen === null) t.recent = [];
      writeSeen(gameId, t.seq);
      return t;
    },
    async move(seq, move) {
      const res = await api<{ frames: Frame[]; stale: boolean; table?: TableData }>(`/api/games/${gameId}/move`, { seq, move });
      const last = res.frames.at(-1)?.seq ?? res.table?.seq;
      if (last !== undefined) writeSeen(gameId, last);
      return res;
    },
    listen(onFrames, reload) {
      return onLive((m) => {
        if (m.t === 'frames' && m.gameId === gameId) {
          const frames = m.frames as Frame[];
          if (frames.length) writeSeen(gameId, frames[frames.length - 1]!.seq);
          onFrames(frames);
        }
        if (m.t === 'reconnected') reload(true);
        if (m.t === 'changed') reload(false);
      });
    },
    mind: (seat) => api(`/api/games/${gameId}/mind`, { seat }),
    takeBack: () => api(`/api/games/${gameId}/take-back`, {}),
    leave: () => api(`/api/games/${gameId}/leave`, {}),
  };
}

// ---------- Playing the computer, in the page ----------

const SOLO_KEY = 'snug-solo-game';
const COMPUTERS = ['Biddy', 'Seamus', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Maeve', 'Cormac', 'Brid'];

export interface SoloSetup {
  gameId: string;
  computers: number;
  level: BotLevel;
  tone: Tone;
  options: Record<string, string>;
}

interface SoloSaved {
  setup: SoloSetup;
  state: unknown;
  seq: number;
  names: string[];
  minded: boolean;
}

export function savedSolo(): SoloSaved | null {
  try {
    const raw = localStorage.getItem(SOLO_KEY);
    return raw ? (JSON.parse(raw) as SoloSaved) : null;
  } catch {
    return null;
  }
}

export function clearSolo(): void {
  try {
    localStorage.removeItem(SOLO_KEY);
  } catch {
    // Private browsing: nothing was saved.
  }
}

export function newSolo(setup: SoloSetup): void {
  const game = gameById(setup.gameId);
  const players = setup.computers + 1;
  const first = game.start({ players, options: setup.options }, cryptoRng());
  const names = ['You', ...COMPUTERS.slice(0, setup.computers).map((n) => `${n} (computer)`)];
  const saved: SoloSaved = { setup, state: first.state, seq: 1, names, minded: false };
  localStorage.setItem(SOLO_KEY, JSON.stringify(saved));
}

export function soloSource(): TableSource {
  const rng = cryptoRng();
  let saved = savedSolo();
  if (!saved) throw new Error('No game');
  const game: Game = gameById(saved.setup.gameId);
  const persist = () => {
    try {
      localStorage.setItem(SOLO_KEY, JSON.stringify(saved));
    } catch {
      // Storage full or blocked: the game still plays, it just won't survive closing the page.
    }
  };
  const names = (seat: Seat) => saved!.names[seat] ?? 'Someone';
  const table = (): TableData => ({
    id: 'solo', name: game.name, gameId: game.id, seq: saved!.seq, you: 0,
    seats: saved!.names.map((name, i) => ({ name, bot: i !== 0, minded: i === 0 && saved!.minded })),
    view: game.view(saved!.state, 0) as View, recent: [], over: game.isOver(saved!.state),
  });

  /** As the server does: dealer and computers act until it's your go. */
  function run(firstEvents: unknown[]): Frame[] {
    const s = saved!;
    const frames: Frame[] = [];
    const all: unknown[] = [...firstEvents];
    const push = (events: unknown[]) => {
      frames.push({
        seq: ++s.seq,
        view: game.view(s.state, 0) as View,
        facts: (events as spoilFive.Event[]).map((e) => fact(e, 0, names)).filter((f): f is string => f !== null),
        line: null,
      });
    };
    push(firstEvents);
    for (let i = 0; i < 500 && !game.isOver(s.state); i++) {
      let step;
      if (game.dealerDue(s.state)) step = game.dealerActs(s.state, rng);
      else {
        const seat = game.toAct(s.state)[0]!;
        if (seat === 0 && !s.minded) break;
        step = game.play(s.state, seat, game.think(game.view(s.state, seat), seat === 0 ? 'gentle' : s.setup.level, rng));
      }
      s.state = step.state;
      all.push(...step.events);
      push(step.events);
    }
    const trumps = (game.view(s.state, null) as View).trumps;
    for (const m of moments(all as spoilFive.Event[], trumps)) {
      const line = banter(m, s.setup.tone, rng);
      if (line) {
        frames[frames.length - 1]!.line = line;
        break;
      }
    }
    persist();
    return frames;
  }

  let listener: ((frames: Frame[]) => void) | null = null;

  return {
    solo: true,
    async load() {
      saved = savedSolo() ?? saved;
      // A fresh game may start with the computers to play first.
      if (saved && saved.seq === 1 && !game.toAct(saved.state).includes(0)) {
        const frames = run([]);
        void frames;
      }
      return table();
    },
    async move(seq, move) {
      if (seq !== saved!.seq) return { stale: true, frames: [], table: table() };
      const step = game.play(saved!.state, 0, move);
      saved!.state = step.state;
      return { stale: false, frames: run(step.events) };
    },
    listen(onFrames) {
      listener = onFrames;
      return () => void (listener = null);
    },
    async mind() {
      saved!.minded = true;
      const frames = run([]);
      listener?.(frames);
    },
    async takeBack() {
      saved!.minded = false;
      persist();
    },
    async leave() {
      clearSolo();
    },
  };
}
