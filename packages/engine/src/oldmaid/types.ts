import type { Card } from '../cards.ts';
import type { Seat } from '../game.ts';

export interface Config {
  players: number;
  /** Whose cards you take from: the next player round ('left') or the one before you ('right'). */
  from: 'left' | 'right';
}

/** pairs: players put down the pairs they were dealt. take: a player must take a card. look: the card is about to be matched. */
export type Phase = 'pairs' | 'take' | 'look' | 'last' | 'over';

/** What everyone saw. A card that was taken is never named. */
export type Event =
  | { t: 'deal'; dealer: Seat }
  | { t: 'pairs'; seat: Seat; pairs: [Card, Card][]; out: boolean }
  /** `out`: that was the last card `from` had. */
  | { t: 'took'; seat: Seat; from: Seat; out: boolean }
  | { t: 'pair'; seat: Seat; pair: [Card, Card]; out: boolean }
  | { t: 'no-pair'; seat: Seat }
  | { t: 'over'; seat: Seat; card: Card };

export interface State {
  config: Config;
  phase: Phase;
  /** Who takes a card now, or who last did. While pairs go down, who takes first. */
  turn: Seat;
  hands: Card[][];
  /** The hand held out, in the shuffled order its backs are shown. Known to nobody. */
  fan: Card[];
  /** Pairs put down so far. */
  down: { seat: Seat; pair: [Card, Card] }[];
  /** Seats still to put down the pairs they were dealt. */
  sorting: Seat[];
  /** The card just taken: only the two players it passed between may see it. */
  taken: { seat: Seat; from: Seat; card: Card } | null;
  last: Event;
  goes: number;
  loser: Seat | null;
}

/** Take the card at this place in the fan, counted from 0. */
export type Move = { t: 'take'; at: number };

export interface View {
  phase: Phase;
  turn: Seat | null;
  sides: Seat[][];
  /** Nobody scores in Old Maid. */
  scores: number[];
  seats: { seat: Seat; side: number; cards: number }[];
  winner: null;
  /** Who was left with the odd queen, once it's over. */
  loser: Seat | null;
  /** Whose cards are held out to the player whose go it is, and how many. */
  fan: { seat: Seat; count: number } | null;
  /** Pairs put down by everyone. */
  pairs: number;
  last: Event;
  goes: number;
  you: null | { seat: Seat; hand: Card[]; moves: Move[]; /** The card that just came to you or went from you. */ moved: Card | null };
}
