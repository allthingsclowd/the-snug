/** Bastard Brag in plain words. A card is named only if it lay face up, or once every hand has been shown. */
import { brag } from '@snug/engine';
import type { Seat } from '@snug/engine';
import type { Moment } from '../moments.ts';
import { count, list, the } from '../words.ts';
import type { Names } from '../words.ts';

type Event = brag.Event;

export function fact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  /** "You" comes first in a list of names. */
  const all = (seats: Seat[]) => list([...seats.filter(me).map(() => 'You'), ...seats.filter((s) => !me(s)).map(names)]);
  const are = (seats: Seat[]) => (seats.length > 1 || seats.some(me) ? 'are' : 'is');

  switch (event.t) {
    case 'deal':
      return `${Who(event.dealer)} dealt three cards each. ${Who(event.first)} ${me(event.first) ? 'go' : 'goes'} first.`;
    case 'swap':
      return `${Who(event.seat)} swapped ${the(event.give)} for ${the(event.take)}.`;
    case 'all':
      return `${Who(event.seat)} swapped all three.`;
    case 'knock':
      return `${Who(event.seat)} knocked! ${viewer === null || me(event.seat) ? 'Everyone else gets' : 'You get'} one more go.`;
    case 'keep':
      return `${Who(event.seat)} kept ${me(event.seat) ? 'your' : 'their'} cards.`;
    case 'show':
      return shown(event);
    case 'over':
      return `${Who(event.seat)} won, with ${count(event.lives, 'life', 'lives')} left.`;
  }

  function shown({ hands, lost, out, saved }: Extract<Event, { t: 'show' }>): string {
    const hand = brag.handName(hands.find((h) => h.seat === lost[0])!.cards);
    if (lost.length === 1) return `${all(lost)} had the worst hand, ${hand}, and ${out.length ? `${are(lost)} out` : 'lost a life'}.`;
    if (saved) return `${all(lost)} tied, ${hand}. ${lost.some(me) ? 'You' : 'They'}’d ${lost.length === 2 ? 'both' : 'all'} be out, so nobody loses a life.`;
    return `${all(lost)} tied for the worst hand, ${hand}, and lost a life each.${out.length ? ` ${all(out)} ${are(out)} out.` : ''}`;
  }
}

export const moments = (events: Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);
