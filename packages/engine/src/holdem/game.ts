import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, dealerDue, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, MoveOffer, State, View } from './types.ts';

export const texasHoldem: Game<State, MoveOffer, Move, View, Event> = {
  id: 'texas-holdem',
  name: 'Texas Hold’em',
  blurb: 'Poker with two cards each and five to share. The last with chips wins.',
  players: { min: 2, max: 8, best: 5 },
  options: [
    {
      id: 'chips', label: 'Chips each to start', default: '1000',
      choices: [{ value: '500', label: '500, a short game' }, { value: '1000', label: '1000' }, { value: '2000', label: '2000, a long game' }],
    },
    {
      id: 'blinds', label: 'The blinds go up', default: '5',
      help: 'The blinds are the bets two players must make before each deal. They rise so that the game ends.',
      choices: [{ value: '3', label: 'Every 3 deals, a short game' }, { value: '5', label: 'Every 5 deals' }, { value: '10', label: 'Every 10 deals, a long game' }],
    },
  ],
  rulesVersion: 1,
  start({ players, options }, rng) {
    if (players < this.players.min || players > this.players.max) throw new RangeError(`Texas Hold’em is for ${this.players.min} to ${this.players.max} players`);
    const o = readOptions(this, options, players);
    return start({ players, chips: Number(o.chips), every: Number(o.blinds) }, rng);
  },
  toAct, moves, play, dealerDue, dealerActs, view, think,
  isOver: (s) => s.phase === 'over',
};
