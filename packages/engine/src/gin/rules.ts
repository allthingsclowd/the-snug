/**
 * Gin Rummy for two, as described at https://www.pagat.com/rummy/ginrummy.html: ten cards, knock with ten or less, first
 * to 100. Where versions differ: 20 for gin and 10 for an undercut (a house rule makes both 25), the winner of a deal
 * deals the next, a deal is scrapped when the pack is down to two, and at the end 100 for the game (200 if the other
 * player never scored) and 20 for each deal won. The higher total then wins, as it does on paper.
 */
import { fullDeck, isCard } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { arrange, bestDefence, bySuit } from '../rummy/melds.ts';
import type { Config, DealSummary, Event, FinalSummary, MoveOffer, State, View } from './types.ts';

export const HAND = 10;
export const KNOCK = 10;
const PACK_ENDS = 2;
const GAME_BONUS = 100;
const HAND_BONUS = 20;

type Result = Step<State, Event>;
const other = (seat: Seat): Seat => 1 - seat;

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const dealer = rng.below(2);
  return deal({
    config, phase: 'dealt', dealNo: 0, dealer, turn: dealer, hands: [], stock: [], discards: [], passes: 0, drawn: null,
    picked: [[], []], away: null, shown: [], knocker: null, last: null, scores: [0, 0], handsWon: [0, 0], lastDeal: null,
    final: null, winner: null,
  }, dealer, rng);
}

function deal(from: State, dealer: Seat, rng: Rng): Result {
  const pack = shuffle(fullDeck(), rng);
  const hands = [pack.splice(0, HAND), pack.splice(0, HAND)];
  const upcard = pack.shift()!;
  const state: State = {
    ...from, phase: 'offer', dealNo: from.dealNo + 1, dealer, turn: other(dealer), hands, stock: pack, discards: [upcard],
    passes: 0, drawn: null, picked: [[], []], away: null, shown: [], knocker: null, last: null,
  };
  return { state, events: [{ t: 'deal', dealNo: state.dealNo, dealer, upcard }] };
}

export const dealerDue = (s: State): boolean => ['knocked', 'laid', 'washout', 'dealt', 'bonus'].includes(s.phase);

/** After a knock the dealer shows the other hand, counts, and deals again: one step for each, so each can be read. */
export function dealerActs(s: State, rng: Rng): Result {
  switch (s.phase) {
    case 'knocked': return s.shown[0]!.points === 0 ? count(showOther(s)) : layOff(s);
    case 'laid': return count(s);
    case 'washout': return deal(s, s.dealer, rng);
    case 'dealt': return Math.max(...s.scores) >= s.config.target ? bonuses(s) : deal(s, s.lastDeal!.winner, rng);
    case 'bonus': {
      const winner = s.winner!;
      return { state: { ...s, phase: 'over' }, events: [{ t: 'over', seat: winner, scores: [...s.scores] }] };
    }
    default: throw new Error('The dealer has nothing to do');
  }
}

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (['offer', 'draw', 'discard'].includes(s.phase) ? [s.turn] : []);

