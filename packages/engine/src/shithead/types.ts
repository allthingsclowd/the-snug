import type { Card, Rank } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config {
  players: number;
  /** After a seven, play a seven or lower. */
  sevensLow: boolean;
  /** An eight goes on anything, and the next player has to beat the card under it. */
  eightsClear: boolean;
}

/** What the dealer does next, once everyone has seen the last card go down. */
export type Pending =
  | { t: 'burn'; seat: Seat; why: 'ten' | 'four' }
  /** A card turned over blind that didn't fit: it goes into that player's hand with the pile. */
  | { t: 'pick-up'; seat: Seat }
  | { t: 'end' };

export interface State {
  config: Config;
  phase: 'swap' | 'play' | 'settle' | 'over';
  dealer: Seat;
  turn: Seat;
  hands: Card[][];
  /** Face up on the table. */
  up: Card[][];
  /** Face down on the table. Nobody may know these, their owner included. */
  down: Card[][];
  stock: Card[];
  /** The last card is on top. */
  pile: Card[];
  burnt: Card[];
  pending: Pending | null;
  /** Who has got rid of everything, in order. */
  out: Seat[];
  /** Who went out in the step just taken. */
  justOut: Seat | null;
  loser: Seat | null;
}

export type Move =
  | { t: 'swap'; give: Card; take: Card }
  | { t: 'ready' }
  /** Suits never matter, so a play is a rank and how many of them. */
  | { t: 'play'; rank: Rank; count: number }
  /** Turn over one of your face-down cards, counted from 0. */
  | { t: 'blind'; at: number }
  /** Pick up the pile. Playing from your face-up cards, one of them goes with it. */
  | { t: 'take'; with?: Rank };
export type MoveOffer = Move;

export type Event =
  | { t: 'deal'; dealer: Seat }
  | { t: 'swap'; seat: Seat; give: Card; take: Card }
  | { t: 'ready'; seat: Seat }
  | { t: 'starts'; seat: Seat; rank: Rank; where: 'table' | 'hand' }
  | { t: 'play'; seat: Seat; cards: Card[] }
  | { t: 'turned'; seat: Seat; card: Card; fits: boolean }
  | { t: 'burn'; seat: Seat; why: 'ten' | 'four'; again: boolean; next: Seat }
  | { t: 'take'; seat: Seat; count: number; with: Card | null }
  | { t: 'stock-gone' }
  | { t: 'out'; seat: Seat; place: number }
  | { t: 'over'; loser: Seat };

export interface View {
  phase: State['phase'];
  config: Config;
  turn: Seat | null;
  dealer: Seat;
  sides: Seat[][];
  scores: number[];
  seats: { seat: Seat; side: number; cards: number; hand: number; up: Card[]; down: number; place: number | null }[];
  stock: number;
  pile: Card[];
  burnt: number;
  /** The pile is about to be cleared, or picked up by someone who turned over a card that didn't fit. */
  settling: 'burn' | 'pick-up' | null;
  justOut: Seat | null;
  loser: Seat | null;
  winner: null;
  you: null | { seat: Seat; hand: Card[]; moves: MoveOffer[] };
}
