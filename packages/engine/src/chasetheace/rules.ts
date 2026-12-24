/**
 * Chase the Ace, also called Ranter-Go-Round or Cuckoo, as on pagat.com: one card each, aces low, and the lowest loses a
 * life. In turn from the dealer's left, keep your card or make the next player swap; a king stops a swap and is shown.
 * The dealer goes last and swaps with the pack. Where pagat leaves it to the players, this plays another deal if everyone
 * left would go out together. A king always stays with its owner: no swap could better it.
 */
import { RANKS, fullDeck, rankOf } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Did, Event, Move, State, View } from './types.ts';

type Result = Step<State, Event>;

/** 1 for an ace, up to 13 for a king. */
export const height = (card: Card): number => RANKS.indexOf(rankOf(card)) + 1;
const isKing = (card: Card | null): boolean => card !== null && rankOf(card) === 'K';

const put = <T>(list: readonly T[], at: number, value: T): T[] => list.map((x, i) => (i === at ? value : x));

/** The next seat round that is still in. */
function after(lives: readonly number[], seat: Seat): Seat {
  const n = lives.length;
  for (let i = 1; i <= n; i++) if (lives[(seat + i) % n]! > 0) return (seat + i) % n;
  return seat;
}

export function start(config: Config, rng: Rng): Result {
  return deal({ config, lives: Array(config.players).fill(config.lives), dealer: rng.below(config.players), round: 1, goes: 0 }, rng);
}

function deal({ config, lives, dealer, round, goes }: Pick<State, 'config' | 'lives' | 'dealer' | 'round' | 'goes'>, rng: Rng): Result {
  const stock = shuffle(fullDeck(), rng);
  const nobody = lives.map(() => null);
  const first = after(lives, dealer);
  const last: Event = { t: 'deal', dealer, first, round };
  return {
    state: {
      config, lives, dealer, round, goes, phase: 'choose', turn: first,
      hands: lives.map((l) => (l > 0 ? stock.shift()! : null)), stock,
      shown: lives.map(() => false), did: [...nobody], took: [...nobody], lost: [], last, winner: null,
    },
    events: [last],
  };
}

export const toAct = (s: State): Seat[] => (s.phase === 'choose' ? [s.turn] : []);

export function moves(s: State, seat: Seat): Move[] {
  if (s.phase !== 'choose' || s.turn !== seat) return [];
  return isKing(s.hands[seat]!) ? [{ t: 'keep' }] : [{ t: 'keep' }, { t: 'swap' }];
}

export function play(s: State, seat: Seat, move: unknown): Result {
  const m = (move && typeof move === 'object' ? move : {}) as Partial<Move>;
  if (!moves(s, seat).some((o) => o.t === m.t)) throw new IllegalMove('Keep your card, or swap it. A king can only be kept');
  if (m.t === 'keep') return next(s, 'kept', { t: 'keep', seat });
  return seat === s.dealer ? cut(s) : swap(s, after(s.lives, seat));
}

function swap(s: State, to: Seat): Result {
  const seat = s.turn;
  const mine = s.hands[seat]!;
  const theirs = s.hands[to]!;
  if (isKing(theirs)) {
    return next({ ...s, shown: put(s.shown, to, true), did: put(s.did, to, 'king') }, 'blocked', { t: 'king', seat, to, card: theirs });
  }
  return next({ ...s, hands: put(put(s.hands, seat, theirs), to, mine), took: put(s.took, to, { seat, card: theirs }) }, 'swapped', { t: 'swap', seat, to });
}

function cut(s: State): Result {
  const seat = s.dealer;
  const card = s.stock[0]!;
  if (isKing(card)) return next(s, 'blocked', { t: 'cut', seat, king: card });
  // Their old card goes to the bottom of the pack.
  return next({ ...s, hands: put(s.hands, seat, card), stock: [...s.stock.slice(1), s.hands[seat]!] }, 'swapped', { t: 'cut', seat, king: null });
}

/** Ends a go. Someone whose king has been shown has nothing left to decide, so they are passed over. */
function next(s: State, did: Did, last: Event): Result {
  let turn = s.turn;
  let done = turn === s.dealer;
  while (!done) {
    turn = after(s.lives, turn);
    if (!s.shown[turn]) break;
    done = turn === s.dealer;
  }
  return { state: { ...s, did: put(s.did, s.turn, did), goes: s.goes + 1, last, ...(done ? { phase: 'show' } : { turn }) }, events: [last] };
}

export function dealerActs(s: State, rng: Rng): Result {
  if (s.phase === 'show') return show(s);
  if (s.phase !== 'dealt') throw new IllegalMove('The dealer has nothing to do');
  const left = s.lives.flatMap((l, i) => (l > 0 ? [i] : []));
  if (left.length > 1) return deal({ ...s, dealer: after(s.lives, s.dealer), round: s.round + 1 }, rng);
  const winner = left[0]!;
  const last: Event = { t: 'over', seat: winner, lives: s.lives[winner]! };
  return { state: { ...s, phase: 'over', winner, last }, events: [last] };
}

function show(s: State): Result {
  const cards = s.hands.flatMap((card, seat) => (card ? [{ seat, card }] : []));
  const king = s.config.dealerKing === 'life' && s.last.t === 'cut' && s.last.king !== null;
  const lowest = Math.min(...cards.map((c) => height(c.card)));
  const lost = king ? [s.dealer] : cards.filter((c) => height(c.card) === lowest).map((c) => c.seat);
  const saved = cards.every(({ seat }) => lost.includes(seat) && s.lives[seat] === 1);
  const lives = saved ? s.lives : s.lives.map((l, i) => (lost.includes(i) ? l - 1 : l));
  const last: Event = { t: 'show', cards, lost, out: lost.filter((i) => lives[i] === 0), saved, king };
  return { state: { ...s, phase: 'dealt', lives, lost: saved ? [] : lost, last }, events: [last] };
}

export function view(s: State, seat: Seat | null): View {
  const open = s.phase === 'dealt' || s.phase === 'over';
  return {
    phase: s.phase,
    round: s.round,
    turn: s.phase === 'choose' ? s.turn : null,
    dealer: s.dealer,
    sides: s.lives.map((_, i) => [i]),
    scores: s.lives,
    most: s.config.lives,
    seats: s.lives.map((lives, i) => ({
      // Whoever loses their last life is still at the table while the cards are on show, so they get time to read them.
      seat: i, side: i, cards: s.hands[i] ? 1 : 0, lives, out: lives === 0 && !(s.phase === 'dealt' && s.hands[i]),
      card: open || s.shown[i] ? s.hands[i]! : null, did: s.did[i]!,
    })),
    winner: s.winner,
    lost: s.lost,
    dealerKing: s.config.dealerKing,
    last: s.last,
    goes: s.goes,
    you: seat === null || s.lives[seat] === undefined ? null : {
      seat, card: s.hands[seat]!, moves: moves(s, seat), took: s.took[seat]!,
      next: seat === s.dealer ? seat : after(s.lives, seat),
    },
  };
}
