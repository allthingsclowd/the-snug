/**
 * The game pagat.com lists as Shithead, played its main way: twos go on anything, tens clear the pile, four of a kind
 * clears it too, and you may pick up the pile whenever you like. Playing from your face-up cards, picking up costs one of
 * them as well (pagat's main rule, not the gentler variation). Sevens and eights are ordinary unless a house rule is on.
 *
 * Where pagat leaves room or disagrees with itself: a ten goes on anything, picture cards included; you may go out on
 * any card; and the first player, whoever shows the lowest three or else holds it, may lead whatever they like.
 */
import { fullDeck, rankOf } from '../cards.ts';
import type { Card, Rank } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Event, Move, State, View } from './types.ts';

type Result = Step<State, Event>;

/** Hand, face up and face down: three of each. */
export const THREE = 3;

/** Lowest to highest. Twos and tens have their own rules, so where they stand only matters for choosing who starts. */
const ORDER: readonly Rank[] = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const height = (rank: Rank): number => ORDER.indexOf(rank);
export const byHeight = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) => height(rankOf(a)) - height(rankOf(b)) || (a < b ? -1 : 1));

const copy = (s: State): State => ({
  ...s,
  hands: s.hands.map((h) => [...h]), up: s.up.map((h) => [...h]), down: s.down.map((h) => [...h]),
  stock: [...s.stock], pile: [...s.pile], burnt: [...s.burnt], out: [...s.out], justOut: null,
});

// ---------------------------------------------------------------- what fits

/** The rank to beat, looking through see-through eights. Null when anything goes. */
export function toBeat(pile: readonly Card[], config: Config): Rank | null {
  for (let i = pile.length - 1; i >= 0; i--) {
    const rank = rankOf(pile[i]!);
    if (rank === '8' && config.eightsClear) continue;
    return rank === '2' ? null : rank;
  }
  return null;
}

export function fits(rank: Rank, pile: readonly Card[], config: Config): boolean {
  if (rank === '2' || rank === '10' || (rank === '8' && config.eightsClear)) return true;
  const beat = toBeat(pile, config);
  if (beat === null) return true;
  return beat === '7' && config.sevensLow ? height(rank) <= height('7') : height(rank) >= height(beat);
}

const fourOnTop = (pile: readonly Card[]): boolean =>
  pile.length >= 4 && pile.slice(-4).every((c) => rankOf(c) === rankOf(pile[pile.length - 1]!));

/** Which of a player's cards are in play now: the hand first, then face up, then face down. */
export type Source = 'hand' | 'up' | 'down';
export const sourceOf = (hand: number, up: number): Source => (hand ? 'hand' : up ? 'up' : 'down');

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const pack = shuffle(fullDeck(), rng);
  const three = () => Array.from({ length: config.players }, () => pack.splice(0, THREE));
  const dealer = rng.below(config.players);
  const state: State = {
    config, phase: 'swap', dealer, turn: (dealer + 1) % config.players,
    down: three(), up: three(), hands: three().map(byHeight), stock: pack, pile: [], burnt: [],
    pending: null, out: [], justOut: null, loser: null,
  };
  return { state, events: [{ t: 'deal', dealer }] };
}

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (s.phase === 'swap' || s.phase === 'play' ? [s.turn] : []);

const countRanks = (cards: readonly Card[]): [Rank, number][] => {
  const found = new Map<Rank, number>();
  for (const c of cards) found.set(rankOf(c), (found.get(rankOf(c)) ?? 0) + 1);
  return [...found];
};

