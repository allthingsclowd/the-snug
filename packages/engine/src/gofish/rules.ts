/**
 * Go Fish, as on pagat.com: five cards each, or seven when two play; ask for a rank you hold; a hit, or fishing the very
 * rank you asked for, gives another go. Where versions differ, this plays on until all thirteen books are made, with a
 * fresh hand of five for anyone who runs out (pagat's variation, and how most families play); stopping early and
 * passing the turn to the player who was asked are house rules.
 */
import { RANKS, fullDeck, rankName, rankOf } from '../cards.ts';
import type { Card, Rank } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Event, Move, State, View } from './types.ts';

export const FRESH_HAND = 5;
export const ALL_BOOKS = RANKS.length;

type Result = Step<State, Event>;

/** "sevens", "sixes". */
export const rankPlural = (rank: Rank): string => `${rankName(rank)}${rank === '6' ? 'es' : 's'}`;

const byRank = (a: Card, b: Card) => RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)) || (a < b ? -1 : 1);
const inHand = (s: State, seat: Seat, rank: Rank) => s.hands[seat]!.filter((c) => rankOf(c) === rank);
const swap = <T>(list: readonly T[], at: number, value: T): T[] => list.map((x, i) => (i === at ? value : x));

export function start(config: Config, rng: Rng): Result {
  const { players } = config;
  const each = players === 2 ? 7 : FRESH_HAND;
  const pack = shuffle(fullDeck(), rng);
  const dealer = rng.below(players);
  const first = (dealer + 1) % players;
  const last: Event = { t: 'deal', dealer, first, each };
  const state: State = {
    config, phase: 'settle', turn: first,
    hands: Array.from({ length: players }, (_, i) => pack.slice(i * each, (i + 1) * each)),
    pool: pack.slice(players * each),
    books: [], ask: null, drew: null, last, goes: 0,
    known: Array.from({ length: players }, () => ({})),
    lacks: Array.from({ length: players }, () => []),
    winners: [],
  };
  return finish(state, last);
}

/** Anything still to show before the next player can ask. */
type Due = { t: 'book'; seat: Seat; rank: Rank } | { t: 'refill'; seat: Seat } | { t: 'over' } | null;

function due(s: State): Due {
  for (const [seat, hand] of s.hands.entries()) {
    const rank = RANKS.find((r) => hand.filter((c) => rankOf(c) === r).length === 4);
    if (rank) return { t: 'book', seat, rank };
  }
  if (s.books.length === ALL_BOOKS) return { t: 'over' };
  const empty = s.hands.findIndex((h) => h.length === 0);
  if (s.config.ending === 'first' && (empty >= 0 || s.pool.length === 0)) return { t: 'over' };
  if (empty >= 0 && s.pool.length > 0) return { t: 'refill', seat: empty };
  return null;
}

/** The first seat at or after this one that still has cards. */
function withCards(s: State, from: Seat): Seat {
  const n = s.config.players;
  for (let i = 0; i < n; i++) if (s.hands[(from + i) % n]!.length) return (from + i) % n;
  return from;
}

/** Records what was seen, and goes straight to the next ask if nothing is left to show. */
function finish(state: State, event: Event): Result {
  const next: State = { ...state, last: event };
  if (next.phase === 'settle' && !due(next)) {
    next.phase = 'ask';
    next.turn = withCards(next, next.turn);
  }
  return { state: next, events: [event] };
}

export const toAct = (s: State): Seat[] => (s.phase === 'ask' ? [s.turn] : []);

export function moves(s: State, seat: Seat): Move[] {
  if (s.phase !== 'ask' || s.turn !== seat) return [];
  const ranks = RANKS.filter((r) => inHand(s, seat, r).length > 0);
  const others = s.hands.flatMap((h, i) => (i !== seat && h.length ? [i] : []));
  return ranks.flatMap((rank) => others.map((to) => ({ t: 'ask' as const, to, rank })));
}

export function play(s: State, seat: Seat, move: unknown): Result {
  const m = (move && typeof move === 'object' ? move : {}) as Partial<Move>;
  const legal = m.t === 'ask' ? moves(s, seat).find((o) => o.to === m.to && o.rank === m.rank) : undefined;
  if (!legal) throw new IllegalMove('You can only ask another player for a card like one you hold');
  const { to, rank } = legal;
  const mine = s.known[seat]!;
  return finish({
    ...s, phase: 'answer', ask: { seat, to, rank }, drew: null, goes: s.goes + 1,
    known: swap(s.known, seat, { ...mine, [rank]: Math.max(mine[rank] ?? 0, 1) }),
  }, { t: 'ask', seat, to, rank });
}

