import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, moves, play, start, toAct, view } from './rules.ts';
import type { Config, Event, Move, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'old-maid',
  name: 'Old Maid',
  blurb: 'Match pairs, and don’t be left with the odd queen.',
  players: { min: 2, max: 8, best: 4 },
  options: [
    {
      id: 'from', label: 'Whose cards you take from', default: 'left',
      choices: [
        { value: 'left', label: 'The next player, on your left' },
        { value: 'right', label: 'The player before you, on your right' },
      ],
    },
  ],
};

export const oldMaid: Game<State, Move, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
    return start({ players, from: readOptions(info, options, players).from as Config['from'] }, rng);
  },
  toAct, moves, play, dealerActs, view,
  // The backs all look alike, so a sharp player can do no better than a gentle one.
  think: (v, _level, rng) => v.you!.moves[rng.below(v.you!.moves.length)]!,
  dealerDue: (s) => s.phase === 'pairs' || s.phase === 'look' || s.phase === 'last',
  isOver: (s) => s.phase === 'over',
};
