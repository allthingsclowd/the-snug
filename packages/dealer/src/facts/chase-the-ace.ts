/** Chase the Ace in plain words. A card is named only once it has been turned up for everyone. */
import { chaseTheAce, goFish, rankOf } from '@snug/engine';
import type { Seat } from '@snug/engine';
import type { Moment } from '../moments.ts';
import { list, the } from '../words.ts';
import type { Names } from '../words.ts';

type Event = chaseTheAce.Event;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five'];

export function fact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const who = (seat: Seat) => (me(seat) ? 'you' : names(seat));
  /** "You" comes first in a list of names. */
  const all = (seats: Seat[]) => list([...seats.filter(me).map(() => 'You'), ...seats.filter((s) => !me(s)).map(names)]);
  const are = (seats: Seat[]) => (seats.length > 1 || seats.some(me) ? 'are' : 'is');

  switch (event.t) {
    case 'deal':
      return `${Who(event.dealer)} dealt a card each. ${Who(event.first)} ${me(event.first) ? 'go' : 'goes'} first.`;
    case 'keep':
      return `${Who(event.seat)} kept ${me(event.seat) ? 'your' : 'their'} card.`;
    case 'swap':
      return `${Who(event.seat)} swapped with ${who(event.to)}.`;
    case 'king':
      return `${Who(event.to)} ${me(event.to) ? 'have' : 'has'} a king! No swap for ${who(event.seat)}.`;
    case 'cut':
      return event.king ? `${Who(event.seat)} cut a king! No swap for ${who(event.seat)}.` : `${Who(event.seat)} swapped with the pack.`;
    case 'show':
      return shown(event);
    case 'over':
      return `${Who(event.seat)} won, with ${NUMBERS[event.lives]} ${event.lives === 1 ? 'life' : 'lives'} left.`;
  }

  function shown({ cards, lost, out, saved, king }: Extract<Event, { t: 'show' }>): string {
    const [first] = lost as [Seat];
    const low = cards.find((c) => c.seat === first)!.card;
    const cost = out.length ? `${are(lost)} out` : 'lost a life';
    if (king) return `${Who(first)} cut a king, and ${cost}.`;
    if (lost.length === 1) return `${Who(first)} ${me(first) ? 'were' : 'was'} lowest, with ${the(low)}, and ${cost}.`;
    const twos = goFish.rankPlural(rankOf(low));
    if (saved) return `${all(lost)} tied with ${twos}. ${lost.some(me) ? 'You' : 'They'}’d ${lost.length === 2 ? 'both' : 'all'} be out, so nobody loses a life.`;
    return `${all(lost)} tied for lowest with ${twos}, and lost a life each.${out.length ? ` ${all(out)} ${are(out)} out.` : ''}`;
  }
}

export const moments = (events: Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);
