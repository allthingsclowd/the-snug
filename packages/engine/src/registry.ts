import type { Game } from './game.ts';
import { bastardBrag } from './brag/game.ts';
import { chaseTheAce } from './chasetheace/game.ts';
import { ginRummy } from './gin/games.ts';
import { goFish } from './gofish/game.ts';
import { texasHoldem } from './holdem/game.ts';
import { oldMaid } from './oldmaid/game.ts';
import { pontoon } from './pontoon/game.ts';
import { rummy } from './rummy/games.ts';
import { shithead } from './shithead/games.ts';
import { solitaire } from './solitaire/rules.ts';
import { fortyFive, oneHundredAndTen, twentyFive } from './spoilfive/games.ts';
import { switchGame } from './switch/games.ts';
import { whoAmI } from './whoami/games.ts';

/** In the order people see them. */
export const GAMES: readonly Game[] = [
  solitaire,
  twentyFive, fortyFive, oneHundredAndTen,
  ginRummy, rummy,
  shithead, switchGame,
  pontoon, texasHoldem,
  chaseTheAce, bastardBrag, goFish, oldMaid,
  whoAmI,
];
export type GameId =
  | 'solitaire'
  | 'twenty-five' | 'forty-five' | 'one-hundred-and-ten'
  | 'gin-rummy' | 'rummy'
  | 'shithead' | 'switch'
  | 'pontoon' | 'texas-holdem'
  | 'chase-the-ace' | 'bastard-brag' | 'go-fish' | 'old-maid'
  | 'who-am-i';

export function gameById(id: string): Game {
  const game = GAMES.find((g) => g.id === id);
  if (!game) throw new RangeError(`No such game: ${id}`);
  return game;
}

/** What to call a game. With children about, one with a rude name goes by its clean one. */
export const gameName = (game: Game, kids = false): string => (kids && game.cleanName) || game.name;
