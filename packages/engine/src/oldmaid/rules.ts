/**
 * Old Maid, as on pagat.com: the queen of clubs is left out, all the cards are dealt, pairs of any suit go down, and
 * whoever is left with the odd queen loses. Which neighbour you take from differs: here it's the next player round, and
 * pagat's way, the player before you, is a house rule. Anyone with no cards is safe and is skipped.
 */
import { RANKS, fullDeck, rankOf } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Event, Move, State, View } from './types.ts';

export const LEFT_OUT: Card = 'QC';

type Result = Step<State, Event>;

const byRank = (a: Card, b: Card) => RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)) || (a < b ? -1 : 1);
const swap = <T>(list: readonly T[], at: number, value: T): T[] => list.map((x, i) => (i === at ? value : x));

/** Pairs in a hand. Three of a kind gives one pair and keeps the third. */
function pairsIn(hand: readonly Card[]): [Card, Card][] {
  return RANKS.flatMap((rank) => {
    const same = hand.filter((c) => rankOf(c) === rank);
    return Array.from({ length: Math.floor(same.length / 2) }, (_, i): [Card, Card] => [same[i * 2]!, same[i * 2 + 1]!]);
  });
}

/** The nearest seat with cards, going round one way, not counting `seat` itself. */
function neighbour(hands: readonly Card[][], seat: Seat, step: 1 | -1): Seat {
  const n = hands.length;
  for (let i = 1; i < n; i++) {
    const other = (seat + step * i + n * i) % n;
    if (hands[other]!.length) return other;
  }
  return seat;
}
const giverTo = (s: State, seat: Seat): Seat => neighbour(s.hands, seat, s.config.from === 'left' ? 1 : -1);

export function start(config: Config, rng: Rng): Result {
  const { players } = config;
  const dealer = rng.below(players);
  const pack = shuffle(fullDeck().filter((c) => c !== LEFT_OUT), rng);
  const hands: Card[][] = Array.from({ length: players }, () => []);
  pack.forEach((card, i) => hands[(dealer + 1 + i) % players]!.push(card));
  const last: Event = { t: 'deal', dealer };
  const order = Array.from({ length: players }, (_, i) => (dealer + 1 + i) % players);
  const state: State = {
    config, phase: 'pairs', turn: order[0]!, hands, fan: [], down: [], taken: null, last, goes: 0, loser: null,
    sorting: order.filter((seat) => pairsIn(hands[seat]!).length > 0),
  };
  // At a big table it could just happen that nobody was dealt a pair.
  return { state: state.sorting.length ? state : offer(state, state.turn, rng), events: [last] };
}

/** Hands the go to this seat, or the next with cards, and has the cards it takes from shuffled and held out. */
function offer(s: State, seat: Seat, rng: Rng): State {
  const turn = s.hands[seat]!.length ? seat : neighbour(s.hands, seat, 1);
  const holders = s.hands.filter((h) => h.length).length;
  if (holders < 2) return { ...s, phase: 'last', fan: [] };
  return { ...s, phase: 'take', turn, fan: shuffle(s.hands[giverTo(s, turn)]!, rng) };
}

export const toAct = (s: State): Seat[] => (s.phase === 'take' ? [s.turn] : []);

export const moves = (s: State, seat: Seat): Move[] =>
  s.phase === 'take' && s.turn === seat ? s.fan.map((_, at) => ({ t: 'take', at })) : [];

export function play(s: State, seat: Seat, move: unknown): Result {
  const m = (move && typeof move === 'object' ? move : {}) as Partial<Move>;
  const legal = m.t === 'take' ? moves(s, seat).find((o) => o.at === m.at) : undefined;
  if (!legal) throw new IllegalMove('Pick one of the cards held out to you');
  const from = giverTo(s, seat);
  const card = s.fan[legal.at]!;
  const hands = s.hands.map((h, i) => (i === from ? h.filter((c) => c !== card) : i === seat ? [...h, card] : h));
  const event: Event = { t: 'took', seat, from, out: hands[from]!.length === 0 };
  return { state: { ...s, phase: 'look', hands, fan: [], taken: { seat, from, card }, goes: s.goes + 1, last: event }, events: [event] };
}

export function dealerActs(s: State, rng: Rng): Result {
  const seen = (event: Event, state: State): Result => ({ state: { ...state, last: event }, events: [event] });

  if (s.phase === 'pairs') {
    const [seat, ...sorting] = s.sorting as [Seat, ...Seat[]];
    const pairs = pairsIn(s.hands[seat]!);
    const next = putDown({ ...s, sorting }, seat, pairs);
    const event: Event = { t: 'pairs', seat, pairs, out: next.hands[seat]!.length === 0 };
    return seen(event, sorting.length ? next : offer(next, s.turn, rng));
  }
  if (s.phase === 'look') {
    const seat = s.turn;
    const [pair] = pairsIn(s.hands[seat]!);
    const next: State = { ...(pair ? putDown(s, seat, [pair]) : s), taken: null };
    const event: Event = pair ? { t: 'pair', seat, pair, out: next.hands[seat]!.length === 0 } : { t: 'no-pair', seat };
    return seen(event, offer(next, (seat + 1) % s.config.players, rng));
  }
  if (s.phase === 'last') {
    const loser = s.hands.findIndex((h) => h.length > 0);
    return seen({ t: 'over', seat: loser, card: s.hands[loser]![0]! }, { ...s, phase: 'over', loser });
  }
  throw new IllegalMove('The dealer has nothing to do');
}

function putDown(s: State, seat: Seat, pairs: [Card, Card][]): State {
  const gone = pairs.flat();
  return {
    ...s,
    hands: swap(s.hands, seat, s.hands[seat]!.filter((c) => !gone.includes(c))),
    down: [...s.down, ...pairs.map((pair) => ({ seat, pair }))],
  };
}

export function view(s: State, seat: Seat | null): View {
  const taking = s.phase === 'take';
  return {
    phase: s.phase,
    turn: taking ? s.turn : null,
    sides: s.hands.map((_, i) => [i]),
    scores: s.hands.map(() => 0),
    seats: s.hands.map((h, i) => ({ seat: i, side: i, cards: h.length })),
    winner: null,
    loser: s.loser,
    fan: taking ? { seat: giverTo(s, s.turn), count: s.fan.length } : null,
    pairs: s.down.length,
    last: s.last,
    goes: s.goes,
    you: seat === null || !s.hands[seat] ? null : {
      seat,
      // Always in order of rank, so it says nothing about where each card sits in the fan.
      hand: [...s.hands[seat]].sort(byRank),
      moves: moves(s, seat),
      moved: s.taken && (s.taken.seat === seat || s.taken.from === seat) ? s.taken.card : null,
    },
  };
}