export function moves(s: State, seat: Seat): Move[] {
  if (!toAct(s).includes(seat)) return [];
  const hand = s.hands[seat]!;
  const up = s.up[seat]!;
  if (s.phase === 'swap') {
    const swaps: Move[] = hand.flatMap((give) => up.filter((take) => rankOf(take) !== rankOf(give)).map((take) => ({ t: 'swap' as const, give, take })));
    return [{ t: 'ready' }, ...swaps];
  }
  const source = sourceOf(hand.length, up.length);
  if (source === 'down') return s.down[seat]!.map((_, at) => ({ t: 'blind', at }));
  const ranks = countRanks(source === 'hand' ? hand : up);
  const plays: Move[] = ranks.filter(([rank]) => fits(rank, s.pile, s.config))
    .flatMap(([rank, n]) => Array.from({ length: n }, (_, i) => ({ t: 'play' as const, rank, count: i + 1 })));
  // With no pile there is nothing to pick up, but then anything can be played.
  const takes: Move[] = !s.pile.length ? [] : source === 'hand' ? [{ t: 'take' }] : ranks.map(([rank]) => ({ t: 'take', with: rank }));
  return [...plays, ...takes];
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  if (typeof raw === 'object' && raw !== null) {
    const given = raw as Record<string, unknown>;
    for (const offer of moves(s, seat)) {
      const same = Object.entries(offer).every(([k, v]) => given[k] === v);
      if (same && (offer.t !== 'take' || given.with === offer.with)) return offer;
    }
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

function after(s: State, seat: Seat): Seat {
  let next = seat;
  do next = (next + 1) % s.config.players; while (s.out.includes(next) && next !== seat);
  return next;
}

/** The first three face up from the dealer's left starts; failing that a three in hand, then a four, and so on. */
function whoStarts(s: State): Extract<Event, { t: 'starts' }> {
  const seats = Array.from({ length: s.config.players }, (_, i) => (s.dealer + 1 + i) % s.config.players);
  for (const rank of ORDER) {
    for (const where of ['table', 'hand'] as const) {
      const seat = seats.find((n) => (where === 'table' ? s.up : s.hands)[n]!.some((c) => rankOf(c) === rank));
      if (seat !== undefined) return { t: 'starts', seat, rank, where };
    }
  }
  throw new Error('Nobody has any cards');
}

/** Moves cards of one rank out of a list, and returns them. */
function pull(from: Card[], rank: Rank, count: number): Card[] {
  const got = from.filter((c) => rankOf(c) === rank).slice(0, count);
  for (const c of got) from.splice(from.indexOf(c), 1);
  return got;
}

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s = copy(before);
  const hand = s.hands[seat]!;
  const up = s.up[seat]!;
  switch (move.t) {
    case 'swap':
      hand[hand.indexOf(move.give)] = move.take;
      up[up.indexOf(move.take)] = move.give;
      s.hands[seat] = byHeight(hand);
      return { state: s, events: [{ t: 'swap', seat, give: move.give, take: move.take }] };

    case 'ready': {
      const events: Event[] = [{ t: 'ready', seat }];
      if (seat !== s.dealer) s.turn = after(s, seat);
      else {
        const first = whoStarts(s);
        s.phase = 'play';
        s.turn = first.seat;
        events.push(first);
      }
      return { state: s, events };
    }

    case 'take': {
      const extra = move.with ? pull(up, move.with, 1) : [];
      const count = s.pile.length;
      s.hands[seat] = byHeight([...hand, ...s.pile, ...extra]);
      s.pile = [];
      s.turn = after(s, seat);
      return { state: s, events: [{ t: 'take', seat, count, with: extra[0] ?? null }] };
    }

    case 'blind': {
      const [card] = s.down[seat]!.splice(move.at, 1);
      const good = fits(rankOf(card!), s.pile, s.config);
      s.pile.push(card!);
      const events: Event[] = [{ t: 'turned', seat, card: card!, fits: good }];
      if (!good) {
        s.phase = 'settle';
        s.pending = { t: 'pick-up', seat };
        return { state: s, events };
      }
      return landed(s, seat, events);
    }

    case 'play': {
      const cards = pull(hand.length ? hand : up, move.rank, move.count);
      s.pile.push(...cards);
      const events: Event[] = [{ t: 'play', seat, cards }];
      if (s.stock.length && hand.length < THREE) {
        s.hands[seat] = byHeight([...hand, ...s.stock.splice(0, THREE - hand.length)]);
        if (!s.stock.length) events.push({ t: 'stock-gone' });
      }
      return landed(s, seat, events);
    }
  }
}

/** Cards have gone down and stayed down: is that player finished, and does the pile go? */
function landed(s: State, seat: Seat, events: Event[]): Result {
  if (!s.hands[seat]!.length && !s.up[seat]!.length && !s.down[seat]!.length) {
    s.out.push(seat);
    s.justOut = seat;
    events.push({ t: 'out', seat, place: s.out.length });
  }
  const why = rankOf(s.pile[s.pile.length - 1]!) === '10' ? 'ten' : fourOnTop(s.pile) ? 'four' : null;
  if (s.out.length === s.config.players - 1) {
    s.phase = 'settle';
    s.pending = { t: 'end' };
  } else if (why) {
    s.phase = 'settle';
    s.pending = { t: 'burn', seat, why };
  } else s.turn = after(s, seat);
  return { state: s, events };
}

export function settle(before: State): Result {
  const { pending } = before;
  if (before.phase !== 'settle' || !pending) throw new Error('The dealer has nothing to do');
  const s = copy(before);
  s.pending = null;
  s.phase = 'play';
  switch (pending.t) {
    case 'burn': {
      s.burnt.push(...s.pile);
      s.pile = [];
      const again = !s.out.includes(pending.seat);
      s.turn = again ? pending.seat : after(s, pending.seat);
      return { state: s, events: [{ t: 'burn', seat: pending.seat, why: pending.why, again, next: s.turn }] };
    }
    case 'pick-up': {
      const count = s.pile.length;
      s.hands[pending.seat] = byHeight([...s.hands[pending.seat]!, ...s.pile]);
      s.pile = [];
      s.turn = after(s, pending.seat);
      return { state: s, events: [{ t: 'take', seat: pending.seat, count, with: null }] };
    }
    case 'end': {
      const loser = s.hands.findIndex((_, seat) => !s.out.includes(seat));
      s.phase = 'over';
      s.loser = loser;
      return { state: s, events: [{ t: 'over', loser }] };
    }
  }
}

// ---------------------------------------------------------------- what a seat may see

export function view(s: State, seat: Seat | null): View {
  return {
    phase: s.phase, config: s.config, turn: toAct(s)[0] ?? null, dealer: s.dealer,
    sides: s.hands.map((_, i) => [i]), scores: s.hands.map(() => 0),
    seats: s.hands.map((hand, i) => ({
      seat: i, side: i, hand: hand.length, up: [...s.up[i]!], down: s.down[i]!.length,
      cards: hand.length + s.up[i]!.length + s.down[i]!.length,
      place: s.out.includes(i) ? s.out.indexOf(i) + 1 : null,
    })),
    stock: s.stock.length, pile: [...s.pile], burnt: s.burnt.length,
    settling: s.pending?.t === 'burn' || s.pending?.t === 'pick-up' ? s.pending.t : null,
    justOut: s.justOut, loser: s.loser, winner: null,
    you: seat === null ? null : { seat, hand: [...s.hands[seat]!], moves: moves(s, seat) },
  };
}
