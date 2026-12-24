/**
 * What beats what in Twenty-Five, Forty-Five and One Hundred and Ten.
 * Source: https://www.pagat.com/spoil5/25.html (read in full, December 2026).
 *
 * Trumps:  5, J, ace of hearts, A, K, Q, then red 10…2 or black 2…10.
 * Others:  K, Q, J, then red 10…2 (ace of diamonds lowest) or black A, 2…10.
 * The ace of hearts is always a trump, and never counts as a heart.
 */
import { isRed, rankOf, suitOf } from '../cards.ts';
import type { Card, Suit } from '../cards.ts';

export const isTrump = (card: Card, trumps: Suit): boolean => card === 'AH' || suitOf(card) === trumps;

/** Bigger is better. Only compare trumps with trumps. */
export function trumpStrength(card: Card, trumps: Suit): number {
  if (card === 'AH') return 98;
  switch (rankOf(card)) {
    case '5': return 100;
    case 'J': return 99;
    case 'A': return 97;
    case 'K': return 96;
    case 'Q': return 95;
    default: {
      const n = Number(rankOf(card));
      return isRed(trumps) ? n : 11 - n;
    }
  }
}

/** Bigger is better. Only compare cards of the same plain suit. */
export function plainStrength(card: Card): number {
  const suit = suitOf(card);
  switch (rankOf(card)) {
    case 'K': return 50;
    case 'Q': return 49;
    case 'J': return 48;
    case 'A': return isRed(suit) ? 1 : 20;
    default: {
      const n = Number(rankOf(card));
      return isRed(suit) ? n : 11 - n;
    }
  }
}

/** The five, the jack and the ace of hearts may be held back, unless a better trump was led. */
export const mayHoldBack = (card: Card, led: Card, trumps: Suit): boolean =>
  trumpStrength(card, trumps) >= 98 && trumpStrength(card, trumps) > trumpStrength(led, trumps);

/** The cards in `hand` that may be played to a trick started by `led` (or to a new trick, when nothing is led). */
export function playable(hand: readonly Card[], led: Card | null, trumps: Suit): Card[] {
  if (led === null) return [...hand];
  if (isTrump(led, trumps)) {
    const held = hand.filter((c) => isTrump(c, trumps));
    const forced = held.some((c) => !mayHoldBack(c, led, trumps));
    return forced ? held : [...hand];
  }
  const suit = suitOf(led);
  const follows = (c: Card) => !isTrump(c, trumps) && suitOf(c) === suit;
  return hand.some(follows) ? hand.filter((c) => follows(c) || isTrump(c, trumps)) : [...hand];
}

/** Does `card` beat `best`, the winning card so far? */
export function beats(card: Card, best: Card, trumps: Suit): boolean {
  const a = isTrump(card, trumps);
  const b = isTrump(best, trumps);
  if (a && b) return trumpStrength(card, trumps) > trumpStrength(best, trumps);
  if (a !== b) return a;
  return suitOf(card) === suitOf(best) && plainStrength(card) > plainStrength(best);
}

/** Best first: trumps, then each other suit together. For laying out a hand and for "what beats what". */
export function inOrder(cards: readonly Card[], trumps: Suit | null): Card[] {
  const suits: Suit[] = ['S', 'H', 'C', 'D'];
  const key = (c: Card): number => {
    if (trumps && isTrump(c, trumps)) return 1000 + trumpStrength(c, trumps);
    if (!trumps && c === 'AH') return 1000;
    return (4 - suits.indexOf(suitOf(c))) * 100 + plainStrength(c);
  };
  return [...cards].sort((x, y) => key(y) - key(x));
}
