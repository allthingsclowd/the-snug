/** Each game's words: what its events say in plain English, and which of them are worth a remark. */
import type { Seat } from '@snug/engine';
import { fact } from './fact.ts';
import { shitheadWords } from './facts/shithead.ts';
import { switchWords } from './facts/switch.ts';
import { ginRummyWords } from './facts/gin-rummy.ts';
import { rummyWords } from './facts/rummy.ts';
import * as chaseTheAce from './facts/chase-the-ace.ts';
import * as bastardBrag from './facts/bastard-brag.ts';
import * as goFish from './facts/go-fish.ts';
import * as oldMaid from './facts/old-maid.ts';
import { holdemFact, holdemMoments } from './facts/holdem.ts';
import { pontoonFact, pontoonMoments } from './facts/pontoon.ts';
import { solitaireFact } from './facts/solitaire.ts';
import { moments } from './moments.ts';
import type { Moment } from './moments.ts';
import type { Names } from './words.ts';
import { whoAmI } from './facts/who-am-i.ts';

export interface Words {
  /** One event in plain words, from the viewer's side ("You won the trick"). Null for nothing worth saying. */
  fact(event: any, viewer: Seat | null, names: Names): string | null;
  /** Moments for banter in a batch of events. `view` is what someone watching sees now. */
  moments?(events: any[], view: any): Moment[];
  /** A children's game: the dealer keeps it clean, whatever tone the table likes. */
  clean?: boolean | ((view: any) => boolean);
}

/** Should the dealer mind its language at this table? `view` is what someone watching sees. */
export const keepsClean = ({ clean }: Words, view: unknown): boolean => (typeof clean === 'function' ? clean(view) : clean === true);

const spoilFive: Words = { fact, moments: (events, view) => moments(events, view.trumps) };

export const WORDS: Record<string, Words> = {
  'twenty-five': spoilFive,
  'forty-five': spoilFive,
  'one-hundred-and-ten': spoilFive,
  'who-am-i': whoAmI,
  shithead: shitheadWords,
  switch: switchWords,
  'gin-rummy': ginRummyWords,
  rummy: rummyWords,
  'chase-the-ace': chaseTheAce,
  'bastard-brag': bastardBrag,
  'go-fish': { ...goFish, clean: true },
  'old-maid': { ...oldMaid, clean: true },
  pontoon: { fact: pontoonFact, moments: pontoonMoments },
  'texas-holdem': { fact: holdemFact, moments: holdemMoments },
  // No moments: the banter is written for a table of people.
  solitaire: { fact: solitaireFact },
};

export function wordsFor(gameId: string): Words {
  const words = WORDS[gameId];
  if (!words) throw new RangeError(`No words for ${gameId}`);
  return words;
}
