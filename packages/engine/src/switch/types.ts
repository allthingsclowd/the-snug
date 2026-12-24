import type { Card, Rank, Suit } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config {
  players: number;
  /** What a jack does: turns the play round, or the black ones make the next player pick up five. */
  jacks: 'turn' | 'black';
  /** Whether several cards of one rank may go down together. */
  several: boolean;
  /** Whether your very last card may be an ace, two, eight or jack. */
  trickFinish: boolean;
  /** Points that win the game, or null for a single deal. */
  target: number | null;
}

/** Things that happen one at a time once a card is down, each worth seeing. */
export type Pending =
  | { t: 'last-card'; seat: Seat }
  | { t: 'turn-round' }
  | { t: 'miss'; seat: Seat }
  | { t: 'reshuffle' }
  | { t: 'score' }
  | { t: 'end' };

export interface State {
  config: Config;
  /** 'suit': naming a suit after an ace. 'drawn': deciding about the card just drawn. 'settle': the dealer is busy. */
  phase: 'play' | 'suit' | 'drawn' | 'settle' | 'dealt' | 'over';
  dealNo: number;
  dealer: Seat;
  turn: Seat;
  /** 1 is clockwise, to the left. */
  direction: 1 | -1;
  hands: Card[][];
  stock: Card[];
  /** The last card is on top. */
  discard: Card[];
  /** The suit to follow: the top card's, or whatever was named with an ace. */
  suit: Suit;
  /** Cards the next player has to pick up, and which rank asked for them. */
  owed: { count: number; by: '2' | 'J' } | null;
  drew: Card | null;
  pending: Pending[];
  scores: number[];
  /** Who won the deal just finished. */
  dealWinner: Seat | null;
  winner: Seat | null;
}

export type Move =
  /** The first card has to fit. The rest are the same rank, and the last one ends up on top. */
  | { t: 'play'; cards: Card[] }
  | { t: 'suit'; suit: Suit }
  /** Pick up one card, or everything you owe. */
  | { t: 'draw' }
  /** Keep the card you drew. */
  | { t: 'keep' }
  /** Nothing to play and nothing left to pick up. */
  | { t: 'pass' };

export type MoveOffer =
  /** `card` can go down first, followed by any of `more` in any order, up to `most` cards in all. */
  | { t: 'play'; card: Card; more: Card[]; most: number }
  | { t: 'suit'; suit: Suit }
  | { t: 'draw'; count: number }
  | { t: 'keep' }
  | { t: 'pass' };

export type Event =
  | { t: 'deal'; dealNo: number; dealer: Seat; card: Card }
  | { t: 'play'; seat: Seat; cards: Card[]; owed: number; cancelled: boolean }
  | { t: 'suit'; seat: Seat; suit: Suit }
  | { t: 'draw'; seat: Seat; count: number; owed: boolean }
  | { t: 'keep'; seat: Seat }
  | { t: 'pass'; seat: Seat }
  | { t: 'last-card'; seat: Seat }
  | { t: 'turn-round'; next: Seat }
  | { t: 'miss'; seat: Seat; next: Seat }
  | { t: 'reshuffle' }
  | { t: 'went-out'; seat: Seat }
  | { t: 'dealt-out'; seat: Seat; points: number; scores: number[] }
  | { t: 'over'; seat: Seat };

export interface View {
  phase: State['phase'];
  config: Config;
  dealNo: number;
  dealer: Seat;
  turn: Seat | null;
  /** Whose go comes after this one, as things stand. */
  next: Seat;
  direction: 1 | -1;
  sides: Seat[][];
  scores: number[];
  seats: { seat: Seat; side: number; cards: number }[];
  stock: number;
  /** The top card, and how many are in the pile with it. */
  top: Card;
  /** The few cards under it, for show. */
  under: Card[];
  discard: number;
  suit: Suit;
  rank: Rank;
  owed: State['owed'];
  dealWinner: Seat | null;
  winner: number | null;
  you: null | { seat: Seat; hand: Card[]; drew: Card | null; moves: MoveOffer[] };
}
