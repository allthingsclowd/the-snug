import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export type Move =
  | { t: 'fold' }
  | { t: 'check' }
  | { t: 'call' }
  /** Bet, or raise, so that your chips in front of you this round come to `to`. */
  | { t: 'raise'; to: number };

/** What `moves()` lists. A raise is a template: any whole number from `min` to `max`, which is all you have. */
export type MoveOffer =
  | { t: 'fold' }
  | { t: 'check' }
  | { t: 'call'; amount: number; allIn: boolean }
  | { t: 'raise'; min: number; max: number; bet: boolean };

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

export interface Blind { seat: Seat; amount: number }
export interface Shown { seat: Seat; score: number; name: string; best: Card[] }

export type Event =
  | { t: 'deal'; dealNo: number; button: Seat; small: Blind; big: Blind; blinds: [number, number]; up: boolean }
  | { t: 'fold'; seat: Seat }
  | { t: 'check'; seat: Seat }
  | { t: 'call'; seat: Seat; amount: number; allIn: boolean }
  | { t: 'raise'; seat: Seat; to: number; bet: boolean; allIn: boolean }
  /** Chips nobody matched, handed back. */
  | { t: 'back'; seat: Seat; amount: number }
  | { t: 'street'; street: Street; cards: Card[] }
  /** Everyone still in is all in, so their cards go face up. */
  | { t: 'open'; hands: { seat: Seat; cards: Card[] }[] }
  | { t: 'show'; seat: Seat; cards: Card[]; name: string }
  | { t: 'pot'; amount: number; side: boolean; winners: { seat: Seat; amount: number }[]; name: string | null }
  | { t: 'out'; seat: Seat }
  | { t: 'over'; side: number; seats: Seat[] };

export interface Pot {
  amount: number;
  /** Who can win it. */
  seats: Seat[];
}

export interface Config {
  players: number;
  chips: number;
  /** The blinds go up after this many deals. */
  every: number;
}

/** `bet` covers everything from the deal to the last pot being paid. */
export type Phase = 'bet' | 'dealt' | 'over';

export interface State {
  config: Config;
  phase: Phase;
  street: Street;
  /** What the dealer does next. Null when a player is to act. */
  due: 'street' | 'open' | 'show' | 'pay' | 'deal' | 'over' | null;
  dealNo: number;
  button: Seat;
  smallSeat: Seat;
  bigSeat: Seat;
  blinds: [number, number];
  turn: Seat;
  chips: number[];
  /** In front of each player this betting round, and over the whole deal. */
  bets: number[];
  put: number[];
  holes: Card[][];
  board: Card[];
  stock: Card[];
  folded: boolean[];
  /** Out of the game before this deal. */
  out: boolean[];
  /** What everyone must match this round. */
  level: number;
  /** The smallest proper raise: as much as the last one. */
  step: number;
  /** The level each player last acted at. Null until they act this round. */
  acted: (number | null)[];
  /** The last to bet or raise this round, who shows first. */
  aggressor: Seat | null;
  /** Everyone still in has turned their cards up because the betting is over. */
  open: boolean;
  /** Still to show, in order. */
  toShow: Seat[];
  shown: Shown[];
  /** Still to be paid. The last is paid first. */
  pots: Pot[] | null;
  /** The pot just paid. */
  paid: { amount: number; side: boolean; winners: { seat: Seat; amount: number }[]; name: string | null } | null;
  winner: number | null;
}

export interface SeatView {
  seat: Seat;
  side: number;
  cards: number;
  folded: boolean;
  /** Out of the game. */
  out: boolean;
  allIn: boolean;
  bet: number;
}

export interface View {
  phase: Phase;
  street: Street;
  dealNo: number;
  button: Seat;
  smallSeat: Seat;
  bigSeat: Seat;
  blinds: [number, number];
  /** Deals left before the blinds go up. */
  blindsIn: number;
  turn: Seat | null;
  sides: Seat[][];
  scores: number[];
  seats: SeatView[];
  /** Everything put in this deal and not yet paid out. */
  pot: number;
  /** The main pot first, then side pots. Only once somebody is all in, or at the end. */
  pots: Pot[];
  level: number;
  board: Card[];
  /** Cards turned up at the end, by seat. Folded hands never are. */
  faceUp: (Card[] | null)[];
  shown: Shown[];
  paid: State['paid'];
  winner: number | null;
  you: null | {
    seat: Seat;
    hand: Card[];
    moves: MoveOffer[];
    /** Chips you need to add to stay in. */
    owe: number;
  };
  config: Config;
}
