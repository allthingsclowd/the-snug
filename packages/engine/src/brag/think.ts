/** Computer players for Bastard Brag: how good is each hand they could have, and is it good enough to stop on? */
import { fullDeck } from '../cards.ts';
import type { Card } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { score } from './hands.ts';
import type { Move, View } from './types.ts';

let ranked: number[] | null = null;
/** Every hand there is, worst to best. */
function allHands(): number[] {
  if (ranked) return ranked;
  const pack = fullDeck();
  const out: number[] = [];
  for (let i = 2; i < pack.length; i++) for (let j = 1; j < i; j++) for (let k = 0; k < j; k++) out.push(score([pack[i]!, pack[j]!, pack[k]!]));
  return (ranked = out.sort((a, b) => a - b));
}

/** The share of all hands that a hand with this score beats: 0 for the worst, nearly 1 for the best. */
function share(points: number): number {
  const all = allHands();
  let [low, high] = [0, all.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (all[mid]! < points) low = mid + 1;
    else high = mid;
  }
  return low / all.length;
}

/** How much less they settle for, each time round. */
const PATIENCE = 0.06;

interface Choice { move: Move; hand: Card[]; middle: Card[] }

const choices = ({ middle, you }: View): Choice[] => you!.moves.map((move): Choice => {
  const { hand } = you!;
  if (move.t === 'swap') return { move, hand: hand.map((c) => (c === move.give ? move.take : c)), middle: middle.map((c) => (c === move.take ? move.give : c)) };
  return move.t === 'all' ? { move, hand: middle, middle: hand } : { move, hand, middle };
});

/** How good the hand would be after one more swap, for a card nobody knows yet. */
function hopes({ hand, middle }: Choice): number {
  const unseen = fullDeck().filter((c) => !hand.includes(c) && !middle.includes(c));
  let sum = 0;
  for (const card of unseen) sum += share(Math.max(score(hand), ...hand.map((out) => score(hand.map((c) => (c === out ? card : c))))));
  return sum / unseen.length;
}

/** The first of the best. */
const best = (list: Choice[], worth: (c: Choice) => number): Choice =>
  list.map((c) => ({ c, w: worth(c) })).reduce((a, b) => (b.w > a.w ? b : a)).c;

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const all = choices(view);
  const { hand } = view.you!;
  const now = (c: Choice) => score(c.hand);
  const stay = all.find((c) => c.move.t === 'keep' || c.move.t === 'knock');
  const swaps = all.filter((c) => c !== stay);
  const mine = share(score(hand));

  if (view.knocked !== null) {
    const swap = best(swaps, now);
    return (now(swap) > score(hand) ? swap : stay!).move;
  }
  const left = view.seats.filter((s) => !s.out).length;
  // Hands get better as the cards go round, but nobody waits for ever: each time round they settle for less.
  const laps = Math.floor(view.goesThisDeal / left);
  if (level === 'gentle') {
    // A rule of thumb, and not always the same one: a pair of something is worth stopping on.
    if (stay && mine > 0.85 - PATIENCE * laps + rng.below(16) / 100) return stay.move;
    return best(swaps, (c) => share(now(c)) + rng.below(12) / 100).move;
  }
  if (stay && mine > 0.96 - PATIENCE * laps) return stay.move;
  return best(swaps, (c) => share(now(c)) + hopes(c)).move;
}
