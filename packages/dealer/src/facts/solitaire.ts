/** What happens in Solitaire, in a few words each: they sit in a small bubble under the cards. */
import type { Seat, solitaire } from '@snug/engine';
import { capitalise, count, the } from '../words.ts';
import type { Names } from '../words.ts';

export function solitaireFact(event: solitaire.Event, viewer: Seat | null, names: Names): string | null {
  const Who = 'seat' in event ? (event.seat === viewer ? 'You' : names(event.seat)) : '';
  switch (event.t) {
    case 'deal':
      return 'A fresh deal. Good luck!';
    case 'turn': {
      const top = the(event.cards.at(-1)!);
      return event.cards.length === 1 ? `${Who} turned ${top}.` : `${Who} turned ${count(event.cards.length, 'card')}, ${top} on top.`;
    }
    case 'again':
      return `${Who} turned the pack over, to go through it again.`;
    case 'move': {
      const what = capitalise(the(event.card)) + (event.more ? ` and ${count(event.more, 'more card')}` : '');
      const where = event.to === 'home' ? 'went home' : event.onto ? `went on ${the(event.onto)}` : 'took the empty space';
      return `${what} ${where}.${event.shown ? ` Up came ${the(event.shown)}.` : ''}`;
    }
    case 'undo':
      return `${Who} took that back.`;
    case 'finish':
      return 'Every card is face up, so the rest goes home by itself.';
    case 'won':
      return `${Who} won! The whole pack is home, in ${count(event.moves, 'move')}.`;
    case 'gave-up':
      return `${Who} gave up this deal.`;
  }
}
