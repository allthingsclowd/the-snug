/**
 * Basic Rummy, as described at https://www.pagat.com/rummy/rummy.html: draw, put down sets and runs, add to anyone's,
 * throw one away; whoever goes out scores what the others still hold. Where versions differ: you may put down several
 * melds in a turn and add to others' at any time, aces are low, and you may go out without a last discard (the first
 * three are house rules). When the pack runs out the pile is shuffled and turned over, twice at most; the next time, the
 * lowest hand scores the difference between it and each of the others, so a deal always ends.
 */
import { fullDeck, isCard } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { arrange, bySuit, extend, kindOf, meldsIn, sumOf } from './melds.ts';
import type { Config, DealSummary, Event, Move, State, View } from './types.ts';

const TURNOVERS = 2;
/** Nobody needs this many turns, but passing the same cards round and round must stop somewhere. */
const TURNS_EACH = 60;
export const handSize = (players: number): number => (players === 2 ? 10 : players <= 4 ? 7 : 6);

type Result = Step<State, Event>;
const leftOf = (s: State, seat: Seat): Seat => (seat + 1) % s.config.players;

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const none = Array<number>(config.players).fill(0);
  const dealer = rng.below(config.players);
  return deal({
    config, phase: 'dealt', dealNo: 0, dealer, turn: dealer, hands: [], stock: [], discards: [], melds: [], drawn: null,
    picked: [], melded: false, opened: [], turnovers: 0, turns: 0, out: null, last: null, scores: none, lastDeal: null, winner: null,
  }, dealer, rng);
}

function deal(from: State, dealer: Seat, rng: Rng): Result {
  const { players } = from.config;
  const pack = shuffle(fullDeck(), rng);
  const cards = handSize(players);
  const hands = Array.from({ length: players }, () => pack.splice(0, cards));
  const upcard = pack.shift()!;
  const state: State = {
    ...from, phase: 'draw', dealNo: from.dealNo + 1, dealer, turn: leftOf(from, dealer), hands, stock: pack, discards: [upcard],
    melds: [], drawn: null, picked: hands.map(() => []), melded: false, opened: hands.map(() => false), turnovers: 0, turns: 0,
    out: null, last: null,
  };
  return { state, events: [{ t: 'deal', dealNo: state.dealNo, dealer, upcard, cards }] };
}

export const dealerDue = (s: State): boolean => !['draw', 'play', 'over'].includes(s.phase);

export function dealerActs(s: State, rng: Rng): Result {
  switch (s.phase) {
    case 'turnover': {
      const top = s.discards.at(-1)!;
      const stock = shuffle(s.discards.slice(0, -1), rng);
      return { state: { ...s, phase: 'draw', stock, discards: [top], turnovers: s.turnovers + 1, last: null }, events: [{ t: 'turnover' }] };
    }
    case 'blocked':
    case 'out': return { state: { ...s, phase: 'shown', last: null }, events: [{ t: 'shown', out: s.out }] };
    case 'shown': return count(s);
    case 'dealt': {
      const top = Math.max(...s.scores);
      const leaders = s.scores.flatMap((n, seat) => (n === top ? [seat] : []));
      // Level at the top, which takes two people sharing a blocked deal: play another to settle it.
      if (top < s.config.target || leaders.length > 1) return deal(s, leftOf(s, s.dealer), rng);
      return { state: { ...s, phase: 'over', winner: leaders[0]! }, events: [{ t: 'over', seat: leaders[0]!, scores: [...s.scores] }] };
    }
    default: throw new Error('The dealer has nothing to do');
  }
}

function count(s: State): Result {
  const left = s.hands.map((h) => sumOf(h, s.config.aces));
  const lowest = Math.min(...left);
  const winners = s.out !== null ? [s.out] : left.flatMap((n, seat) => (n === lowest ? [seat] : []));
  const won = left.reduce((n, l) => n + l - (s.out !== null ? 0 : lowest), 0);
  const points = left.map((_, seat) => (winners.includes(seat) ? Math.floor(won / winners.length) : 0));
  const scores = s.scores.map((n, seat) => n + points[seat]!);
  const summary: DealSummary = { dealNo: s.dealNo, out: s.out, left, points, scores };
  return { state: { ...s, phase: 'dealt', scores: [...scores], lastDeal: summary }, events: [{ t: 'dealt-out', summary }] };
}

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (s.phase === 'draw' || s.phase === 'play' ? [s.turn] : []);

