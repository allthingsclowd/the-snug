/**
 * Pontoon, the British and Irish banking game, after https://www.pagat.com/banking/pontoon.html (read December 2026).
 * Chosen between versions: stick on 15 or more; an ace with any ten or picture is a pontoon; an ace may always count as
 * one, so a "soft" 21 may still take a card; the pack is shuffled every round instead of only after a pontoon.
 * Ours: a set number of rounds, and scores may go below zero, so nobody ever runs out of chips and sits out.
 */
import { fullDeck, rankOf } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Event, Hand, Move, MoveOffer, State, Summary, View } from './types.ts';

export const START_CHIPS = 100;
export const MIN_STAKE = 1;
export const MAX_STAKE = 10;
const MOST_CARDS = 5;
/** One player may split into this many hands. */
const MOST_HANDS = 4;
/** Ten hands of five cards is fifty, so the pack can never run out in the middle of a round. */
const HANDS_IN_PACK = 10;

type Result = Step<State, Event>;

// ---------------------------------------------------------------- counting

/** An ace is one here. */
export const pips = (card: Card): number => {
  const rank = rankOf(card);
  return rank === 'A' ? 1 : /^\d+$/.test(rank) ? Number(rank) : 10;
};
/** The total with every ace as one. */
export const low = (cards: readonly Card[]): number => cards.reduce((n, c) => n + pips(c), 0);
/** The best total: one ace counts eleven when that doesn't go over. */
export function total(cards: readonly Card[]): number {
  const n = low(cards);
  return n <= 11 && cards.some((c) => rankOf(c) === 'A') ? n + 10 : n;
}
export const isPontoon = (cards: readonly Card[]): boolean => cards.length === 2 && total(cards) === 21;

export type Standing = Pick<Hand, 'done'> & { total: number };

/** What a player's hand wins (or loses, below zero) for each chip staked. */
export function pays(bank: Standing, hand: Standing): number {
  if (hand.done === 'bust') return -1;
  const special = hand.done === 'pontoon' || hand.done === 'trick';
  if (bank.done === 'pontoon') return -2;
  if (bank.done === 'bust') return special ? 2 : 1;
  if (bank.done === 'trick') return hand.done === 'pontoon' ? 2 : -2;
  if (special) return 2;
  return hand.total > bank.total ? 1 : -1;
}

// ---------------------------------------------------------------- dealing

const leftOf = (s: State, seat: Seat): Seat => (seat + 1) % s.config.players;

const copy = (s: State): State => ({
  ...s,
  hands: s.hands.map((hs) => hs.map((h) => ({ ...h, cards: [...h.cards], up: [...h.up] }))),
  stock: [...s.stock],
  scores: [...s.scores],
});

export function start(config: Config, rng: Rng): Result {
  const bank = rng.below(config.players);
  const scores = Array<number>(config.players).fill(START_CHIPS);
  const empty: State = {
    config, phase: 'dealt', due: 'deal', round: 0, bank, nextBank: bank, turn: bank, at: 0, hands: [], stock: [],
    scores, before: scores, last: null, winner: null,
  };
  return deal(empty, rng);
}

function deal(from: State, rng: Rng): Result {
  const { config } = from;
  const stock = shuffle(fullDeck(), rng);
  const bank = from.nextBank;
  const hands: Hand[][] = Array.from({ length: config.players }, () => []);
  for (let i = 1; i <= config.players; i++) hands[(bank + i) % config.players] = [fresh([stock.shift()!], 0)];
  const state: State = {
    ...from, phase: 'stake', due: null, round: from.round + 1, bank, turn: (bank + 1) % config.players, at: 0, hands, stock,
    before: [...from.scores],
  };
  return {
    state,
    events: [{
      t: 'deal', round: state.round, rounds: config.rounds, bank, newBank: from.round > 0 && bank !== from.bank,
      extra: state.round > config.rounds,
    }],
  };
}

const fresh = (cards: Card[], stake: number, split = false): Hand => ({
  cards, up: cards.map(() => false), stake, first: stake, bought: null, twisted: false, split, done: null, result: null,
});

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (s.due !== null || s.phase === 'over' ? [] : [s.turn]);

