import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config {
  players: number;
  lives: number;
  /** What a king cut by the dealer does: 'keep', and they're left with their own card; 'life', and they alone lose a life. */
  dealerKing: 'keep' | 'life';
}

/** choose: a player keeps or swaps. show: the cards are about to be turned over. dealt: they have been, and stay on show. */
export type Phase = 'choose' | 'show' | 'dealt' | 'over';

/** What everyone saw. A card is named only when it was turned up for all to see. */
export type Event =
  | { t: 'deal'; dealer: Seat; first: Seat; round: number }
  | { t: 'keep'; seat: Seat }
  | { t: 'swap'; seat: Seat; to: Seat }
  /** `to` had a king, so there was no swap. */
  | { t: 'king'; seat: Seat; to: Seat; card: Card }
  /** The dealer's go, with the pack. A king has to be shown. */
  | { t: 'cut'; seat: Seat; king: Card | null }
  | {
    t: 'show'; cards: { seat: Seat; card: Card }[];
    /** Who lost a life, or would have: nobody does if everyone left would be `saved` from going out together. */
    lost: Seat[]; out: Seat[]; saved: boolean;
    /** The dealer lost the life for cutting a king, not for the lowest card. */
    king: boolean;
  }
  | { t: 'over'; seat: Seat; lives: number };

/** How a player's go went, as everyone saw it. 'blocked' ran into a king, and 'king' had it. */
export type Did = 'kept' | 'swapped' | 'blocked' | 'king';

export interface State {
  config: Config;
  phase: Phase;
  round: number;
  dealer: Seat;
  turn: Seat;
  /** One card each, or null for a player who is out. */
  hands: (Card | null)[];
  stock: Card[];
  lives: number[];
  /** Kings turned up to stop a swap. */
  shown: boolean[];
  did: (Did | null)[];
  /** Who swapped with this seat, and the card they took away. Their go is over, so they still have it. */
  took: ({ seat: Seat; card: Card } | null)[];
  /** Who lost a life in the deal just finished. */
  lost: Seat[];
  last: Event;
  goes: number;
  winner: Seat | null;
}

export type Move = { t: 'keep' } | { t: 'swap' };

export interface View {
  phase: Phase;
  round: number;
  turn: Seat | null;
  dealer: Seat;
  sides: Seat[][];
  /** Lives left. */
  scores: number[];
  /** Lives everyone began with. */
  most: number;
  seats: { seat: Seat; side: number; cards: number; lives: number; /** Out, and any deal that put them out is over. */ out: boolean; /** Only once everyone may see it. */ card: Card | null; did: Did | null }[];
  winner: number | null;
  lost: Seat[];
  dealerKing: Config['dealerKing'];
  last: Event;
  goes: number;
  you: null | {
    seat: Seat;
    card: Card | null;
    moves: Move[];
    /** Who a swap would be with. Yourself means the pack, when you deal. */
    next: Seat;
    took: State['took'][number];
  };
}
