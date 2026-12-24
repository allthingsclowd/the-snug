/** Games of Solitaire played and won, kept on this phone only. A deal counts once, from its first move. */
import type { solitaire } from '@snug/engine';

const KEY = 'snug-solitaire';
export interface Tally { played: number; won: number; deal: number | null; wonDeal: number | null }

function read(): Tally {
  const t = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Tally> | null;
  const whole = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 ? (n as number) : 0);
  return { played: whole(t?.played), won: whole(t?.won), deal: t?.deal ?? null, wonDeal: t?.wonDeal ?? null };
}

/** Counts this deal if it hasn't been counted, and gives the totals. Null when the phone won't keep them. */
export function tally(view: Pick<solitaire.View, 'dealId' | 'moveCount' | 'winner'>): Tally | null {
  try {
    const t = read();
    const won = view.winner !== null;
    if (view.moveCount > 0 && t.deal !== view.dealId) { t.played++; t.deal = view.dealId; }
    if (won && t.wonDeal !== view.dealId) { t.won++; t.wonDeal = view.dealId; }
    localStorage.setItem(KEY, JSON.stringify(t));
    return t;
  } catch {
    return null;
  }
}
