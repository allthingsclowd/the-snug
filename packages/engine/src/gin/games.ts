import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, dealerDue, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, MoveOffer, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'gin-rummy',
  name: 'Gin Rummy',
  blurb: 'Two players, ten cards each. Collect sets and runs, then knock.',
  players: { min: 2, max: 2, best: 2 },
  options: [
    {
      id: 'target', label: 'Playing up to', default: '100',
      choices: [{ value: '50', label: '50, a shorter game' }, { value: '100', label: '100' }, { value: '200', label: '200, a long game' }],
    },
    {
      id: 'bonus', label: 'Extra points', default: '20-10',
      help: 'An undercut is when you knock and the other player has the same or less left over.',
      choices: [{ value: '20-10', label: '20 for gin, 10 for an undercut' }, { value: '25-25', label: '25 for either' }],
    },
  ],
};

export const ginRummy: Game<State, MoveOffer, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    if (players !== 2) throw new RangeError('Gin Rummy needs 2 players');
    const o = readOptions(info, options, players);
    const [gin, undercut] = o.bonus!.split('-').map(Number);
    return start({ players: 2, target: Number(o.target), gin: gin!, undercut: undercut! }, rng);
  },
  toAct, moves, play, view, think, dealerDue, dealerActs,
  isOver: (s) => s.phase === 'over',
};
