import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';
import type { Aces, MeldKind } from './melds.ts';

export type Move =
  | { t: 'draw'; from: 'pack' | 'pile' }
  /** Put a new set or run on the table. */
  | { t: 'meld'; cards: Card[] }
  /** Add a card to a set or run already on the table, whoever put it there. */
  | { t: 'layoff'; card: Card; meld: number }
  | { t: 'discard'; card: Card };

export interface Config {
  players: number;
  target: number;
  aces: Aces;
  /** Only one new set or run a turn. */
  oneMeld: boolean;
  /** You may add to other melds only once you have put one down yourself. */
  ownFirst: boolean;
}

/**
 * `turnover`: the pack has run out and the pile is about to be turned over. `blocked`: it ran out for the last time.
 * `out`: someone has no cards left. `shown`: everyone's cards are on the table. `dealt`: counted.
 */
export type Phase = 'draw' | 'play' | 'turnover' | 'blocked' | 'out' | 'shown' | 'dealt' | 'over';

export interface TableMeld { id: number; kind: MeldKind; cards: Card[]; by: Seat }

export interface DealSummary {
  dealNo: number;
  /** Who went out, or null if the cards ran out first. */
  out: Seat | null;
  /** Points left in each hand. */
  left: number[];
  points: number[];
  scores: number[];
}

export type Event =
  | { t: 'deal'; dealNo: number; dealer: Seat; upcard: Card; cards: number }
  | { t: 'draw'; seat: Seat; from: 'pack' }
  | { t: 'draw'; seat: Seat; from: 'pile'; card: Card }
  | { t: 'meld'; seat: Seat; kind: MeldKind; cards: Card[] }
  | { t: 'layoff'; seat: Seat; card: Card; kind: MeldKind; by: Seat; to: Card[] }
  | { t: 'discard'; seat: Seat; card: Card }
  | { t: 'turnover' }
  | { t: 'out'; seat: Seat }
  | { t: 'shown'; out: Seat | null }
  | { t: 'dealt-out'; summary: DealSummary }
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
  discards: Card[];
  melds: TableMeld[];
  drawn: { card: Card; from: 'pack' | 'pile' } | null;
  picked: Card[][];
  /** Has the player whose turn it is put down a new meld this turn? */
  melded: boolean;
  /** Who has put down a meld of their own this deal. */
  opened: boolean[];
  turnovers: number;
  turns: number;
  out: Seat | null;
  last: { seat: Seat; what: 'pack' | 'pile' | 'discard' | 'table'; cards: Card[] } | null;
  scores: number[];
  lastDeal: DealSummary | null;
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
  seats: { seat: Seat; side: number; cards: number; picked: Card[]; opened: boolean }[];
  pack: number;
  discards: Card[];
  melds: TableMeld[];
  /** The last thing done. `cards` are only ever ones laid face up on the table. */
  last: State['last'];
  /** Everyone's leftover cards, once the deal is finished. */
  shown: { seat: Seat; cards: Card[]; points: number }[] | null;
  out: Seat | null;
  lastDeal: DealSummary | null;
  winner: number | null;
  you: null | { seat: Seat; hand: Card[]; melds: Card[][]; drawn: Card | null; moves: Move[] };
  config: Config;
}
