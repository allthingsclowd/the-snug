/** Computer players for Gin Rummy. They see one player's view and nothing more. */
import type { Card } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { arrange } from '../rummy/melds.ts';
import { afterThrow, easyThrow, worstCard } from '../rummy/sense.ts';
import type { Move, View } from './types.ts';

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  const { hand, moves } = you;
  const can = (t: Move['t']) => moves.some((m) => m.t === t);

  if (!can('discard')) {
    const top = view.discards.at(-1);
    const pile = moves.some((m) => m.t === 'draw' && m.from === 'pile');
    if (pile && top && wants(hand, top, level, rng)) return { t: 'draw', from: 'pile' };
    return can('pass') ? { t: 'pass' } : { t: 'draw', from: 'pack' };
  }

  const knock = moves.find((m) => m.t === 'knock');
  if (knock && knock.points <= willKnockWith(view, level)) return { t: 'knock', card: knock.card };

  const choices = moves.flatMap((m) => (m.t === 'discard' ? [m.card] : []));
  if (level === 'sharp') {
    const seen = [...hand, ...view.discards, ...view.seats.flatMap((s) => s.picked)];
    return { t: 'discard', card: worstCard(hand, choices, seen, view.seats[1 - you.seat]!.picked, 'low') };
  }
  const { dead } = arrange(hand);
  const loose = choices.filter((c) => dead.includes(c));
  return { t: 'discard', card: easyThrow(hand, loose.length ? loose : choices, 'low', rng) };
}

/** Is the card on the pile worth more than an unknown one? Only if it completes something. */
function wants(hand: Card[], top: Card, level: BotLevel, rng: Rng): boolean {
  const with11 = [...hand, top];
  const { melds } = arrange(with11);
  if (!melds.some((m) => m.includes(top))) return false;
  if (afterThrow(with11, 'low', top) >= arrange(hand).points) return false;
  return level === 'sharp' || rng.below(5) > 0;
}

/** Early on almost any knock is good. Later the other player is likely to be low too, so wait for a better one. */
function willKnockWith(view: View, level: BotLevel): number {
  if (level === 'gentle') return view.pack > 8 ? 6 : 10;
  return view.pack >= 19 ? 10 : view.pack >= 11 ? 7 : 5;
}
