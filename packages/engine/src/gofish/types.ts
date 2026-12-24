import type { Card, Rank } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config {
  players: number;
  /** 'all': play until every book is made. 'first': stop once anyone runs out of cards or the pool is empty. */
  ending: 'all' | 'first';
  /** Who asks after a "go fish": the next player round, or the player who was asked. */
  next: 'left' | 'asked';
}

/**
 * ask: a player must ask. answer: the player asked is about to hand over or say "go fish". fish: a card is about to be
 * drawn. settle: a book, a fresh hand or the end of the game is about to be shown.
 */
export type Phase = 'ask' | 'answer' | 'fish' | 'settle' | 'over';

export interface Ask { seat: Seat; to: Seat; rank: Rank }
export interface Book { seat: Seat; rank: Rank }

/** What everyone saw. A drawn card is named only when it had to be shown. */
export type Event =
  | { t: 'deal'; dealer: Seat; first: Seat; each: number }
  | ({ t: 'ask' } & Ask)
  | ({ t: 'gave'; cards: Card[] } & Ask)
  | ({ t: 'go-fish'; poolEmpty: boolean } & Ask)
  | { t: 'drew'; seat: Seat; rank: Rank; card: Card | null }
  | ({ t: 'book' } & Book)
  | { t: 'refill'; seat: Seat; count: number }
  | { t: 'over'; winners: Seat[]; books: number };

export interface State {
  config: Config;
  phase: Phase;
  /** Whose go it is. While phase is 'settle', who asks next once everything is settled. */
  turn: Seat;
  hands: Card[][];
  pool: Card[];
  books: Book[];
  ask: Ask | null;
  /** The card just drawn, for the eyes of the player who drew it. */
  drew: { seat: Seat; card: Card } | null;
  last: Event;
  /** How many asks so far. */
  goes: number;
  /** From what everyone has heard: the fewest cards of each rank a seat must hold. */
  known: Partial<Record<Rank, number>>[];
  /** Ranks a seat was heard not to have, and hasn't drawn a card since. */
  lacks: Rank[][];
  winners: Seat[];
}

export type Move = { t: 'ask'; to: Seat; rank: Rank };

export interface View {
  phase: Phase;
  turn: Seat | null;
  sides: Seat[][];
  /** Books made. */
  scores: number[];
  seats: { seat: Seat; side: number; cards: number }[];
  winner: number | null;
  winners: Seat[];
  /** How many cards are left to fish for. */
  pool: number;
  books: Book[];
  last: Event;
  goes: number;
  known: State['known'];
  lacks: Rank[][];
  you: null | { seat: Seat; hand: Card[]; moves: Move[]; /** The card you just drew. */ drew: Card | null };
}
