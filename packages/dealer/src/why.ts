/**
 * "Why?" in plain words: why a card can't be played, and why a trick went where it did.
 * The rules themselves live in the engine (https://www.pagat.com/spoil5/25.html); this only explains them, and only
 * from what the asking player can see. The engine's list of moves always has the last word.
 */
import { isRed, rankOf, spoilFive, suitOf } from '@snug/engine';
import type { Card, Seat, Suit } from '@snug/engine';
import { capitalise, oneOf, suitWord, the } from './words.ts';
import type { Names } from './words.ts';

const { isTrump, trumpStrength, plainStrength } = spoilFive;
type View = spoilFive.View;
type Trick = spoilFive.Trick;

/** The five, the jack and the ace of hearts may be held back when a lower trump is led. */
const mayHoldBack = (card: Card, led: Card, trumps: Suit): boolean =>
  trumpStrength(card, trumps) >= 98 && trumpStrength(card, trumps) > trumpStrength(led, trumps);
const isTopThree = (card: Card, trumps: Suit): boolean => isTrump(card, trumps) && trumpStrength(card, trumps) >= 98;

const WAITING: Record<string, string> = {
  bid: "The bidding isn't finished yet, so nobody plays a card.",
  kitty: 'The extra cards have to be thrown away before anyone plays.',
  trumps: "Trumps haven't been named yet.",
  dealt: 'That deal is finished. The next one is on its way.',
  over: 'The game is over.',
};

/** Plain-words "Why?": why this card can't be played now, from the viewer's own view. null if it can. */
export function whyNot(view: View, card: Card): string | null {
  const you = view.you;
  if (!you) return "You're watching this game, so you have no cards to play.";
  if (!you.hand.includes(card)) return "That card isn't in your hand.";
  if (you.moves.some((m) => m.t === 'play' && m.card === card)) return null;
  if (view.phase !== 'play') return WAITING[view.phase] ?? "Cards can't be played just now.";
  if (view.turn !== you.seat) return "It isn't your turn yet.";
  if (you.moves.some((m) => m.t === 'keep')) {
    if (view.turnUp && rankOf(view.turnUp) === 'A') return 'You dealt and turned up the ace of trumps, so first say whether you will take it or leave it there.';
    return 'You hold the ace of trumps, so first say whether you will rob the turned-up card or leave it there.';
  }

  const trumps = view.trumps;
  const led = view.trickWinner === null && view.trick.length > 0 ? view.trick[0]!.card : null;
  if (!trumps || !led) return "That card can't be played just now.";

  if (isTrump(led, trumps)) {
    // The card asked about must be a plain card, or a top trump that can't be held back here.
    const forced = you.hand.filter((c) => isTrump(c, trumps) && !mayHoldBack(c, led, trumps));
    const rule = `A trump was led (${the(led)}), so you must play a trump if you have one.`;
    const topThree = you.hand.filter((c) => isTopThree(c, trumps) && !mayHoldBack(c, led, trumps));
    const hint = topThree.length
      ? ` You can only hold back ${the(topThree[0]!)} when a lower trump is led, and ${the(led)} is better.`
      : forced.length && you.hand.some((c) => isTrump(c, trumps) && mayHoldBack(c, led, trumps))
        ? ' You may hold back the five, the jack or the ace of hearts, but not your other trumps.'
        : '';
    return rule + hint;
  }

  const suit = suitOf(led);
  const follows = (c: Card) => !isTrump(c, trumps) && suitOf(c) === suit;
  if (you.hand.some(follows)) {
    const ah = suit === 'H' && trumps !== 'H' ? ' (The ace of hearts is a trump, not a heart.)' : '';
    return `${suitWord(suit, true)} were led and you have ${oneOf(suit)}, so you must play ${oneOf(suit)} or a trump.${ah}`;
  }
  return "That card can't be played just now.";
}

const PLACES = ['best', 'second-best', 'third-best', 'fourth-best', 'fifth-best', 'sixth-best'];

