/** Small helpers for writing plain sentences about seats and cards. */
import { cardName, suitName } from '@snug/engine';
import type { Card, Seat, Suit } from '@snug/engine';

export type Names = (seat: Seat) => string;

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "three cards". Words up to ten, because they read more easily than figures in a sentence. */
export const count = (n: number, thing: string, things = `${thing}s`): string => `${NUMBERS[n] ?? String(n)} ${n === 1 ? thing : things}`;

/** "the jack of hearts" */
export const the = (card: Card): string => `the ${cardName(card)}`;

/** "Hearts" or "hearts". */
export const suitWord = (suit: Suit, capital = false): string => {
  const s = suitName(suit);
  return capital ? s[0]!.toUpperCase() + s.slice(1) : s;
};
/** "a heart", "a spade". */
export const oneOf = (suit: Suit): string => `a ${suitName(suit).replace(/s$/, '')}`;

/** "Mary", "Mary and Pat", "Mary, Pat and Dave". */
export const list = (words: string[]): string =>
  words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export const capitalise = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
