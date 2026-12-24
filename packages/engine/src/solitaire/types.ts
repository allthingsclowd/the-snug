import type { Card, Suit } from '../cards.ts';
import type { Seat } from '../game.ts';

/** Where a card may go: a column, 0 to 6 from the left, or 'home', its suit's pile at the top. */
export type Place = number | 'home';

export interface Column {
  /** Face down, deepest first. */
  down: Card[];
  /** Face up, deepest first. */
  up: Card[];
}

export interface State {
  draw: 1 | 3;
  /** Marks this deal, so a phone counts it once. Says nothing about the cards. */
  dealId: number;
  /** The pack as it was dealt. With `log` it is enough to rebuild any earlier position, which is how undo works. */
  pack: Card[];
  /** Every move so far, in a few letters each: '.' for turning cards, '5H>3' or 'AS>home' for a card. */
  log: string[];
  columns: Column[];
  /** How many cards of each suit are home, in the order of SUITS. */
  home: number[];
  /** Face down; the next card to turn is last. */
  stock: Card[];
  /** Turned over; the one in play is last. */
  waste: Card[];
  /** Every card in the stock has been turned at least once, so the player knows what it holds. */
  known: boolean;
  phase: 'play' | 'finishing' | 'over';
  won: boolean;
}

export type CardMove = { t: 'move'; card: Card; to: Place };
export type Move = CardMove | { t: 'turn' } | { t: 'undo' } | { t: 'finish' } | { t: 'give-up' };

export type Event =
  | { t: 'deal'; draw: 1 | 3 }
  /** Cards turned from the stock, the one in play last. */
  | { t: 'turn'; seat: Seat; cards: Card[] }
  /** The turned cards went back face down, to go through again. */
  | { t: 'again'; seat: Seat }
  /** `more` is how many cards came along on top; `onto` is what it landed on; `shown` is a card this turned face up. */
  | { t: 'move'; seat: Seat; card: Card; more: number; to: Place; onto: Card | null; shown: Card | null }
  | { t: 'undo'; seat: Seat }
  | { t: 'finish'; seat: Seat }
  | { t: 'won'; seat: Seat; moves: number }
  | { t: 'gave-up'; seat: Seat };

export interface View {
  turn: Seat | null;
  phase: State['phase'];
  sides: Seat[][];
  /** Cards home. */
  scores: number[];
  seats: { seat: Seat; side: number; cards: number }[];
  winner: number | null;
  draw: 1 | 3;
  dealId: number;
  columns: { down: number; up: Card[] }[];
  /** How many of each suit are home, in the order of SUITS. */
  home: Record<Suit, number>;
  /** How many are left to turn, never which. */
  stock: number;
  /** The last few turned over, the one in play last. */
  waste: Card[];
  wasteCount: number;
  moveCount: number;
  you: null | {
    seat: Seat;
    moves: Move[];
    /** A useful next move, worked out only from cards the player has seen. Null when there is none. */
    hint: CardMove | { t: 'turn' } | null;
    /** Nothing useful left: 'sure' when every line was tried, 'likely' when there were too many to try them all. */
    stuck: null | 'sure' | 'likely';
  };
}
