/** Switch in words. */
import type { Seat, switchGame } from '@snug/engine';
import type { Moment } from '../moments.ts';
import type { Words } from '../games.ts';
import { count, suitWord, the } from '../words.ts';
import type { Names } from '../words.ts';
import { cardsInWords } from './shithead.ts';

function fact(event: switchGame.Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const who = (seat: Seat) => (me(seat) ? 'you' : names(seat));
  switch (event.t) {
    case 'deal': return `${event.dealNo > 1 ? `Deal ${event.dealNo}: ` : ''}${event.dealNo > 1 ? who(event.dealer) : Who(event.dealer)} dealt. The first card is ${the(event.card)}.`;
    case 'play': {
      const top = event.cards[event.cards.length - 1]!;
      const played = `${Who(event.seat)} played ${cardsInWords(event.cards)}${event.cards.length > 1 ? `, with ${the(top)} on top` : ''}.`;
      if (event.cancelled) return `${played} That cancels the pick-up.`;
      return event.owed ? `${played} That's ${count(event.owed, 'card')} to pick up!` : played;
    }
    case 'suit': return `${Who(event.seat)} changed the suit to ${suitWord(event.suit)}.`;
    case 'draw': return event.owed ? `${Who(event.seat)} had to pick up ${count(event.count, 'card')}.` : `${Who(event.seat)} picked up a card.`;
    case 'keep': return `${Who(event.seat)} kept it.`;
    case 'pass': return `${Who(event.seat)} passed: there are no cards left to pick up.`;
    case 'last-card': return `Last card! ${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} only one left.`;
    case 'turn-round': return `Play turns round the other way. ${Who(event.next)} ${me(event.next) ? 'are' : 'is'} next.`;
    case 'miss': return `${Who(event.seat)} ${me(event.seat) ? 'miss' : 'misses'} a turn.`;
    case 'reshuffle': return 'The cards ran out, so the pile is shuffled to use again. Its top card stays.';
    case 'went-out': return `${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} no cards left!`;
    case 'dealt-out': {
      const scores = event.scores.map((n, seat) => `${Who(seat)} ${n}`).join(', ');
      return `${Who(event.seat)} won the deal and ${me(event.seat) ? 'score' : 'scores'} ${event.points} for the cards the others held. Scores: ${scores}.`;
    }
    case 'over': return `${Who(event.seat)} won the game${me(event.seat) ? '!' : '.'}`;
  }
}

const moments = (events: switchGame.Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);

export const switchWords: Words = { fact, moments };
