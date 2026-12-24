import type { Game, OptionDef, Options } from '../game.ts';
import { readOptions } from '../game.ts';
import { think } from './think.ts';
import { dealNext, moves, play, start, toAct, view } from './rules.ts';
import type { Bid, Config, Event, Move, MoveOffer, State, View } from './types.ts';

export type SpoilFiveGame = Game<State, MoveOffer, Move, View, Event>;

const teams: OptionDef = {
  id: 'teams',
  label: 'Who plays with whom',
  help: 'Partners sit opposite each other and share a score.',
  choices: [
    { value: 'solo', label: 'Everyone for themselves' },
    { value: 'pairs', label: 'Partners, in twos' },
    { value: 'threes', label: 'Teams of three' },
  ],
  default: 'solo',
  allowed: (value, n) => value === 'solo' || (value === 'pairs' ? n >= 4 && n % 2 === 0 : n === 6 || n === 9),
};

const ace: OptionDef = {
  id: 'ace',
  label: 'If you hold the ace of trumps',
  help: 'The ace of trumps lets you take the card that was turned up.',
  choices: [
    { value: 'quiet', label: 'You can keep it to yourself' },
    { value: 'say', label: "You must say so, even if you don't take the card" },
  ],
  default: 'quiet',
};

const jink: OptionDef = {
  id: 'jink',
  label: 'Winning all five tricks',
  choices: [
    { value: 'no', label: 'Counts the same as usual' },
    { value: 'yes', label: 'Wins the whole game' },
  ],
  default: 'no',
};

const sidesFor = (options: Options, players: number): number =>
  options.teams === 'pairs' ? players / 2 : options.teams === 'threes' ? players / 3 : players;

function define(
  info: Pick<Game, 'id' | 'name' | 'blurb' | 'players' | 'options'>,
  configure: (options: Options) => Pick<Config, 'target' | 'bonus' | 'jinkWins' | 'sayAce' | 'auction'>,
): SpoilFiveGame {
  return {
    ...info,
    rulesVersion: 1,
    start({ players, options }, rng) {
      const { min, max } = info.players;
      if (!Number.isInteger(players) || players < min || players > max) throw new RangeError(`${info.name} needs ${min} to ${max} players`);
      const chosen = readOptions(info, options, players);
      return start({ players, sides: sidesFor(chosen, players), ...configure(chosen) }, rng);
    },
    toAct, moves, play, view, think,
    dealerDue: (s) => s.phase === 'dealt',
    dealerActs: dealNext,
    isOver: (s) => s.phase === 'over',
  };
}

/** "31+6" means first to 31, with six extra points for the best trump. */
const readScoring = (value: string): { target: number; bonus: number } => {
  const [target, bonus] = value.split('+').map(Number);
  return { target: target!, bonus: bonus ?? 0 };
};

export const twentyFive = define({
  id: 'twenty-five',
  name: 'Twenty-Five',
  blurb: 'The quick one. Five points a trick, first to 25.',
  players: { min: 2, max: 10, best: 5 },
  options: [
    {
      id: 'scoring', label: 'Playing up to', default: '25',
      choices: [
        { value: '25', label: '25' },
        { value: '25+5', label: '25, with five extra for the best trump' },
        { value: '31+6', label: '31, with six extra for the best trump' },
      ],
    },
    teams, ace, jink,
  ],
}, (o) => ({ ...readScoring(o.scoring!), jinkWins: o.jink === 'yes', sayAce: o.ace === 'say', auction: null }));

export const fortyFive = define({
  id: 'forty-five',
  name: 'Forty-Five',
  blurb: 'A longer game. Five points a trick, five more for the best trump.',
  players: { min: 2, max: 10, best: 5 },
  options: [
    {
      id: 'scoring', label: 'Playing up to', default: '45+5',
      choices: [
        { value: '45+5', label: '45, with five extra for the best trump' },
        { value: '45', label: '45, with nothing extra' },
        { value: '41+6', label: '41, with six extra for the best trump' },
      ],
    },
    teams, ace, jink,
  ],
}, (o) => ({ ...readScoring(o.scoring!), jinkWins: o.jink === 'yes', sayAce: o.ace === 'say', auction: null }));

export const oneHundredAndTen = define({
  id: 'one-hundred-and-ten',
  name: 'One Hundred and Ten',
  blurb: 'Bid for the right to name trumps. Fall short and you lose your bid.',
  players: { min: 2, max: 9, best: 5 },
  options: [
    {
      id: 'target', label: 'Playing up to', default: '110',
      choices: [{ value: '55', label: '55, a shorter game' }, { value: '110', label: '110' }, { value: '220', label: '220, a long game' }],
    },
    teams,
    {
      id: 'lowest', label: 'Lowest bid', default: '10',
      choices: [{ value: '10', label: '10' }, { value: '15', label: '15' }],
    },
    {
      id: 'lead', label: 'Who leads first', default: 'dealer',
      choices: [
        { value: 'dealer', label: "The player on the dealer's left" },
        { value: 'bidder', label: "The player on the bidder's left" },
        { value: 'bidder-right', label: "The player on the bidder's right" },
      ],
    },
    {
      id: 'naming', label: 'Naming trumps', default: 'after',
      choices: [
        { value: 'after', label: 'After seeing the five spare cards' },
        { value: 'before', label: 'Before picking them up' },
      ],
    },
    {
      id: 'out', label: 'Who can win the game', default: 'anyone',
      choices: [
        { value: 'anyone', label: 'Anyone who gets there first' },
        { value: 'bidder', label: 'Only the player who won the bid' },
      ],
    },
    {
      id: 'cap', label: 'Winning more than you bid', default: 'all',
      choices: [
        { value: 'all', label: 'You score everything you win' },
        { value: 'bid', label: 'You score only what you bid' },
      ],
    },
    {
      id: 'allpass', label: 'If everyone passes', default: 'next',
      choices: [
        { value: 'next', label: 'The next dealer deals again' },
        { value: 'dealer', label: 'The dealer has to bid' },
      ],
    },
  ],
}, (o) => ({
  target: Number(o.target), bonus: 5, jinkWins: false, sayAce: false,
  auction: {
    bids: ([10, 15, 20, 25, 60] as Bid[]).filter((b) => b >= Number(o.lowest)),
    lead: o.lead as 'dealer' | 'bidder' | 'bidder-right',
    trumpsFirst: o.naming === 'before',
    onlyBidderWins: o.out === 'bidder',
    capAtBid: o.cap === 'bid',
    dealerMustBid: o.allpass === 'dealer',
  },
}));
