/** Computer players for Go Fish. They work from what everyone has heard, and from their own cards. */
import { rankOf } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import type { Move, View } from './types.ts';

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const moves = view.you!.moves;
  if (level === 'gentle') {
    // Mostly a guess, now and then a good memory, and seldom an ask that was only just turned down.
    if (rng.below(6) !== 0) {
      const fresh = moves.filter((m) => !view.lacks[m.to]!.includes(m.rank));
      const from = fresh.length && rng.below(2) !== 0 ? fresh : moves;
      return from[rng.below(from.length)]!;
    }
  }
  const scored = moves.map((move) => ({ move, worth: worth(view, move) }));
  const best = Math.max(...scored.map((s) => s.worth));
  const top = scored.filter((s) => s.worth >= best - 1e-9);
  return top[rng.below(top.length)]!.move;
}

/** How good an ask looks: the chance of getting something, and a little more for finishing a book. */
function worth(view: View, { to, rank }: Move): number {
  const you = view.you!;
  const mine = you.hand.filter((c) => rankOf(c) === rank).length;
  const sure = view.known[to]![rank] ?? 0;
  if (sure > 0) return 10 + mine + sure;
  if (view.lacks[to]!.includes(rank)) return 0;
  const placed = view.known.reduce((n, k, seat) => (seat === you.seat ? n : n + (k[rank] ?? 0)), 0);
  const loose = Math.max(0, 4 - mine - placed);
  // Where the loose ones may be: the pool, or a hand not known to be without them.
  const hidden = view.pool + view.seats.reduce((n, s) => (s.seat === you.seat || view.lacks[s.seat]!.includes(rank) ? n : n + s.cards), 0);
  const miss = (1 - view.seats[to]!.cards / Math.max(1, hidden)) ** loose;
  return (1 - miss) * (1 + mine * 0.4);
}
