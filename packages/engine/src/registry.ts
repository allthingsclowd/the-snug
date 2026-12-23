import type { Game } from './game.ts';
import { fortyFive, oneHundredAndTen, twentyFive } from './spoilfive/games.ts';

export const GAMES: readonly Game[] = [twentyFive, fortyFive, oneHundredAndTen];
export type GameId = 'twenty-five' | 'forty-five' | 'one-hundred-and-ten';

export function gameById(id: string): Game {
  const game = GAMES.find((g) => g.id === id);
  if (!game) throw new RangeError(`No such game: ${id}`);
  return game;
}
