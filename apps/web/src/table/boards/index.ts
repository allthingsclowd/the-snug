/** One board per game. */
import type { Board } from '../board.ts';
import { shitheadBoard } from './Shithead.tsx';
import { ginRummyBoard } from './GinRummy.tsx';
import { rummyBoard } from './Rummy.tsx';
import { chaseTheAceBoard } from './ChaseTheAce.tsx';
import { bastardBragBoard } from './BastardBrag.tsx';
import { goFishBoard } from './GoFish.tsx';
import { oldMaidBoard } from './OldMaid.tsx';
import { holdemBoard } from './Holdem.tsx';
import { pontoonBoard } from './Pontoon.tsx';
import { solitaireBoard } from './Solitaire.tsx';
import { spoilFiveBoard } from './SpoilFive.tsx';
import { whoAmIBoard } from './WhoAmI.tsx';
import { switchBoard } from './Switch.tsx';

export const BOARDS: Record<string, Board> = {
  'twenty-five': spoilFiveBoard,
  'forty-five': spoilFiveBoard,
  'one-hundred-and-ten': spoilFiveBoard,
  'who-am-i': whoAmIBoard,
  shithead: shitheadBoard,
  switch: switchBoard,
  'gin-rummy': ginRummyBoard,
  rummy: rummyBoard,
  'chase-the-ace': chaseTheAceBoard,
  'bastard-brag': bastardBragBoard,
  'go-fish': goFishBoard,
  'old-maid': oldMaidBoard,
  pontoon: pontoonBoard,
  'texas-holdem': holdemBoard,
  solitaire: solitaireBoard,
};
