/** Computer players for Rummy. They see one player's view and nothing more. */
import type { Card } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { arrange, extend, pointsOf } from './melds.ts';
import { easyThrow, worstCard } from './sense.ts';
import type { Move, View } from './types.ts';

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  const { hand, moves } = you;
  const { aces, players } = view.config;

  if (view.phase === 'draw') {
    const top = view.discards.at(-1)!;
    return { t: 'draw', from: wants(view, top) && (level === 'sharp' || rng.below(5) > 0) ? 'pile' : 'pack' };
  }

  // Put down the melds that leave least in hand. Holding on to them only risks being caught with them.
  const best = arrange(hand, aces);
  const melds = moves.filter((m) => m.t === 'meld');
  const chosen = melds.find((m) => best.melds.some((b) => b.length === m.cards.length && b.every((c) => m.cards.includes(c))));
  if (chosen) return chosen;
  // Add a loose card to the table, but not one that a meld still waiting in the hand needs.
  const layoff = moves.filter((m) => m.t === 'layoff' && best.dead.includes(m.card)).sort((a, b) => cost(b, aces) - cost(a, aces))[0];
  if (layoff) return layoff;

  const choices = moves.flatMap((m) => (m.t === 'discard' ? [m.card] : []));
  const loose = choices.filter((c) => best.dead.includes(c));
  const pool = loose.length ? loose : choices;
  if (level === 'sharp' && pool.length > 1) {
    const seen = [...hand, ...view.discards, ...view.melds.flatMap((m) => m.cards), ...view.seats.flatMap((s) => s.picked)];
    return { t: 'discard', card: worstCard(hand, pool, seen, view.seats[(you.seat + 1) % players]!.picked, aces) };
  }
  return { t: 'discard', card: easyThrow(hand, pool, aces, rng) };
}

const cost = (m: Move, aces: 'low' | 'both'): number => (m.t === 'layoff' ? pointsOf(m.card, aces) : 0);

/** The top of the pile is worth taking if it makes a set or run, or goes straight onto the table. */
function wants(view: View, top: Card): boolean {
  const you = view.you!;
  const { aces, ownFirst } = view.config;
  const now = arrange(you.hand, aces);
  const then = arrange([...you.hand, top], aces);
  if (then.points < now.points || (then.points === now.points && then.melds.some((m) => m.includes(top)))) return true;
  // It goes straight down, and the throw at the end of the turn then leaves one card fewer than drawing from the pack would.
  return (!ownFirst || view.seats[you.seat]!.opened) && view.melds.some((m) => extend(m.cards, top, aces) !== null);
}
