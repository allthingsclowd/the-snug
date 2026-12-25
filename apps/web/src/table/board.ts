/**
 * What each game gives the table. The shell (Table.tsx) does the same job for every game: pacing, the players along
 * the top, the speech bubble, the menu, the coach and the result. A board draws only what is particular to its game.
 */
import type { ComponentType, ReactNode } from 'react';
import type { Seat } from '@snug/engine';
import type { BaseView, TableData } from './source.ts';

export interface BoardProps<V extends BaseView = any, M = any> {
  view: V;
  data: TableData;
  /** It's your go and nothing is still being shown: `view.you.moves` may be played. Offer no moves otherwise. */
  yourGo: boolean;
  /** A move is on its way. Disable buttons that would send another. */
  busy: boolean;
  send: (move: M) => void;
  /** "You", or a short name. */
  name: (seat: Seat) => string;
  /** What the step on show said, for a board that draws its own bubble. */
  facts: string[];
  /** Deals a new game with the same settings at once. Only when playing in the page, on your own. */
  again?: () => void;
}

export interface Board<V extends BaseView = any, M = any> {
  /** Chips on the top line: trumps, the stake, what must be matched. One short line. */
  Status?: ComponentType<BoardProps<V, M>>;
  /** A few letters under a player's name, such as "bid 20" or "3 cards". */
  seatNote?: (view: V, seat: Seat) => string | null;
  /**
   * The middle draws the players itself, so the shell leaves out its row of them, and keeps the middle on show when the
   * game is over. The middle must then list everyone, say whose go it is, and put a `TalkMark` on each of them.
   */
  ownPlayers?: boolean;
  /** The line under "Mary won." when the game is over. Default: the final scores. */
  ending?: (view: V, name: (seat: Seat) => string) => string;
  /** Points a side has won in the hand being played, not yet in `scores`, so the tiles count up as people expect. */
  soFar?: (view: V, side: number) => number;
  /** Hide the scores in the player tiles, for a game that keeps none. */
  noScores?: boolean | ((view: V) => boolean);
  /**
   * The middle of the felt. It fills whatever height is left and is a size container, so size cards with `cqh` and
   * they shrink instead of making the page scroll.
   */
  Middle: ComponentType<BoardProps<V, M>>;
  /** The least height the middle needs, as CSS. Default 5rem. '0px' when there is nothing in it. */
  middleMin?: (view: V) => string;
  /** Below the felt: your cards, then buttons that say what they do, in a `.actions` block. */
  Hand: ComponentType<BoardProps<V, M>>;
  /** Its cards rank as in Twenty-Five, so the quick guide shows what beats what. */
  ranks?: boolean;
  /** Hide the row of players, for a game with only one. */
  noSeats?: boolean;
  /** Hide the bubble, for a board that says things itself, from `facts`. */
  noBubble?: boolean;
  /** How long this step stays on show, in milliseconds, instead of the usual time. */
  holdMs?: (view: V) => number | undefined;
  /** What to show when the game is over, instead of the winner and the scores. */
  Over?: ComponentType<BoardProps<V, M> & { leave: () => void }>;
  /** Trims what the bubble says. Default: every fact. */
  said?: (facts: string[], view: V) => string[];
  /** Where the bubble's tail points: how many cards left (-) or right (+) of the middle. Default 0. */
  tail?: (view: V) => number;
  /** Someone has just won something: a gold bubble, shown for longer. */
  won?: (view: V) => boolean;
  /** The deal is finished: shown for longest, to give time to read it. */
  dealOver?: (view: V) => boolean;
  /** A few words on why someone won, for the bubble. */
  reason?: (view: V) => string | null;
  /** Some plays can't be seen in the cards, so with speech bubbles off they are still said, in one plain line. */
  needsWords?: boolean;
  /** Plain words for "Why?" after a win. */
  why?: (view: V, names: (seat: Seat) => string) => ReactNode;
}
