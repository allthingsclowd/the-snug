import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Config, Event, Move, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'go-fish',
  name: 'Go Fish',
  blurb: 'Ask for cards and collect fours. Lovely with children.',
  players: { min: 2, max: 6, best: 4 },
  options: [
    {
      id: 'ending', label: 'When the game ends', default: 'all',
      choices: [
        { value: 'all', label: 'When every set of four is made' },
        { value: 'first', label: 'As soon as someone has no cards, or the pool is empty' },
      ],
    },
    {
      id: 'next', label: 'Who asks after “go fish”', default: 'left',
      choices: [
        { value: 'left', label: 'The next player round' },
        { value: 'asked', label: 'The player who was asked' },
      ],
    },
  ],
};

export const goFish: Game<State, Move, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
    const o = readOptions(info, options, players);
    return start({ players, ending: o.ending as Config['ending'], next: o.next as Config['next'] }, rng);
  },
  toAct, moves, play, dealerActs, view, think,
  dealerDue: (s) => s.phase !== 'ask' && s.phase !== 'over',
  isOver: (s) => s.phase === 'over',
};
