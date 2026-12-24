import type { Seat } from '../game.ts';
import type { QuestionId } from './questions.ts';

export type Answer = 'yes' | 'no' | 'not-sure';
export type Kind = 'question' | 'guess';
/** Which names the dealer picks from. */
export type ListId = 'everyone' | 'kids' | 'irish';

/** Something asked or guessed, waiting for an answer from the dealer or from a player. */
export interface Pending {
  seat: Seat;
  kind: Kind;
  text: string;
  /** Set for a ready-made question. */
  q: QuestionId | null;
  by: Seat | 'dealer';
}

/** One line of what a player has found out about themselves. */
export interface Note {
  kind: Kind;
  text: string;
  q: QuestionId | null;
  answer: Answer;
}

export interface State {
  phase: 'naming' | 'asking' | 'answering' | 'ending' | 'over';
  players: number;
  picks: 'dealer' | 'players';
  list: ListId;
  /** Who everyone is. The one secret: each seat may see every name but its own. */
  names: (string | null)[];
  /** Who has the go: naming, or asking. While an answer is awaited, still the asker. */
  turn: Seat;
  first: Seat;
  pending: Pending | null;
  /** The answer just given, until the next thing happens. */
  just: (Note & { seat: Seat }) | null;
  notes: Note[][];
  /** How many questions each seat has asked. */
  asked: number[];
  /** Who has guessed, best first. */
  order: Seat[];
  gaveUp: Seat[];
  winner: Seat | null;
}

export type Move =
  | { t: 'name'; text: string }
  | { t: 'ask'; q: QuestionId }
  | { t: 'ask-own'; text: string }
  | { t: 'guess'; text: string }
  | { t: 'give-up' }
  | { t: 'answer'; answer: Answer };

/** Moves as they stand, but for the three that need some typing. */
export type Offer =
  | { t: 'name'; on: Seat }
  | { t: 'ask'; q: QuestionId }
  | { t: 'ask-own' }
  | { t: 'guess' }
  | { t: 'give-up' }
  | { t: 'answer'; answer: Answer };

/** Seen by the whole table, so a name is only ever here once its owner has guessed it, given up, or it's all over. */
export type Event =
  | { t: 'start'; picks: 'dealer' | 'players'; first: Seat }
  | { t: 'named'; seat: Seat; on: Seat }
  | { t: 'asked'; seat: Seat; text: string }
  | { t: 'guessed'; seat: Seat; text: string }
  | { t: 'answered'; seat: Seat; by: Seat | 'dealer'; kind: Kind; answer: Answer }
  | { t: 'got-it'; seat: Seat; name: string; place: number; questions: number }
  | { t: 'gave-up'; seat: Seat; name: string }
  | { t: 'over'; winner: Seat; last: { seat: Seat; name: string } | null };

export interface SeatView {
  seat: Seat;
  side: number;
  cards: 0;
  /** A name is on their forehead. */
  named: boolean;
  /** The name, if this viewer may see it. */
  name: string | null;
  /** 1 for the first to guess. */
  place: number | null;
  gaveUp: boolean;
  questions: number;
}

export interface View {
  turn: Seat | null;
  phase: 'naming' | 'asking' | 'answering' | 'over';
  picks: 'dealer' | 'players';
  list: ListId;
  sides: Seat[][];
  /** Questions asked, for each seat. */
  scores: number[];
  seats: SeatView[];
  pending: Pending | null;
  just: (Note & { seat: Seat }) | null;
  winner: number | null;
  you: null | { seat: Seat; moves: Offer[]; notes: Note[] };
}
