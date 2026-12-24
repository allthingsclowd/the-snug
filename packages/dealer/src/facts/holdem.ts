/** Texas Hold'em in plain words. Nothing is ever said about a hand that was folded. */
import type { Seat, holdem } from '@snug/engine';
import type { Moment } from '../moments.ts';
import type { Names } from '../words.ts';
import { list, the } from '../words.ts';
import { chips } from './pontoon.ts';

type Event = holdem.Event;

export function holdemFact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const who = (seat: Seat) => (me(seat) ? 'you' : names(seat));

  switch (event.t) {
    case 'deal': {
      const { button, small, big, blinds } = event;
      const up = event.up ? `The blinds go up to ${blinds[0]} and ${blinds[1]}. ` : '';
      return `${up}${me(button) ? 'You are' : `${names(button)} is`} the dealer. ${Who(small.seat)} put in ${small.amount} and ${who(big.seat)} put in ${big.amount}.`;
    }
    case 'fold': return `${Who(event.seat)} folded.`;
    case 'check': return `${Who(event.seat)} checked.`;
    case 'call': return `${Who(event.seat)} called ${event.amount}${event.allIn ? ', and went all in' : ''}.`;
    case 'raise':
      if (event.allIn) return `${Who(event.seat)} went all in, for ${event.to}!`;
      return event.bet ? `${Who(event.seat)} bet ${event.to}.` : `${Who(event.seat)} raised to ${event.to}.`;
    case 'back': return `${chips(event.amount)} nobody matched ${event.amount === 1 ? 'goes' : 'go'} back to ${who(event.seat)}.`;
    case 'street': {
      const cards = list(event.cards.map(the));
      return event.street === 'flop' ? `Three cards to share: ${cards}.` : event.street === 'turn' ? `The fourth card: ${cards}.` : `The last card: ${cards}.`;
    }
    case 'open': return 'The betting is over, so the cards go face up.';
    case 'show': return `${me(event.seat) ? 'You have' : `${names(event.seat)} has`} ${event.name}.`;
    case 'pot': {
      const { winners, amount, name, side } = event;
      if (winners.length > 1) return `${list(winners.map((w, i) => (i === 0 ? Who(w.seat) : who(w.seat))))} share ${side ? 'a side pot of ' : ''}${chips(amount)}, each with ${name}.`;
      const winner = winners[0]!.seat;
      if (name === null) return `${Who(winner)} won ${chips(amount)}. Everyone else folded.`;
      return `${Who(winner)} won ${side ? 'a side pot of ' : ''}${chips(amount)} with ${name}.`;
    }
    case 'out': return `${me(event.seat) ? 'You are' : `${names(event.seat)} is`} out of chips.`;
    case 'over': return me(event.side) ? 'You won the game!' : `${names(event.side)} won the game.`;
  }
}

export const holdemMoments = (events: Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);
