import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export type Move =
  /** Take the card turned up, or the top of the pack. */
  | { t: 'draw'; from: 'pack' | 'pile' }
  /** Leave the first card turned up. Only at the start of a deal. */
  | { t: 'pass' }
  | { t: 'discard'; card: Card }
  /** Throw this card away face down and lay your hand out. */
  | { t: 'knock'; card: Card };
/** A knock says how many points it leaves: none is gin. */
export type MoveOffer = Exclude<Move, { t: 'knock' }> | { t: 'knock'; card: Card; points: number };

export interface Config { players: 2; target: number; gin: number; undercut: number }

/**
 * `offer`: the first card turned up is on offer. `knocked`: one hand is laid out. `laid`: both are.
 * `washout`: the pack is down to two. `dealt`: counted. `bonus`: the game's bonuses are added.
 */
export type Phase = 'offer' | 'draw' | 'discard' | 'knocked' | 'laid' | 'washout' | 'dealt' | 'bonus' | 'over';

export interface ShownMeld { cards: Card[]; /** Cards the other player laid off here. */ added: Card[] }
export interface ShownHand { seat: Seat; melds: ShownMeld[]; dead: Card[]; points: number }

export interface DealSummary {
  dealNo: number;
  knocker: Seat;
  gin: boolean;
  undercut: boolean;
  winner: Seat;
  /** Points left in each hand, by seat. */
  left: number[];
  bonus: number;
  points: number;
  scores: number[];
}
export interface FinalSummary {
  /** Points from the deals, before the bonuses. */
  points: number[];
  handsWon: number[];
  /** Twenty for each deal won. */
  handBonus: number[];
  /** For whoever got to the target. */
  gameBonus: number[];
  totals: number[];
}

export type Event =
  | { t: 'deal'; dealNo: number; dealer: Seat; upcard: Card }
  | { t: 'pass'; seat: Seat }
  | { t: 'draw'; seat: Seat; from: 'pack' }
  | { t: 'draw'; seat: Seat; from: 'pile'; card: Card }
  | { t: 'discard'; seat: Seat; card: Card }
  | { t: 'knock'; seat: Seat; points: number }
  | { t: 'laid'; seat: Seat; knocker: Seat; cards: Card[]; points: number }
  | { t: 'washout' }
  | { t: 'dealt-out'; summary: DealSummary }
  | { t: 'bonus'; summary: FinalSummary }
  | { t: 'over'; seat: Seat; scores: number[] };

export interface State {
  config: Config;
  phase: Phase;
  dealNo: number;
  dealer: Seat;
  turn: Seat;
  hands: Card[][];
  /** The pack, top card first. Never leaves the engine. */
  stock: Card[];
  /** Face up, newest last. */
  discards: Card[];
  /** How many have left the first card. After two, the next draw must be from the pack. */
  passes: number;
  drawn: { card: Card; from: 'pack' | 'pile' } | null;
  /** Cards each player took from the pile and still holds. Everyone saw them go. */
  picked: Card[][];
  /** The card thrown face down when knocking. */
  away: Card | null;
  shown: ShownHand[];
  knocker: Seat | null;
  last: { seat: Seat; what: 'pack' | 'pile' | 'discard' | 'pass' } | null;
  scores: number[];
  handsWon: number[];
  lastDeal: DealSummary | null;
  final: FinalSummary | null;
  winner: Seat | null;
}

export interface View {
  phase: Phase;
  dealNo: number;
  dealer: Seat;
  turn: Seat | null;
  target: number;
  sides: Seat[][];
  scores: number[];
  seats: { seat: Seat; side: number; cards: number; picked: Card[] }[];
  /** How many cards are left in the pack. */
  pack: number;
  discards: Card[];
  shown: ShownHand[];
  knocker: Seat | null;
  last: State['last'];
  handsWon: number[];
  lastDeal: DealSummary | null;
  final: FinalSummary | null;
  winner: number | null;
  you: null | {
    seat: Seat;
    hand: Card[];
    /** The hand's best sets and runs. */
    melds: Card[][];
    /** Points outside them, once the worst card is thrown if you hold eleven. */
    deadwood: number;
    drawn: Card | null;
    moves: MoveOffer[];
  };
  config: Config;
}
