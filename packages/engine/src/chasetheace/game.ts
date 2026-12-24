import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Config, Event, Move, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'chase-the-ace',
  name: 'Chase the Ace',
  blurb: 'One card, three lives. Keep it, or swap it next door?',
  players: { min: 2, max: 8, best: 5 },
  options: [
    {
      id: 'lives', label: 'Lives each', default: '3',
      choices: [
        { value: '3', label: 'Three' },
        { value: '5', label: 'Five, for a longer game' },
        { value: '1', label: 'One, for a quick game' },
      ],
    },
    {
      id: 'dealerKing', label: 'If the dealer cuts a king from the pack', default: 'keep',
      choices: [
        { value: 'keep', label: 'They keep the card they had' },
        { value: 'life', label: 'They lose a life, and nobody else does' },
      ],
    },
  ],
};

export const chaseTheAce: Game<State, Move, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
    const o = readOptions(info, options, players);
    return start({ players, lives: Number(o.lives), dealerKing: o.dealerKing as Config['dealerKing'] }, rng);
  },
  toAct, moves, play, dealerActs, view, think,
  dealerDue: (s) => s.phase === 'show' || s.phase === 'dealt',
  isOver: (s) => s.phase === 'over',
};
