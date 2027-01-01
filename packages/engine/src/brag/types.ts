import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config { players: number; lives: number }

/** choose: a player swaps, knocks, or after a knock may stay as they are. show: the hands are about to be turned over. dealt: they have been, and stay on show. */
export type Phase = 'choose' | 'show' | 'dealt' | 'over';

/** What everyone saw. Cards go to and from the middle face up, so a single swap can name both. */
export type Event =
  | { t: 'deal'; dealer: Seat; first: Seat; round: number }
  | { t: 'swap'; seat: Seat; give: Card; take: Card }
  | { t: 'all'; seat: Seat }
  /** `left` are the others still in, who each get one more go. */
  | { t: 'knock'; seat: Seat; left: Seat[] }
  | { t: 'keep'; seat: Seat }
  | {
    t: 'show'; hands: { seat: Seat; cards: Card[] }[];
    /** Who lost a life, or would have: nobody does if everyone left would be `saved` from going out together. */
    lost: Seat[]; out: Seat[]; saved: boolean;
  }
  | { t: 'over'; seat: Seat; lives: number };

/** How a player's last go went, as everyone saw it. */
export type Did = 'swapped' | 'all' | 'knocked' | 'kept';

export interface State {
  config: Config;
  phase: Phase;
  round: number;
  dealer: Seat;
  turn: Seat;
  /** Three cards each, or none for a player who is out. */
  hands: Card[][];
  /** Three cards, face up. */
  middle: Card[];
  /** The rest of the pack, which nobody uses or sees. */
  stock: Card[];
  lives: number[];
  /** Null until they have had a go in this deal: nobody may knock on their first. */
  did: (Did | null)[];
  /** Who knocked. Everyone else gets one more go. */
  knocked: Seat | null;
  /** Who lost a life in the deal just finished. */
  lost: Seat[];
  last: Event;
  goes: number;
  goesThisDeal: number;
  winner: Seat | null;
}

export type Move =
  | { t: 'swap'; give: Card; take: Card }
  | { t: 'all' }
  | { t: 'knock' }
  /** Only after somebody else has knocked. */
  | { t: 'keep' };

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
  seats: { seat: Seat; side: number; cards: number; lives: number; /** Out, and any deal that put them out is over. */ out: boolean; /** Only once everyone may see it. */ hand: Card[] | null; did: Did | null }[];
  middle: Card[];
  knocked: Seat | null;
  winner: number | null;
  lost: Seat[];
  last: Event;
  goes: number;
  goesThisDeal: number;
  you: null | { seat: Seat; hand: Card[]; moves: Move[] };
}