export function moves(s: State, seat: Seat): Move[] {
  if (!toAct(s).includes(seat)) return [];
  if (s.phase === 'draw') return [{ t: 'draw', from: 'pile' }, { t: 'draw', from: 'pack' }];
  const { aces, oneMeld, ownFirst } = s.config;
  const hand = s.hands[seat]!;
  const out: Move[] = [];
  if (!(oneMeld && s.melded)) {
    out.push(...meldsIn(hand, aces).sort((a, b) => sumOf(b, aces) - sumOf(a, aces)).map((cards) => ({ t: 'meld' as const, cards })));
  }
  if (!ownFirst || s.opened[seat]) {
    for (const card of hand) for (const m of s.melds) if (extend(m.cards, card, aces)) out.push({ t: 'layoff', card, meld: m.id });
  }
  // A card just taken from the pile can't go straight back, unless it is the only one left.
  for (const card of hand) if (hand.length === 1 || !(s.drawn?.from === 'pile' && s.drawn.card === card)) out.push({ t: 'discard', card });
  return out;
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  if (typeof raw === 'object' && raw !== null) {
    const given = raw as Record<string, unknown>;
    for (const offer of moves(s, seat)) {
      if (offer.t !== given.t) continue;
      if (offer.t === 'draw' && offer.from === given.from) return offer;
      if (offer.t === 'discard' && isCard(given.card) && offer.card === given.card) return offer;
      if (offer.t === 'layoff' && isCard(given.card) && offer.card === given.card && offer.meld === given.meld) return offer;
      // The cards may come in any order.
      if (offer.t === 'meld' && Array.isArray(given.cards) && given.cards.length === offer.cards.length
        && offer.cards.every((c) => (given.cards as unknown[]).includes(c))) return offer;
    }
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s: State = {
    ...before, hands: before.hands.map((h) => [...h]), stock: [...before.stock], discards: [...before.discards],
    melds: [...before.melds], picked: before.picked.map((p) => [...p]), opened: [...before.opened],
  };
  const drop = (cards: Card[]) => {
    s.hands[seat] = s.hands[seat]!.filter((c) => !cards.includes(c));
    s.picked[seat] = s.picked[seat]!.filter((c) => !cards.includes(c));
  };
  const events: Event[] = [];
  switch (move.t) {
    case 'draw': {
      const card = move.from === 'pack' ? s.stock.shift()! : s.discards.pop()!;
      s.hands[seat]!.push(card);
      s.drawn = { card, from: move.from };
      s.last = { seat, what: move.from, cards: [] };
      s.phase = 'play';
      s.melded = false;
      s.turns++;
      if (move.from === 'pack') return { state: s, events: [{ t: 'draw', seat, from: 'pack' }] };
      s.picked[seat]!.push(card);
      return { state: s, events: [{ t: 'draw', seat, from: 'pile', card }] };
    }
    case 'meld': {
      drop(move.cards);
      const kind = kindOf(move.cards);
      s.melds.push({ id: s.melds.length, kind, cards: move.cards, by: seat });
      s.melded = true;
      s.opened[seat] = true;
      s.last = { seat, what: 'table', cards: move.cards };
      events.push({ t: 'meld', seat, kind, cards: move.cards });
      break;
    }
    case 'layoff': {
      drop([move.card]);
      const old = s.melds[move.meld]!;
      s.melds[move.meld] = { ...old, cards: extend(old.cards, move.card, s.config.aces)! };
      s.last = { seat, what: 'table', cards: [move.card] };
      events.push({ t: 'layoff', seat, card: move.card, kind: old.kind, by: old.by, to: old.cards });
      break;
    }
    case 'discard': {
      drop([move.card]);
      s.discards.push(move.card);
      s.last = { seat, what: 'discard', cards: [move.card] };
      events.push({ t: 'discard', seat, card: move.card });
      break;
    }
  }
  if (s.hands[seat]!.length === 0) {
    s.phase = 'out';
    s.out = seat;
    s.drawn = null;
    events.push({ t: 'out', seat });
  } else if (move.t === 'discard') {
    s.drawn = null;
    s.turn = leftOf(s, seat);
    const nothingLeft = s.stock.length === 0 && (s.turnovers >= TURNOVERS || s.discards.length < 2);
    s.phase = nothingLeft || s.turns >= TURNS_EACH * s.config.players ? 'blocked' : s.stock.length === 0 ? 'turnover' : 'draw';
  }
  return { state: s, events };
}

// ---------------------------------------------------------------- what each player may see

export function view(s: State, seat: Seat | null): View {
  const { aces } = s.config;
  const open = s.phase === 'shown' || s.phase === 'dealt' || s.phase === 'over';
  const hand = seat === null ? [] : [...s.hands[seat]!].sort(bySuit);
  return {
    phase: s.phase, dealNo: s.dealNo, dealer: s.dealer, turn: toAct(s)[0] ?? null, target: s.config.target,
    sides: s.hands.map((_, i) => [i]), scores: [...s.scores],
    seats: s.hands.map((h, i) => ({ seat: i, side: i, cards: h.length, picked: [...s.picked[i]!], opened: s.opened[i]! })),
    pack: s.stock.length, discards: [...s.discards], melds: s.melds, last: s.last,
    shown: open ? s.hands.map((h, i) => ({ seat: i, cards: [...h].sort(bySuit), points: sumOf(h, aces) })) : null,
    out: s.out, lastDeal: s.lastDeal, winner: s.winner,
    you: seat === null ? null : {
      seat, hand, melds: arrange(hand, aces).melds, moves: moves(s, seat),
      drawn: s.turn === seat && s.drawn && hand.includes(s.drawn.card) ? s.drawn.card : null,
    },
    config: s.config,
  };
}