export function dealerActs(s: State): Result {
  if (s.phase === 'answer') return answer(s);
  if (s.phase === 'fish') return fish(s);
  if (s.phase === 'settle') return settle(s);
  throw new IllegalMove('The dealer has nothing to do');
}

const without = (known: State['known'][number], rank: Rank): State['known'][number] => {
  const { [rank]: _gone, ...rest } = known;
  return rest;
};

function answer(s: State): Result {
  const { seat, to, rank } = s.ask!;
  const cards = inHand(s, to, rank);
  const lacks = swap(s.lacks, to, [...new Set([...s.lacks[to]!, rank])]);
  let known = swap(s.known, to, without(s.known[to]!, rank));
  if (cards.length) {
    known = swap(known, seat, { ...known[seat]!, [rank]: (known[seat]![rank] ?? 0) + cards.length });
    const hands = s.hands.map((h, i) => (i === to ? h.filter((c) => !cards.includes(c)) : i === seat ? [...h, ...cards] : h));
    // A good ask earns another.
    return finish({ ...s, phase: 'settle', turn: seat, hands, known, lacks }, { t: 'gave', seat, to, rank, cards });
  }
  const poolEmpty = s.pool.length === 0;
  return finish(
    { ...s, phase: poolEmpty ? 'settle' : 'fish', turn: poolEmpty ? nextAsker(s) : seat, known, lacks },
    { t: 'go-fish', seat, to, rank, poolEmpty },
  );
}

const nextAsker = (s: State): Seat => (s.config.next === 'asked' ? s.ask!.to : (s.ask!.seat + 1) % s.config.players);

function fish(s: State): Result {
  const { seat, rank } = s.ask!;
  const [card, ...pool] = s.pool as [Card, ...Card[]];
  const lucky = rankOf(card) === rank;
  const known = lucky ? swap(s.known, seat, { ...s.known[seat]!, [rank]: (s.known[seat]![rank] ?? 0) + 1 }) : s.known;
  return finish({
    ...s, phase: 'settle', turn: lucky ? seat : nextAsker(s), pool, known,
    hands: swap(s.hands, seat, [...s.hands[seat]!, card]),
    lacks: lucky ? s.lacks : swap(s.lacks, seat, []),
    drew: { seat, card },
  }, { t: 'drew', seat, rank, card: lucky ? card : null });
}

function settle(s: State): Result {
  const next = due(s)!;
  if (next.t === 'book') {
    const { seat, rank } = next;
    return finish({
      ...s, drew: null, books: [...s.books, { seat, rank }],
      hands: swap(s.hands, seat, s.hands[seat]!.filter((c) => rankOf(c) !== rank)),
      known: swap(s.known, seat, without(s.known[seat]!, rank)),
    }, { t: 'book', seat, rank });
  }
  if (next.t === 'refill') {
    const { seat } = next;
    const cards = s.pool.slice(0, FRESH_HAND);
    return finish({
      ...s, drew: null, pool: s.pool.slice(cards.length),
      hands: swap(s.hands, seat, cards), known: swap(s.known, seat, {}), lacks: swap(s.lacks, seat, []),
    }, { t: 'refill', seat, count: cards.length });
  }
  const scores = booksOf(s);
  const books = Math.max(...scores);
  const winners = scores.flatMap((n, seat) => (n === books ? [seat] : []));
  return finish({ ...s, phase: 'over', drew: null, winners }, { t: 'over', winners, books });
}

const booksOf = (s: State): number[] => s.hands.map((_, seat) => s.books.filter((b) => b.seat === seat).length);

export function view(s: State, seat: Seat | null): View {
  return {
    phase: s.phase,
    turn: s.phase === 'ask' ? s.turn : null,
    sides: s.hands.map((_, i) => [i]),
    scores: booksOf(s),
    seats: s.hands.map((h, i) => ({ seat: i, side: i, cards: h.length })),
    winner: s.winners.length === 1 ? s.winners[0]! : null,
    winners: s.winners,
    pool: s.pool.length,
    books: s.books,
    last: s.last,
    goes: s.goes,
    known: s.known,
    lacks: s.lacks,
    you: seat === null || !s.hands[seat] ? null : {
      seat,
      hand: [...s.hands[seat]].sort(byRank),
      moves: moves(s, seat),
      drew: s.drew?.seat === seat ? s.drew.card : null,
    },
  };
}
