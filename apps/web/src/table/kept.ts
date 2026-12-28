/** The game played alone, as this device keeps it, and who to tell when it changes here or comes from another device. */
import type { BotLevel } from '@snug/engine';
import type { Tone } from '@snug/dealer';

const SOLO_KEY = 'snug-solo-game';

export interface SoloSetup {
  gameId: string;
  computers: number;
  level: BotLevel;
  tone: Tone;
  options: Record<string, string>;
}

export interface SoloSaved {
  /** The game's own, wherever it is played. Missing from one begun before games moved between devices. */
  id?: string;
  setup: SoloSetup;
  state: unknown;
  seq: number;
  names: string[];
  minded: boolean;
}

export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export function savedSolo(): SoloSaved | null {
  try {
    const raw = localStorage.getItem(SOLO_KEY);
    return raw ? (JSON.parse(raw) as SoloSaved) : null;
  } catch {
    return null;
  }
}

function put(game: SoloSaved | null): void {
  try {
    if (game) localStorage.setItem(SOLO_KEY, JSON.stringify(game));
    else localStorage.removeItem(SOLO_KEY);
  } catch {
    // Storage full or blocked: the game still plays, it just won't survive closing the page.
  }
}

/** `played` is true when it was the game that changed, not a count or what the coach has covered. */
let tell: (played: boolean) => void = () => {};
/** Whoever sends changes on to the person's other devices. */
export const onChange = (listener: (played: boolean) => void): void => void (tell = listener);
export const changed = (played = false): void => tell(played);

export function keepSolo(game: SoloSaved | null): void {
  put(game);
  changed(true);
}
export const clearSolo = (): void => keepSolo(null);

const arrivals = new Set<() => void>();
/** Tells of a game that has come from another device and taken this one's place. */
export function onArrival(listener: () => void): () => void {
  arrivals.add(listener);
  return () => void arrivals.delete(listener);
}
export function arrive(game: SoloSaved | null): void {
  put(game);
  for (const listener of arrivals) listener();
}
