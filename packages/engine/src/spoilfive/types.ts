import type { Card, Suit } from '../cards.ts';
import type { Seat } from '../game.ts';

export type Bid = 10 | 15 | 20 | 25 | 60;

export type Move =
  | { t: 'play'; card: Card }
  /** Swap `discard` for the card turned up. Open to whoever holds the ace of trumps, before their first card. */
  | { t: 'rob'; discard: Card }
  /** Only under the "you must say" house rule: "I have the ace, and I'm leaving that card there." */
  | { t: 'keep' }
  | { t: 'bid'; amount: Bid }
  /** The dealer matching the top bid. */
  | { t: 'take'; amount: Bid }
  | { t: 'pass' }
  | { t: 'throw'; cards: Card[] }
  | { t: 'trumps'; suit: Suit };

/** What `moves()` lists. Throwing cards away is a template, because there are 252 ways to pick five from ten. */
export type MoveOffer = Exclude<Move, { t: 'throw' }> | { t: 'throw'; from: Card[]; count: number };

export interface Play { seat: Seat; card: Card }
export interface Trick { plays: Play[]; winner: Seat }

export interface DealSummary {
  dealNo: number;
  /** Tricks won by each seat. */
  tricks: number[];
  /** What each side gained or lost. */
  points: number[];
  /** Scores after the deal. */
  scores: number[];
  best: Play | null;
  bonus: number;
  bid: { seat: Seat; amount: Bid; made: boolean } | null;
  jink: number | null;
}

export type Event =
  | { t: 'deal'; dealNo: number; dealer: Seat; turnUp: Card | null }
  | { t: 'rob'; seat: Seat; card: Card }
  | { t: 'kept'; seat: Seat; card: Card }
  | { t: 'bid'; seat: Seat; amount: Bid; took: boolean }
  | { t: 'pass'; seat: Seat }
  | { t: 'all-passed' }
  | { t: 'won-bid'; seat: Seat; amount: Bid }
  | { t: 'threw'; seat: Seat; count: number }
  | { t: 'trumps'; seat: Seat; suit: Suit }
  | { t: 'play'; seat: Seat; card: Card; lead: boolean }
  | { t: 'trick'; seat: Seat; card: Card; no: number }
  | { t: 'dealt-out'; summary: DealSummary }
  | { t: 'over'; side: number; seats: Seat[]; how: 'points' | 'jink' };

export interface Config {
  players: number;
  /** How many sides. Seat s plays for side s % sides, which sits partners opposite each other. */
  sides: number;
  target: number;
  /** Extra points for the best trump played in the deal. */
  bonus: number;
  jinkWins: boolean;
  sayAce: boolean;
  auction: null | {
    bids: Bid[];
    lead: 'dealer' | 'bidder' | 'bidder-right';
    trumpsFirst: boolean;
    onlyBidderWins: boolean;
    capAtBid: boolean;
    dealerMustBid: boolean;
  };
}

/** `dealt` means the deal is finished and the dealer is about to deal the next. */
export type Phase = 'bid' | 'kitty' | 'trumps' | 'play' | 'dealt' | 'over';

export interface State {
  config: Config;
  phase: Phase;
  dealNo: number;
  dealer: Seat;
  turn: Seat;
  hands: Card[][];
  /** Face down for the whole deal. Never leaves the engine. */
  stock: Card[];
  kitty: Card[];
  thrown: { seat: Seat; cards: Card[] } | null;
  turnUp: Card | null;
  robber: Seat | null;
  /** Under the "you must say" rule: has the holder of the ace answered yet? */
  aceAnswered: boolean;
  trumps: Suit | null;
  bids: (Bid | 'pass' | null)[];
  high: { seat: Seat; amount: Bid } | null;
  /** The player whose bid the dealer has just matched, who may now go higher. */
  rival: Seat | null;
  /** The cards on the table. A finished trick stays there, with `trickWinner` set, until the next lead. */
  trick: Play[];
  trickWinner: Seat | null;
  tricks: Trick[];
  scores: number[];
  lastDeal: DealSummary | null;
  winner: number | null;
}

export interface View {
  phase: Phase;
  dealNo: number;
  dealer: Seat;
  /** Whose go it is, or null while the dealer is busy or the game is over. */
  turn: Seat | null;
  target: number;
  bonus: number;
  auction: boolean;
  sides: Seat[][];
  scores: number[];
  seats: { seat: Seat; side: number; cards: number; tricks: number; bid: Bid | 'pass' | null }[];
  trumps: Suit | null;
  turnUp: Card | null;
  robber: Seat | null;
  high: { seat: Seat; amount: Bid } | null;
  trick: Play[];
  trickWinner: Seat | null;
  /** Finished tricks of this deal, all of which everyone saw. */
  tricks: Trick[];
  lastDeal: DealSummary | null;
  winner: number | null;
  /** The seat this view was made for, and only that seat's cards. */
  you: null | {
    seat: Seat;
    hand: Card[];
    moves: MoveOffer[];
    /** Cards you threw away this deal. Only you know them. */
    thrown: Card[];
  };
  config: Config;
}
