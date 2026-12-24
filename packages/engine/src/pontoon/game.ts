import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, dealerDue, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, MoveOffer, State, View } from './types.ts';

export const pontoon: Game<State, MoveOffer, Move, View, Event> = {
  id: 'pontoon',
  name: 'Pontoon',
  blurb: 'Get as near to 21 as you dare. Stick, twist or buy, and beat the bank.',
  players: { min: 2, max: 7, best: 5 },
  options: [
    {
      id: 'rounds', label: 'How many rounds', default: '10',
      choices: [{ value: '5', label: '5, a quick game' }, { value: '10', label: '10' }, { value: '20', label: '20, a long game' }],
    },
    {
      id: 'stick', label: 'The lowest you can stick on', default: '15',
      choices: [{ value: '15', label: '15' }, { value: '16', label: '16' }],
    },
    {
      id: 'bank', label: 'Who has the bank next', default: 'pontoon',
      help: 'The bank wins ties, so it is worth having.',
      choices: [
        { value: 'pontoon', label: 'Whoever gets a pontoon' },
        { value: 'left', label: 'Everyone takes a turn, going left' },
      ],
    },
  ],
  rulesVersion: 1,
  start({ players, options }, rng) {
    if (players < this.players.min || players > this.players.max) throw new RangeError(`Pontoon is for ${this.players.min} to ${this.players.max} players`);
    const o = readOptions(this, options, players);
    return start({ players, rounds: Number(o.rounds), stickOn: Number(o.stick), bankMoves: o.bank as 'pontoon' | 'left' }, rng);
  },
  toAct, moves, play, dealerDue, dealerActs, view, think,
  isOver: (s) => s.phase === 'over',
};
