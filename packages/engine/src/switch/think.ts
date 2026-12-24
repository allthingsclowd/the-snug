/** Computer players: keep aces for trouble, turn the screw on anyone nearly out, and steer to the suit held most. */
import { rankOf, suitOf, SUITS } from '../cards.ts';
import type { Card, Suit } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { points } from './rules.ts';
import type { Move, MoveOffer, View } from './types.ts';

type Offer = Extract<MoveOffer, { t: 'play' }>;

const held = (hand: readonly Card[], suit: Suit): number => hand.filter((c) => suitOf(c) === suit && rankOf(c) !== 'A').length;

/** Every way worth considering of playing from one offer: alone, or with all the rest, ending on each suit in turn. */
function ways(offer: Offer): Card[][] {
  const { card, more, most } = offer;
  if (!more.length || most === 1) return [[card]];
  return [[card], ...more.map((last) => [card, ...more.filter((c) => c !== last).slice(0, most - 2), last])];
}

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you;
  if (!you || !you.moves.length) throw new Error('No move to choose');
  const { hand, moves } = you;

  if (view.phase === 'suit') {
    const suit = [...SUITS].sort((a, b) => held(hand, b) - held(hand, a))[0]!;
    return { t: 'suit', suit: level === 'gentle' && rng.below(4) === 0 ? SUITS[rng.below(4)]! : suit };
  }
  const plays = moves.filter((m): m is Offer => m.t === 'play').flatMap(ways);
  if (!plays.length) {
    const other = moves.find((m) => m.t !== 'play')!;
    return { t: other.t } as Move;
  }
  if (level === 'gentle' && rng.below(3) === 0) return { t: 'play', cards: plays[rng.below(plays.length)]! };

  const nextCards = view.seats[view.next]!.cards;
  const danger = nextCards <= 2;
  const score = (cards: Card[]): number => {
    const left = hand.filter((c) => !cards.includes(c));
    if (!left.length) return 1000;
    const last = cards[cards.length - 1]!;
    const rank = rankOf(last);
    // Cards gone, and the points they would have cost.
    let n = 6 * cards.length + cards.reduce((sum, c) => sum + points(c), 0) / 10;
    // How well the rest of the hand follows on.
    n += rank === 'A' ? 0 : 2 * held(left, suitOf(last)) + left.filter((c) => rankOf(c) === rank).length;
    // Aces get you out of anything, so they wait, though not until someone else goes out.
    if (rank === 'A') n -= (danger ? 6 : 22) + 8 * (cards.length - 1);
    const nasty = rank === '2' || rank === '8' || (rank === 'J' && (view.owed || view.config.jacks === 'black' || danger));
    if (nasty) n += danger ? 14 : -3;
    return n;
  };
  const best = plays.reduce((a, b) => (score(b) > score(a) ? b : a));
  return { t: 'play', cards: best };
}
