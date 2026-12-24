import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export type Move =
  /** What you put on your first card, before you see the second. */
  | { t: 'stake'; amount: number }
  /** Two cards of one rank become two hands, each with the first stake on it. */
  | { t: 'split' }
  /** A card face down, for a bigger stake. */
  | { t: 'buy'; amount: number }
  /** A card face up, for nothing. */
  | { t: 'twist' }
  | { t: 'stick' };

/** What `moves()` lists. A stake or a purchase is a template: any whole number from `min` to `max`. */
export type MoveOffer =
  | { t: 'stake'; min: number; max: number }
  | { t: 'buy'; min: number; max: number }
  | { t: 'split' | 'twist' | 'stick' };

export type Finish = 'stick' | 'bust' | 'pontoon' | 'trick';

export interface Hand {
  cards: Card[];
  /** Which of those cards are face up. */
  up: boolean[];
  /** Everything staked on this hand. */
  stake: number;
  first: number;
  /** The last card bought cost this much, and the next may not cost more. Null until one is bought. */
  bought: number | null;
  twisted: boolean;
  split: boolean;
  done: Finish | null;
  /** Chips won or lost, once settled. */
  result: number | null;
}

export type Event =
  | { t: 'deal'; round: number; rounds: number; bank: Seat; newBank: boolean; extra: boolean }
  | { t: 'stake'; seat: Seat; amount: number }
  | { t: 'second' }
  | { t: 'split'; seat: Seat }
  | { t: 'buy'; seat: Seat; amount: number; stake: number }
  | { t: 'twist'; seat: Seat; card: Card }
  | { t: 'stick'; seat: Seat }
  | { t: 'bust'; seat: Seat; total: number; stake: number; bank: boolean }
  | { t: 'five'; seat: Seat }
  | { t: 'pontoon'; seat: Seat; bank: boolean }
  | { t: 'reveal'; seat: Seat; total: number }
  | { t: 'bank-sticks'; seat: Seat; total: number }
  | { t: 'settled'; summary: Summary }
  | { t: 'over'; side: number; seats: Seat[] };

export interface Summary {
  round: number;
  bank: Seat;
  /** What each seat won or lost over the round. They add up to nothing. */
  change: number[];
  scores: number[];
  nextBank: Seat;
}

export interface Config {
  players: number;
  rounds: number;
  /** The lowest total you may stick on. */
  stickOn: number;
  /** The bank goes to whoever has a pontoon, or simply to the left after every round. */
  bankMoves: 'pontoon' | 'left';
}

export type Phase = 'stake' | 'play' | 'bank' | 'dealt' | 'over';

export interface State {
  config: Config;
  phase: Phase;
  /** What the dealer does next. Null when a player is to act. */
  due: 'second' | 'declare' | 'reveal' | 'settle' | 'deal' | 'over' | null;
  round: number;
  bank: Seat;
  nextBank: Seat;
  turn: Seat;
  /** Which of that player's hands is being played. */
  at: number;
  hands: Hand[][];
  stock: Card[];
  scores: number[];
  /** Chips at the start of the round. */
  before: number[];
  last: Summary | null;
  winner: number | null;
}

/** A hand as one seat sees it: a card it may not see is null. */
export type HandView = Omit<Hand, 'cards'> & { cards: (Card | null)[] };

export interface View {
  phase: Phase;
  round: number;
  rounds: number;
  bank: Seat;
  turn: Seat | null;
  at: number;
  sides: Seat[][];
  scores: number[];
  seats: { seat: Seat; side: number; cards: number }[];
  hands: HandView[][];
  /** True once every hand has been turned up and paid. */
  settled: boolean;
  last: Summary | null;
  winner: number | null;
  you: null | { seat: Seat; moves: MoveOffer[] };
  config: Config;
}