export function moves(s: State, seat: Seat): MoveOffer[] {
  if (!toAct(s).includes(seat)) return [];
  if (s.phase === 'stake') return [{ t: 'stake', min: MIN_STAKE, max: MAX_STAKE }];
  const hand = s.hands[seat]![s.at]!;
  const out: MoveOffer[] = [];
  const more = low(hand.cards) < 21 && hand.cards.length < MOST_CARDS;
  // The bank's cards are face up by now, and it may stop on anything.
  if (s.phase === 'bank') {
    out.push({ t: 'stick' });
    if (more) out.push({ t: 'twist' });
    return out;
  }
  if (total(hand.cards) >= s.config.stickOn) out.push({ t: 'stick' });
  if (more) {
    out.push({ t: 'twist' });
    if (!hand.twisted) out.push({ t: 'buy', min: hand.first, max: hand.bought ?? hand.first * 2 });
  }
  const [a, b] = hand.cards;
  if (hand.cards.length === 2 && rankOf(a!) === rankOf(b!) && s.hands[seat]!.length < MOST_HANDS
    && s.hands.reduce((n, hs) => n + hs.length, 0) < HANDS_IN_PACK) out.push({ t: 'split' });
  return out;
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  const given = raw as Partial<Record<string, unknown>> | null;
  if (typeof given === 'object' && given !== null) {
    const offer = moves(s, seat).find((o) => o.t === given.t);
    if (offer?.t === 'stake' || offer?.t === 'buy') {
      const { amount } = given;
      if (typeof amount === 'number' && Number.isInteger(amount) && amount >= offer.min && amount <= offer.max) return { t: offer.t, amount };
    } else if (offer) return { t: offer.t };
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s = copy(before);
  if (move.t === 'stake') {
    const hand = s.hands[seat]![0]!;
    hand.stake = hand.first = move.amount;
    s.turn = leftOf(s, seat);
    if (s.turn === s.bank) s.due = 'second';
    return { state: s, events: [{ t: 'stake', seat, amount: move.amount }] };
  }
  const hand = s.hands[seat]![s.at]!;
  const banker = s.phase === 'bank';
  switch (move.t) {
    case 'split': {
      const [a, b] = hand.cards as [Card, Card];
      s.hands[seat]!.splice(s.at, 1, fresh([a, s.stock.shift()!], hand.first, true), fresh([b, s.stock.shift()!], hand.first, true));
      begin(s);
      return { state: s, events: [{ t: 'split', seat }] };
    }
    case 'stick': {
      hand.done = 'stick';
      if (banker) s.due = 'settle';
      else next(s);
      return { state: s, events: [banker ? { t: 'bank-sticks', seat, total: total(hand.cards) } : { t: 'stick', seat }] };
    }
    default: {
      const card = s.stock.shift()!;
      hand.cards.push(card);
      hand.up.push(move.t === 'twist');
      const events: Event[] = [];
      if (move.t === 'buy') {
        hand.stake += move.amount;
        hand.bought = move.amount;
        events.push({ t: 'buy', seat, amount: move.amount, stake: hand.stake });
      } else {
        hand.twisted = true;
        events.push({ t: 'twist', seat, card });
      }
      if (low(hand.cards) > 21) {
        hand.done = 'bust';
        // Thrown in face up, and the bank takes the stake there and then.
        hand.up = hand.up.map(() => true);
        if (!banker) {
          hand.result = -hand.stake;
          s.scores[seat]! -= hand.stake;
          s.scores[s.bank]! += hand.stake;
        }
        events.push({ t: 'bust', seat, total: low(hand.cards), stake: hand.stake, bank: banker });
      } else if (hand.cards.length === MOST_CARDS) {
        hand.done = 'trick';
        events.push({ t: 'five', seat });
      }
      if (hand.done && banker) s.due = 'settle';
      else if (hand.done) next(s);
      return { state: s, events };
    }
  }
}

/** The hand at `turn` and `at` is about to be played. A pontoon is turned up straight away. */
function begin(s: State): void {
  s.due = isPontoon(s.hands[s.turn]![s.at]!.cards) ? 'declare' : null;
}

function next(s: State): void {
  if (s.at + 1 < s.hands[s.turn]!.length) s.at++;
  else {
    s.turn = leftOf(s, s.turn);
    s.at = 0;
    if (s.turn === s.bank) {
      const live = s.hands.some((hs, seat) => seat !== s.bank && hs.some((h) => h.done !== 'bust'));
      s.due = live ? 'reveal' : 'settle';
      return;
    }
  }
  begin(s);
}

// ---------------------------------------------------------------- the dealer

export const dealerDue = (s: State): boolean => s.due !== null;

export function dealerActs(before: State, rng: Rng): Result {
  const s = copy(before);
  switch (before.due) {
    case 'second': {
      for (let i = 1; i <= s.config.players; i++) {
        const hand = s.hands[(s.bank + i) % s.config.players]![0]!;
        hand.cards.push(s.stock.shift()!);
        hand.up.push(false);
      }
      s.phase = 'play';
      s.turn = leftOf(s, s.bank);
      s.at = 0;
      // The banker looks first: a pontoon is shown at once, and nobody else plays.
      if (isPontoon(s.hands[s.bank]![0]!.cards)) s.due = 'reveal';
      else begin(s);
      return { state: s, events: [{ t: 'second' }] };
    }
    case 'declare': {
      const hand = s.hands[s.turn]![s.at]!;
      const seat = s.turn;
      hand.done = 'pontoon';
      hand.up = [true, true];
      next(s);
      return { state: s, events: [{ t: 'pontoon', seat, bank: false }] };
    }
    case 'reveal': {
      const hand = s.hands[s.bank]![0]!;
      hand.up = [true, true];
      s.phase = 'bank';
      s.turn = s.bank;
      s.at = 0;
      if (!isPontoon(hand.cards)) {
        s.due = null;
        return { state: s, events: [{ t: 'reveal', seat: s.bank, total: total(hand.cards) }] };
      }
      hand.done = 'pontoon';
      s.due = 'settle';
      return { state: s, events: [{ t: 'pontoon', seat: s.bank, bank: true }] };
    }
    case 'settle': return settle(s);
    case 'deal': return deal(s, rng);
    case 'over': {
      const side = s.scores.indexOf(Math.max(...s.scores));
      s.phase = 'over';
      s.due = null;
      s.winner = side;
      return { state: s, events: [{ t: 'over', side, seats: [side] }] };
    }
    default: throw new Error('The dealer has nothing to do');
  }
}

function settle(s: State): Result {
  const { bank, config } = s;
  const banker = s.hands[bank]![0]!;
  const standing: Standing = { done: banker.done, total: total(banker.cards) };
  s.nextBank = config.bankMoves === 'left' ? leftOf(s, bank) : bank;
  let found = config.bankMoves === 'left' || banker.done === 'pontoon';
  for (let i = 1; i < config.players; i++) {
    const seat = (bank + i) % config.players;
    for (const hand of s.hands[seat]!) {
      hand.up = hand.up.map(() => true);
      if (hand.done === 'pontoon' && !hand.split && !found) {
        // The nearest to the banker's left has first call on the bank.
        s.nextBank = seat;
        found = true;
      }
      if (hand.result !== null) continue;
      hand.result = hand.stake * pays(standing, { done: hand.done, total: total(hand.cards) });
      s.scores[seat]! += hand.result;
      s.scores[bank]! -= hand.result;
    }
  }
  banker.up = banker.up.map(() => true);
  const change = s.scores.map((n, i) => n - s.before[i]!);
  banker.result = change[bank]!;
  const summary: Summary = { round: s.round, bank, change, scores: [...s.scores], nextBank: s.nextBank };
  s.last = summary;
  s.phase = 'dealt';
  const top = Math.max(...s.scores);
  // Level at the top after the last round: one more.
  s.due = s.round >= config.rounds && s.scores.filter((n) => n === top).length === 1 ? 'over' : 'deal';
  return { state: s, events: [{ t: 'settled', summary }] };
}

// ---------------------------------------------------------------- what each player may see

export function view(s: State, seat: Seat | null): View {
  return {
    phase: s.phase, round: s.round, rounds: s.config.rounds, bank: s.bank, turn: toAct(s)[0] ?? null, at: s.at,
    sides: s.scores.map((_, i) => [i]),
    scores: [...s.scores],
    seats: s.hands.map((hs, i) => ({ seat: i, side: i, cards: hs.reduce((n, h) => n + h.cards.length, 0) })),
    hands: s.hands.map((hs, i) => hs.map((h) => ({
      ...h, up: [...h.up], cards: h.cards.map((c, n) => (i === seat || h.up[n] ? c : null)),
    }))),
    settled: s.phase === 'dealt' || s.phase === 'over',
    last: s.last, winner: s.winner,
    you: seat === null ? null : { seat, moves: moves(s, seat) },
    config: s.config,
  };
}
