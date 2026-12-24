import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, dealerDue, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'rummy',
  name: 'Rummy',
  blurb: 'Put down sets and runs. First to get rid of every card scores.',
  players: { min: 2, max: 6, best: 4 },
  options: [
    {
      id: 'target', label: 'Playing up to', default: '50',
      help: 'Most deals are worth ten to twenty points.',
      choices: [{ value: '25', label: '25, a short game' }, { value: '50', label: '50' }, { value: '100', label: '100, a long game' }],
    },
    {
      id: 'aces', label: 'Aces', default: 'low',
      choices: [
        { value: 'low', label: 'Low only: ace, two, three' },
        { value: 'both', label: 'Low or high, and fifteen points if you are caught with one' },
      ],
    },
    {
      id: 'melds', label: 'New sets and runs in one turn', default: 'many',
      choices: [{ value: 'many', label: 'As many as you like' }, { value: 'one', label: 'Only one' }],
    },
    {
      id: 'adding', label: 'Adding to sets and runs on the table', default: 'any',
      choices: [{ value: 'any', label: 'Whenever it is your turn' }, { value: 'own', label: 'Only once you have put one down yourself' }],
    },
  ],
};

export const rummy: Game<State, Move, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    if (!Number.isInteger(players) || players < 2 || players > 6) throw new RangeError('Rummy needs 2 to 6 players');
    const o = readOptions(info, options, players);
    return start({
      players, target: Number(o.target), aces: o.aces as 'low' | 'both', oneMeld: o.melds === 'one', ownFirst: o.adding === 'own',
    }, rng);
  },
  toAct, moves, play, view, think, dealerDue, dealerActs,
  isOver: (s) => s.phase === 'over',
};
