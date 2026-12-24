/** Shithead in words. The game's own name is the only rude thing about it, so it never appears here. */
import { rankName, rankOf } from '@snug/engine';
import type { Card, Rank, Seat, shithead } from '@snug/engine';
import type { Moment } from '../moments.ts';
import type { Words } from '../games.ts';
import { count, the } from '../words.ts';
import type { Names } from '../words.ts';

/** "sevens", "sixes". */
export const plural = (rank: Rank): string => (rank === '6' ? 'sixes' : `${rankName(rank)}s`);
/** "a seven", "an ace". */
export const one = (rank: Rank): string => `${rank === 'A' || rank === '8' ? 'an' : 'a'} ${rankName(rank)}`;
const NUMBER = ['no', 'one', 'two', 'three', 'four'];
/** "the seven of hearts", "two sevens". */
export const cardsInWords = (cards: readonly Card[]): string =>
  cards.length === 1 ? the(cards[0]!) : `${NUMBER[cards.length]} ${plural(rankOf(cards[0]!))}`;

const PLACES = ['first', 'second', 'third', 'fourth'];

function fact(event: shithead.Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  switch (event.t) {
    case 'deal': return `${Who(event.dealer)} dealt. First, everyone may swap cards.`;
    case 'swap': return `${Who(event.seat)} put ${one(rankOf(event.give))} on the table and took ${one(rankOf(event.take))} into hand.`;
    case 'ready': return `${Who(event.seat)} ${me(event.seat) ? 'are' : 'is'} ready.`;
    case 'starts': return `${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} ${one(event.rank)}, the lowest card ${event.where === 'table' ? 'face up' : 'in hand'}, and ${me(event.seat) ? 'start' : 'starts'}.`;
    case 'play': return `${Who(event.seat)} played ${cardsInWords(event.cards)}.`;
    case 'turned': return `${Who(event.seat)} turned over ${the(event.card)}. ${event.fits ? 'It fits!' : "It doesn't fit."}`;
    case 'burn': {
      const why = event.why === 'ten' ? 'The ten clears the pile.' : 'Four of a kind clears the pile.';
      return `${why} ${event.again ? `${Who(event.seat)} ${me(event.seat) ? 'go' : 'goes'} again.` : `${Who(event.next)} ${me(event.next) ? 'lead' : 'leads'} next.`}`;
    }
    case 'take': return `${Who(event.seat)} picked up ${event.with ? `the pile and ${one(rankOf(event.with))}` : count(event.count, 'card')}.`;
    case 'stock-gone': return 'That was the last card to draw.';
    case 'out': return `${Who(event.seat)} ${me(event.seat) ? 'are' : 'is'} out ${PLACES[event.place - 1]}, and safe!`;
    case 'over': return me(event.loser) ? "You're the last one holding cards, so you lose." : `${names(event.loser)} is the last one holding cards, and loses.`;
  }
}

const moments = (events: shithead.Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);

export const shitheadWords: Words = { fact, moments };