/** Where a trump stands: "it's the second-best trump". */
function trumpPlace(card: Card, trumps: Suit): string | null {
  const s = trumpStrength(card, trumps);
  if (card === 'AH' && trumps !== 'H') return "it's always a trump, and the third-best";
  // With hearts as trumps there is only one ace of trumps, so the king moves up a place.
  const order = trumps === 'H' ? [100, 99, 98, 96, 95] : [100, 99, 98, 97, 96, 95];
  const place = order.indexOf(s);
  return place >= 0 ? `it's the ${PLACES[place]} trump` : null;
}

/** For numbered cards in black suits, lower beats higher, which surprises people. */
const blackNote = (card: Card, others: Card[], suit: Suit): string => {
  if (isRed(suit) || !/^\d+$/.test(rankOf(card))) return '';
  const n = Number(rankOf(card));
  const higherLost = others.some((c) => /^\d+$/.test(rankOf(c)) && Number(rankOf(c)) > n);
  return higherLost ? ` In black suits the lower numbers win: two beats three, right up to ten, the lowest.` : '';
};

/** The same in a few words, for the speech bubble: "In clubs and spades, the lower number wins." */
export function whyTrickShort(trick: Trick, trumps: Suit): string {
  const card = (trick.plays.find((p) => p.seat === trick.winner) ?? trick.plays[0]!).card;
  const others = trick.plays.map((p) => p.card).filter((c) => c !== card);
  const lower = 'In clubs and spades, the lower number wins.';
  if (isTrump(card, trumps)) {
    const beaten = others.filter((c) => isTrump(c, trumps));
    const place = trumpPlace(card, trumps);
    if (place) return `${capitalise(place)}.`;
    if (!beaten.length) return 'Any trump beats the other suits.';
    return blackNote(card, beaten, trumps) ? lower : 'It was the best trump played.';
  }
  const suit = suitOf(card);
  const beaten = others.filter((c) => !isTrump(c, trumps) && suitOf(c) === suit);
  if (!beaten.length) return `Nobody else played ${oneOf(suit)} or a trump.`;
  if (blackNote(card, beaten, suit)) return lower;
  if (suit === 'D' && beaten.some((c) => rankOf(c) === 'A')) return 'The ace of diamonds is the lowest diamond.';
  return `The best ${oneOf(suit).replace(/^an? /, '')}, and no trumps played.`;
}

/** Why a finished trick went to who it did ("The jack of hearts won: it's the second-best trump."). */
export function whyTrick(trick: Trick, trumps: Suit, names: Names): string {
  const won = trick.plays.find((p) => p.seat === trick.winner) ?? trick.plays[0]!;
  const card = won.card;
  const head = `${capitalise(the(card))} won`;
  const goes = ` The trick goes to ${names(won.seat as Seat)}.`;
  const cards = trick.plays.map((p) => p.card);

  if (isTrump(card, trumps)) {
    const trumpsPlayed = cards.filter((c) => isTrump(c, trumps));
    const place = trumpPlace(card, trumps);
    if (place) return `${head}: ${place}.${goes}`;
    if (trumpsPlayed.length === 1) return `${head}: it was the only trump, and any trump beats every other suit.${goes}`;
    const others = trumpsPlayed.filter((c) => c !== card && !isTopThree(c, trumps) && trumpStrength(c, trumps) < 95);
    return `${head}: it was the best trump played.${blackNote(card, others, trumps)}${goes}`;
  }

  const suit = suitOf(card);
  const same = cards.filter((c) => c !== card && !isTrump(c, trumps) && suitOf(c) === suit);
  let reason = `nobody played a trump, and it was the best of the ${suitWord(suit)}, the suit that was led.`;
  if (same.length === 0) reason = `nobody played a trump or followed with ${oneOf(suit)}, the suit that was led.`;
  const aceNote = suit === 'D' && same.some((c) => rankOf(c) === 'A') ? ' The ace of diamonds is the lowest diamond when diamonds are not trumps.' : '';
  const black = blackNote(card, same.filter((c) => plainStrength(c) < plainStrength(card)), suit);
  return `${head}: ${reason}${aceNote}${black}${goes}`;
}
