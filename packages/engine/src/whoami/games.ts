import { readOptions } from '../game.ts';
import type { Game, OptionDef } from '../game.ts';
import { dealerActs, dealerDue, moves, play, start, toAct, view } from './rules.ts';
import { think } from './think.ts';
import type { Event, ListId, Move, Offer, State, View } from './types.ts';

const options: OptionDef[] = [
  {
    id: 'picks', label: 'Who picks the names', default: 'dealer',
    help: 'When the dealer picks, it answers the ready-made questions too.',
    choices: [
      { value: 'dealer', label: 'The dealer picks' },
      { value: 'players', label: 'Each player names the person on their left' },
    ],
  },
  {
    id: 'list', label: 'Names the dealer picks from', default: 'everyone',
    choices: [
      { value: 'everyone', label: 'Everyone' },
      { value: 'kids', label: 'Children’s favourites' },
      { value: 'irish', label: 'Irish' },
    ],
  },
];

const info = { name: 'Who Am I?', options };

export const whoAmI: Game<State, Offer, Move, View, Event> = {
  ...info,
  id: 'who-am-i',
  blurb: 'A famous name is stuck to your forehead. Ask questions until you guess it.',
  players: { min: 2, max: 8, best: 4 },
  rulesVersion: 1,
  start({ players, options: given }, rng) {
    if (!Number.isInteger(players) || players < 2 || players > 8) throw new RangeError('Who Am I? needs 2 to 8 players');
    const o = readOptions(info, given, players);
    return start({ players, picks: o.picks as 'dealer' | 'players', list: o.list as ListId }, rng);
  },
  toAct, moves, play, view, think, dealerDue,
  dealerActs: (s) => dealerActs(s),
  isOver: (s) => s.phase === 'over',
};
