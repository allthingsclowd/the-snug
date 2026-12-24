import type { Game } from '../game.ts';
import { readOptions } from '../game.ts';
import { dealerActs, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, Move, MoveOffer, State, View } from './types.ts';

const info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'> = {
  id: 'switch',
  name: 'Switch',
  blurb: 'Match the suit or the number, and be first to run out of cards.',
  players: { min: 2, max: 6, best: 4 },
  options: [
    {
      id: 'jacks', label: 'Jacks', default: 'turn',
      choices: [
        { value: 'turn', label: 'Turn the play round the other way' },
        { value: 'black', label: 'Black ones make the next player pick up five, unless they play a jack. A red jack cancels it' },
      ],
    },
    {
      id: 'several', label: 'Two or more of the same number', default: 'yes',
      choices: [
        { value: 'yes', label: 'Can go down together' },
        { value: 'no', label: 'One card at a time' },
      ],
    },
    {
      id: 'finish', label: 'Your very last card', default: 'any',
      choices: [
        { value: 'any', label: 'Can be any card that fits' },
        { value: 'plain', label: "Can't be an ace, two, eight or jack" },
      ],
    },
    {
      id: 'length', label: 'How long to play', default: 'one',
      help: 'In a longer game, whoever goes out scores the cards everyone else has left: fifty for an ace, ten for a picture card, and the number on any other.',
      choices: [
        { value: 'one', label: 'One deal' },
        { value: '200', label: 'First to 200 points' },
      ],
    },
  ],
};

export const switchGame: Game<State, MoveOffer, Move, View, Event> = {
  ...info,
  rulesVersion: 1,
  start({ players, options }, rng) {
    const { min, max } = info.players;
    if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
    const o = readOptions(info, options, players);
    return start({
      players, jacks: o.jacks === 'black' ? 'black' : 'turn', several: o.several === 'yes', trickFinish: o.finish === 'any',
      target: o.length === 'one' ? null : Number(o.length),
    }, rng);
  },
  toAct, moves, play, view, think,
  dealerDue: (s) => s.phase === 'settle' || s.phase === 'dealt',
  dealerActs,
  isOver: (s) => s.phase === 'over',
};
