/** Words both rummy games share. */
import { rankName, rankOf, suitName, suitOf } from '@snug/engine';
import type { Card, Seat, rummy } from '@snug/engine';
import type { Moment } from '../moments.ts';
import type { Names } from '../words.ts';
import { list } from '../words.ts';

/** Who did it, from the viewer's side. */
export const people = (viewer: Seat | null, names: Names) => {
  const me = (seat: Seat) => seat === viewer;
  return {
    me,
    Who: (seat: Seat) => (me(seat) ? 'You' : names(seat)),
    who: (seat: Seat) => (me(seat) ? 'you' : names(seat)),
    whose: (seat: Seat) => (me(seat) ? 'your' : `${names(seat)}’s`),
  };
};

const plural = (card: Card): string => (rankOf(card) === '6' ? 'sixes' : `${rankName(rankOf(card))}s`);

/** "three kings", or "the five, six and seven of hearts". */
export function meldWords(cards: Card[], kind: rummy.MeldKind): string {
  if (kind === 'set') return `${cards.length === 4 ? 'four' : 'three'} ${plural(cards[0]!)}`;
  const ranks = cards.map((c) => rankName(rankOf(c)));
  const suit = suitName(suitOf(cards[0]!));
  return cards.length > 4 ? `the ${ranks[0]} up to the ${ranks.at(-1)} of ${suit}` : `the ${list(ranks)} of ${suit}`;
}
/** A meld already on the table: "the kings", "the run of hearts". */
export const onTable = (cards: Card[], kind: rummy.MeldKind): string =>
  (kind === 'set' ? `the ${plural(cards[0]!)}` : `the run of ${suitName(suitOf(cards[0]!))}`);

/** A game won by five points or fewer is close. */
export function endings(events: { t: string; seat?: Seat; scores?: number[] }[]): Moment[] {
  const over = events.find((e) => e.t === 'over');
  if (!over?.scores) return [];
  const rest = over.scores.filter((_, seat) => seat !== over.seat);
  return over.scores[over.seat!]! - Math.max(...rest) <= 5 ? ['close-finish', 'game-won'] : ['game-won'];
}