export function moves(s: State, seat: Seat): MoveOffer[] {
  if (!toAct(s).includes(seat)) return [];
  if (s.phase === 'offer') return [{ t: 'draw', from: 'pile' }, { t: 'pass' }];
  if (s.phase === 'draw') return s.passes === 2 ? [{ t: 'draw', from: 'pack' }] : [{ t: 'draw', from: 'pile' }, { t: 'draw', from: 'pack' }];
  const hand = s.hands[seat]!;
  // A card just taken from the pile can't go straight back.
  const spare = hand.filter((c) => !(s.drawn?.from === 'pile' && s.drawn.card === c));
  const knocks = spare.map((card) => ({ t: 'knock' as const, card, points: arrange(hand.filter((c) => c !== card)).points }))
    .filter((k) => k.points <= KNOCK).sort((a, b) => a.points - b.points);
  return [...knocks, ...spare.map((card) => ({ t: 'discard' as const, card }))];
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): MoveOffer {
  if (typeof raw === 'object' && raw !== null) {
    const given = raw as Record<string, unknown>;
    for (const offer of moves(s, seat)) {
      if (offer.t !== given.t) continue;
      if (offer.t === 'pass' || (offer.t === 'draw' && offer.from === given.from)) return offer;
      if ((offer.t === 'discard' || offer.t === 'knock') && isCard(given.card) && offer.card === given.card) return offer;
    }
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s: State = {
    ...before, hands: before.hands.map((h) => [...h]), stock: [...before.stock], discards: [...before.discards],
    picked: before.picked.map((p) => [...p]),
  };
  const hand = s.hands[seat]!;
  switch (move.t) {
    case 'pass': {
      s.passes++;
      s.last = { seat, what: 'pass' };
      s.turn = other(seat);
      if (s.passes === 2) s.phase = 'draw';
      return { state: s, events: [{ t: 'pass', seat }] };
    }
    case 'draw': {
      const card = move.from === 'pack' ? s.stock.shift()! : s.discards.pop()!;
      hand.push(card);
      s.passes = 0;
      s.drawn = { card, from: move.from };
      s.last = { seat, what: move.from };
      s.phase = 'discard';
      if (move.from === 'pack') return { state: s, events: [{ t: 'draw', seat, from: 'pack' }] };
      s.picked[seat]!.push(card);
      return { state: s, events: [{ t: 'draw', seat, from: 'pile', card }] };
    }
    case 'discard': {
      throwAway(s, seat, move.card);
      s.discards.push(move.card);
      s.last = { seat, what: 'discard' };
      s.turn = other(seat);
      s.phase = s.stock.length <= PACK_ENDS ? 'washout' : 'draw';
      const events: Event[] = [{ t: 'discard', seat, card: move.card }];
      if (s.phase === 'washout') events.push({ t: 'washout' });
      return { state: s, events };
    }
    case 'knock': {
      throwAway(s, seat, move.card);
      s.away = move.card;
      s.knocker = seat;
      s.last = null;
      s.phase = 'knocked';
      const best = arrange(s.hands[seat]!);
      s.shown = [{ seat, melds: best.melds.map((cards) => ({ cards, added: [] })), dead: best.dead, points: best.points }];
      return { state: s, events: [{ t: 'knock', seat, points: best.points }] };
    }
  }
}

function throwAway(s: State, seat: Seat, card: Card): void {
  s.hands[seat] = s.hands[seat]!.filter((c) => c !== card);
  s.picked[seat] = s.picked[seat]!.filter((c) => c !== card);
  s.drawn = null;
}

// ---------------------------------------------------------------- after a knock

/** Against gin nothing may be laid off: the other hand is only counted. */
function showOther(s: State): State {
  const seat = other(s.knocker!);
  const best = arrange(s.hands[seat]!);
  return { ...s, shown: [s.shown[0]!, { seat, melds: best.melds.map((cards) => ({ cards, added: [] })), dead: best.dead, points: best.points }] };
}

function layOff(s: State): Result {
  const seat = other(s.knocker!);
  const knocked = s.shown[0]!;
  const best = bestDefence(s.hands[seat]!, knocked.melds.map((m) => m.cards));
  const melds = knocked.melds.map((_, i) => ({ cards: best.table[i]!, added: best.onto.filter((o) => o.meld === i).map((o) => o.card) }));
  const shown = [{ ...knocked, melds }, { seat, melds: best.melds.map((cards) => ({ cards, added: [] })), dead: best.dead, points: best.points }];
  return {
    state: { ...s, phase: 'laid', shown },
    events: [{ t: 'laid', seat, knocker: s.knocker!, cards: best.onto.map((o) => o.card), points: best.points }],
  };
}

function count(s: State): Result {
  const knocker = s.knocker!;
  const mine = s.shown[0]!.points;
  const theirs = s.shown[1]!.points;
  const gin = mine === 0;
  const undercut = !gin && theirs <= mine;
  const winner = undercut ? other(knocker) : knocker;
  const bonus = gin ? s.config.gin : undercut ? s.config.undercut : 0;
  const points = Math.abs(theirs - mine) + bonus;
  const scores = s.scores.map((n, seat) => n + (seat === winner ? points : 0));
  const summary: DealSummary = {
    dealNo: s.dealNo, knocker, gin, undercut, winner, left: knocker === 0 ? [mine, theirs] : [theirs, mine], bonus, points, scores,
  };
  return {
    state: { ...s, phase: 'dealt', scores: [...scores], handsWon: s.handsWon.map((n, seat) => n + (seat === winner ? 1 : 0)), lastDeal: summary },
    events: [{ t: 'dealt-out', summary }],
  };
}

function bonuses(s: State): Result {
  const first = s.scores.findIndex((n) => n >= s.config.target);
  const points = [...s.scores];
  const handBonus = s.handsWon.map((n) => n * HAND_BONUS);
  const gameBonus = [0, 1].map((seat) => (seat !== first ? 0 : points[other(first)] === 0 ? GAME_BONUS * 2 : GAME_BONUS));
  const totals = points.map((n, seat) => n + handBonus[seat]! + gameBonus[seat]!);
  const winner = totals[other(first)]! > totals[first]! ? other(first) : first;
  const summary: FinalSummary = { points, handsWon: [...s.handsWon], handBonus, gameBonus, totals };
  return { state: { ...s, phase: 'bonus', scores: [...totals], final: summary, winner }, events: [{ t: 'bonus', summary }] };
}

// ---------------------------------------------------------------- what each player may see

export function view(s: State, seat: Seat | null): View {
  let you: View['you'] = null;
  if (seat !== null) {
    const hand = [...s.hands[seat]!].sort(bySuit);
    const best = arrange(hand);
    const mine = moves(s, seat);
    const throwable = mine.flatMap((m) => (m.t === 'discard' ? [m.card] : []));
    you = {
      seat, hand, melds: best.melds, moves: mine,
      deadwood: throwable.length ? Math.min(...throwable.map((c) => arrange(hand.filter((h) => h !== c)).points)) : best.points,
      drawn: s.turn === seat ? s.drawn?.card ?? null : null,
    };
  }
  return {
    phase: s.phase, dealNo: s.dealNo, dealer: s.dealer, turn: toAct(s)[0] ?? null, target: s.config.target,
    sides: [[0], [1]], scores: [...s.scores],
    seats: s.hands.map((h, i) => ({ seat: i, side: i, cards: h.length, picked: [...s.picked[i]!] })),
    pack: s.stock.length, discards: [...s.discards], shown: s.shown, knocker: s.knocker, last: s.last,
    handsWon: [...s.handsWon], lastDeal: s.lastDeal, final: s.final,
    winner: s.phase === 'over' ? s.winner : null,
    you, config: s.config,
  };
}

