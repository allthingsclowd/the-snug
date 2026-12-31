import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'cleanName' | 'blurb' | 'players' | 'options'> = {
  id: 'bastard-brag',
  name: 'Bastard Brag',
  cleanName: 'Stop the Bus',
  blurb: 'Three cards, three in the middle. Swap till you dare to knock.',
  players: { min: 2, max: 8, best: 4 },
  options: [
    {
      id: 'lives', label: 'Lives each', default: '3',
      choices: [
        { value: '3', label: 'Three' },
        { value: '5', label: 'Five, for a longer game' },
        { value: '1', label: 'One, for a quick game' },
      ],
    },
  ],
};

export const bastardBrag: Game<State, Move, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
    return start({ players, lives: Number(readOptions(info, options, players).lives) }, rng);
  },
  toAct, moves, play, dealerActs, view, think,
  dealerDue: (s) => s.phase === 'show' || s.phase === 'dealt',
  isOver: (s) => s.phase === 'over',
};
