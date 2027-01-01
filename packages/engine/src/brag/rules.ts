/**
 * Bastard Brag, a cousin of Stop the Bus on pagat.com: three cards each, and three face
 * up in the middle. On your go swap one card with the middle, or all three, never two. There's no passing, and no knocking
 * on your first go. After a knock everyone else gets one more go, when they may also stay as they are. Then the worst hand
 * loses a life. If everyone left would go out together, nobody does.
 */
import { fullDeck } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { score } from './hands.ts';
import type { Config, Did, Event, Move, State, View } from './types.ts';

type Result = Step<State, Event>;

const put = <T>(list: readonly T[], at: number, value: T): T[] => list.map((x, i) => (i === at ? value : x));
const change = (cards: readonly Card[], from: Card, to: Card): Card[] => cards.map((c) => (c === from ? to : c));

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
  const first = after(lives, dealer);
  const last: Event = { t: 'deal', dealer, first, round };
  const hands = lives.map((l) => (l > 0 ? stock.splice(0, 3) : []));
  return {
    state: {
      config, lives, dealer, round, goes, phase: 'choose', turn: first, hands, middle: stock.splice(0, 3), stock,
      did: lives.map(() => null), knocked: null, lost: [], goesThisDeal: 0, last, winner: null,
    },
    events: [last],
  };
}

export const toAct = (s: State): Seat[] => (s.phase === 'choose' ? [s.turn] : []);

export function moves(s: State, seat: Seat): Move[] {
  if (s.phase !== 'choose' || s.turn !== seat) return [];
  const swaps = s.hands[seat]!.flatMap((give) => s.middle.map((take): Move => ({ t: 'swap', give, take })));
  const end: Move[] = s.knocked !== null ? [{ t: 'keep' }] : s.did[seat] !== null ? [{ t: 'knock' }] : [];
  return [...swaps, { t: 'all' }, ...end];
}

export function play(s: State, seat: Seat, move: unknown): Result {
  const given = (move && typeof move === 'object' ? move : {}) as { t?: unknown; give?: unknown; take?: unknown };
  const m = moves(s, seat).find((o) => o.t === given.t && (o.t !== 'swap' || (o.give === given.give && o.take === given.take)));
  if (!m) throw new IllegalMove('Swap one card with the middle, or all three. You can knock once you’ve had a go');
  const hand = s.hands[seat]!;
  switch (m.t) {
    case 'swap':
      return next({ ...s, hands: put(s.hands, seat, change(hand, m.give, m.take)), middle: change(s.middle, m.take, m.give) }, 'swapped', { t: 'swap', seat, give: m.give, take: m.take });
    case 'all': return next({ ...s, hands: put(s.hands, seat, s.middle), middle: hand }, 'all', { t: 'all', seat });
    case 'knock': return next({ ...s, knocked: seat }, 'knocked', { t: 'knock', seat, left: s.lives.flatMap((l, i) => (l > 0 && i !== seat ? [i] : [])) });
    case 'keep': return next(s, 'kept', { t: 'keep', seat });
  }
}

/** Ends a go. When it comes back round to whoever knocked, the hands are shown. */
function next(s: State, did: Did, last: Event): Result {
  const turn = after(s.lives, s.turn);
  const done = turn === s.knocked;
  return {
    state: { ...s, did: put(s.did, s.turn, did), goes: s.goes + 1, goesThisDeal: s.goesThisDeal + 1, last, ...(done ? { phase: 'show' } : { turn }) },
    events: [last],
  };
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
  const hands = s.hands.flatMap((cards, seat) => (cards.length ? [{ seat, cards }] : []));
  const worst = Math.min(...hands.map((h) => score(h.cards)));
  const lost = hands.filter((h) => score(h.cards) === worst).map((h) => h.seat);
  const saved = hands.every(({ seat }) => lost.includes(seat) && s.lives[seat] === 1);
  const lives = saved ? s.lives : s.lives.map((l, i) => (lost.includes(i) ? l - 1 : l));
  const last: Event = { t: 'show', hands, lost, out: lost.filter((i) => lives[i] === 0), saved };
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
    seats: s.lives.map((lives, i) => {
      const hand = s.hands[i]!;
      return {
        // Whoever loses their last life is still at the table while the hands are on show, so they get time to read them.
        seat: i, side: i, cards: hand.length, lives, out: lives === 0 && !(s.phase === 'dealt' && hand.length > 0),
        hand: open && hand.length ? hand : null, did: s.did[i]!,
      };
    }),
    middle: s.middle,
    knocked: s.knocked,
    winner: s.winner,
    lost: s.lost,
    last: s.last,
    goes: s.goes,
    goesThisDeal: s.goesThisDeal,
    you: seat === null || s.hands[seat] === undefined ? null : { seat, hand: s.hands[seat], moves: moves(s, seat) },
  };
}
