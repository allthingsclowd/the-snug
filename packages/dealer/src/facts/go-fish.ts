/**
 * Go Fish in plain words, short enough for one line in the bubble on a small phone. A drawn card is named only when it was the one asked for, and so was shown to everyone.
 */
import { goFish, rankName } from '@snug/engine';
import type { Seat } from '@snug/engine';
import type { Moment } from '../moments.ts';
import { count, list } from '../words.ts';
import type { Names } from '../words.ts';

type Event = goFish.Event;
const { rankPlural } = goFish;
const NUMBERS = ['no', 'one', 'two', 'three'];

export function fact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const who = (seat: Seat) => (me(seat) ? 'you' : names(seat));
  /** A good ask, or a lucky fish, earns another go. */
  const again = (seat: Seat) => (me(seat) ? ' Ask again!' : '');

  switch (event.t) {
    case 'deal':
      return `${Who(event.dealer)} dealt ${count(event.each, 'card')} each. ${Who(event.first)} ${me(event.first) ? 'go' : 'goes'} first.`;
    case 'ask':
      return `${Who(event.seat)} asked ${who(event.to)} for ${rankPlural(event.rank)}.`;
    case 'gave':
      return `${Who(event.to)} gave ${who(event.seat)} ${NUMBERS[event.cards.length]} ${event.cards.length === 1 ? rankName(event.rank) : rankPlural(event.rank)}.${again(event.seat)}`;
    case 'go-fish':
      return `${Who(event.to)} ${me(event.to) ? 'have' : 'has'} no ${rankPlural(event.rank)}.${event.poolEmpty ? '' : ' Go fish!'}`;
    case 'drew': {
      if (!event.card) return `${Who(event.seat)} fished a card.`;
      const a = event.rank === 'A' || event.rank === '8' ? 'an' : 'a';
      return `${Who(event.seat)} fished ${a} ${rankName(event.rank)}!${again(event.seat) || ' Another go.'}`;
    }
    case 'book':
      return `${Who(event.seat)} made a book of ${rankPlural(event.rank)}!`;
    case 'refill':
      return `${Who(event.seat)} ran out, and took ${count(event.count, 'card')}.`;
    case 'over': {
      const others = event.winners.filter((s) => !me(s)).map(names);
      const mine = event.winners.some(me);
      const everyone = mine ? list(['You', ...others]) : list(others);
      const books = count(event.books, 'book');
      return event.winners.length > 1 ? `${everyone} tied with ${books} each.` : `${everyone} won with ${books}.`;
    }
  }
}

/** The dealer's lines at the end speak of a winner, so a tie gets none. */
export const moments = (events: Event[]): Moment[] =>
  events.some((e) => e.t === 'over' && e.winners.length === 1) ? ['game-won'] : [];
