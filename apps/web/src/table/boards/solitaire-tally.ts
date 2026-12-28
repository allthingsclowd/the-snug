/**
 * Games of Solitaire played and won. A deal counts once, from its first move, on whichever device that was made. Each device
 * counts its own, and keeps what its owner's other devices have counted beside it.
 */
import type { solitaire } from '@snug/engine';
import { changed } from '../kept.ts';

const KEY = 'snug-solitaire';
const OTHERS = 'snug-solitaire-others';
export interface Counts { played: number; won: number }
export interface Tally extends Counts { deal: number | null; wonDeal: number | null }
type Deal = Pick<solitaire.View, 'dealId' | 'moveCount' | 'winner'>;

const whole = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0);

function read(key = KEY): Tally {
  const t = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Tally> | null;
  return { played: whole(t?.played), won: whole(t?.won), deal: t?.deal ?? null, wonDeal: t?.wonDeal ?? null };
}
const write = (t: Tally) => localStorage.setItem(KEY, JSON.stringify(t));

/** Counts this deal if it hasn't been counted, and gives this device's totals. Null when it won't keep them. */
export function tally(view: Deal): Tally | null {
  try {
    const t = read();
    const before = t.played + t.won;
    const won = view.winner !== null;
    if (view.moveCount > 0 && t.deal !== view.dealId) { t.played++; t.deal = view.dealId; }
    if (won && t.wonDeal !== view.dealId) { t.won++; t.wonDeal = view.dealId; }
    write(t);
    if (t.played + t.won > before) changed();
    return t;
  } catch {
    return null;
  }
}

/** The same, with the games played on their other devices. */
export function total(view: Deal): Counts | null {
  const t = tally(view);
  if (!t) return null;
  const others = read(OTHERS);
  return { played: t.played + others.played, won: t.won + others.won };
}

/** A deal has come from another device, which has counted it as far as it has got. */
export function countedElsewhere(view: Deal): void {
  try {
    const t = read();
    if (view.moveCount > 0) t.deal = view.dealId;
    if (view.winner !== null) t.wonDeal = view.dealId;
    write(t);
  } catch { /* It won't keep a count anyway. */ }
}

export function ownTally(): Counts {
  try {
    const { played, won } = read();
    return { played, won };
  } catch {
    return { played: 0, won: 0 };
  }
}
export function setOthers(others: Counts): void {
  try { localStorage.setItem(OTHERS, JSON.stringify(others)); } catch { /* As above. */ }
}
/** Starts this device's count again, still knowing the deal on it has been counted. */
export function forgetTally(): void {
  try { write({ ...read(), played: 0, won: 0 }); } catch { /* As above. */ }
}
