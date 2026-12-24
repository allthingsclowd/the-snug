import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { moves, play, settle, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, MoveOffer, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'cleanName' | 'blurb' | 'players' | 'options'> = {
  id: 'shithead',
  name: 'Shithead',
  cleanName: 'Palace',
  blurb: 'Get rid of all your cards. Nobody wins, but the last one holding any loses.',
  players: { min: 2, max: 5, best: 4 },
  options: [
    {
      id: 'sevens', label: 'After a seven', default: 'plain',
      choices: [
        { value: 'plain', label: 'Play a seven or higher, as usual' },
        { value: 'low', label: 'Play a seven or lower' },
      ],
    },
    {
      id: 'eights', label: 'Eights', default: 'plain',
      choices: [
        { value: 'plain', label: 'Are ordinary cards' },
        { value: 'clear', label: 'Are see-through: they go on anything, and you beat the card under them' },
      ],
    },
  ],
};

export const shithead: Game<State, MoveOffer, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`This game needs ${min} to ${max} players`);
    const chosen = readOptions(info, options, players);
    return start({ players, sevensLow: chosen.sevens === 'low', eightsClear: chosen.eights === 'clear' }, rng);
  },
  toAct, moves, play, view, think,
  dealerDue: (s) => s.phase === 'settle',
  dealerActs: (s) => settle(s),
  isOver: (s) => s.phase === 'over',
};
