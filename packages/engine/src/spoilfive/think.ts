/**
 * Computer players for the Twenty-Five family.
 *
 * A computer player gets exactly what a person in that seat would see. It imagines many ways the hidden cards could be
 * shared out, keeping to what everyone has shown so far, plays each one through quickly, and picks the move that turns
 * out best on average.
 */
import { fullDeck, rankOf, suitOf, SUITS } from '../cards.ts';
import type { Card, Suit } from '../cards.ts';
import type { BotLevel, Seat } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { beats, isTrump, mayHoldBack, plainStrength, playable, trumpStrength } from './ranking.ts';
import { HAND } from './rules.ts';
import type { Bid, Move, MoveOffer, Play, View } from './types.ts';

/** How many imagined deals to play through for each decision. */
const DEALS: Record<BotLevel, number> = { gentle: 8, sharp: 90 };

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you;
  if (!you || you.moves.length === 0) throw new Error('No move to choose');
  switch (view.phase) {
    case 'bid': return chooseBid(view, you.moves, level, rng);
    case 'kitty': return chooseThrow(view);
    case 'trumps': return { t: 'trumps', suit: view.auction && you.hand.length > 0 ? bestSuit(you.hand).suit : 'S' };
    default: return choosePlay(view, you.moves, level, rng);
  }
}

// ---------------------------------------------------------------- how good is a hand?

/** Rough tricks a card is worth, for sorting cards and choosing trumps. The careful sums are done by playing deals out. */
function worth(card: Card, trumps: Suit): number {
  if (isTrump(card, trumps)) {
    const s = trumpStrength(card, trumps);
    if (s === 100) return 1;
    if (s === 99) return 0.92;
    if (s === 98) return 0.82;
    if (s === 97) return 0.72;
    if (s >= 95) return 0.62;
    return 0.42 + s / 60;
  }
  const rank = rankOf(card);
  return rank === 'K' ? 0.32 : rank === 'Q' ? 0.18 : rank === 'J' ? 0.1 : plainStrength(card) / 400;
}

const byWorth = (cards: readonly Card[], trumps: Suit): Card[] => [...cards].sort((a, b) => worth(b, trumps) - worth(a, trumps));

function bestSuit(cards: readonly Card[]): { suit: Suit; keep: Card[]; value: number } {
  const options = SUITS.map((suit) => {
    const keep = byWorth(cards, suit).slice(0, HAND);
    return { suit, keep, value: keep.reduce((sum, c) => sum + worth(c, suit), 0) };
  });
  return options.reduce((a, b) => (b.value > a.value ? b : a));
}

function chooseThrow(view: View): Move {
  const hand = view.you!.hand;
  const keep = view.trumps ? byWorth(hand, view.trumps).slice(0, HAND) : bestSuit(hand).keep;
  return { t: 'throw', cards: hand.filter((c) => !keep.includes(c)) };
}

// ---------------------------------------------------------------- imagining the hidden cards

interface Imagined { hands: Card[][]; leader: Seat; trick: Play[]; trumps: Suit; taken: number[]; best: { side: number; strength: number } | null }

/** What each player has shown they don't hold, by not following when they would have had to. */
function shown(view: View): { suits: Set<Suit>[]; lowTrumps: boolean[] } {
  const suits = view.seats.map(() => new Set<Suit>());
  /** True once someone failed to play a trump they couldn't have held back. */
  const lowTrumps = view.seats.map(() => false);
  const trumps = view.trumps!;
  const tricks = [...view.tricks.map((t) => t.plays), ...(view.trickWinner === null ? [view.trick] : [])];
  for (const plays of tricks) {
    const led = plays[0]?.card;
    if (!led) continue;
    for (const { seat, card } of plays.slice(1)) {
      if (isTrump(card, trumps)) continue;
      if (isTrump(led, trumps)) lowTrumps[seat] = true;
      else if (suitOf(card) !== suitOf(led)) suits[seat]!.add(suitOf(led));
    }
  }
  return { suits, lowTrumps };
}

function imagine(view: View, rng: Rng, known: ReturnType<typeof shown>): Card[][] {
  const you = view.you!;
  const trumps = view.trumps!;
  const gone = new Set<Card>([...you.hand, ...you.thrown]);
  for (const t of view.tricks) for (const p of t.plays) gone.add(p.card);
  for (const p of view.trick) gone.add(p.card);
  const hands: Card[][] = view.seats.map(() => []);
  hands[you.seat] = [...you.hand];
  if (view.turnUp) {
    // Everyone saw where the turned-up card went.
    if (view.robber !== null && view.robber !== you.seat && !gone.has(view.turnUp)) hands[view.robber]!.push(view.turnUp);
    gone.add(view.turnUp);
  }
  const loose = shuffle(fullDeck().filter((c) => !gone.has(c)), rng);
  // Fill the most restricted hands first, so the restrictions can nearly always be met.
  const order = view.seats.map((s) => s.seat).filter((s) => s !== you.seat)
    .sort((a, b) => known.suits[b]!.size + Number(known.lowTrumps[b]) - known.suits[a]!.size - Number(known.lowTrumps[a]));
  for (const seat of order) {
    const need = view.seats[seat]!.cards - hands[seat]!.length;
    const fits = (c: Card) => (isTrump(c, trumps)
      ? !known.lowTrumps[seat] || trumpStrength(c, trumps) >= 98
      : !known.suits[seat]!.has(suitOf(c)));
    for (let i = 0; i < need; i++) {
      const at = loose.findIndex(fits);
      hands[seat]!.push(...loose.splice(at < 0 ? 0 : at, 1));
    }
  }
  return hands;
}

// ---------------------------------------------------------------- playing an imagined deal through

/** Plays the rest of a deal with simple good sense for every seat. */
function playOut(view: View, d: Imagined): Imagined {
  const n = view.seats.length;
  let trick = d.trick;
  let turn = trick.length ? (trick.at(-1)!.seat + 1) % n : d.leader;
  while (trick.length > 0 || d.hands[turn]!.length > 0) {
    while (trick.length < n) {
      const card = sensible(view, d, trick, turn);
      const hand = d.hands[turn]!;
      hand.splice(hand.indexOf(card), 1);
      trick.push({ seat: turn, card });
      turn = (turn + 1) % n;
    }
    turn = take(view, d, trick);
    trick = [];
  }
  return d;
}

function take(view: View, d: Imagined, trick: Play[]): Seat {
  const won = trick.reduce((best, p) => (beats(p.card, best.card, d.trumps) ? p : best));
  const side = view.seats[won.seat]!.side;
  d.taken[side]!++;
  if (isTrump(won.card, d.trumps)) {
    const strength = trumpStrength(won.card, d.trumps);
    if (!d.best || strength > d.best.strength) d.best = { side, strength };
  }
  return won.seat;
}

function sensible(view: View, d: Imagined, trick: Play[], seat: Seat): Card {
  const led = trick[0]?.card ?? null;
  const options = playable(d.hands[seat]!, led, d.trumps);
  const cheap = (cards: Card[]) => cards.reduce((a, b) => (worth(b, d.trumps) < worth(a, d.trumps) ? b : a));
  if (!led) {
    // Lead the strongest card when it is likely to win, otherwise something nobody will miss.
    const top = options.reduce((a, b) => (worth(b, d.trumps) > worth(a, d.trumps) ? b : a));
    return worth(top, d.trumps) >= 0.6 || options.length <= 2 ? top : cheap(options);
  }
  const best = trick.reduce((b, p) => (beats(p.card, b.card, d.trumps) ? p : b));
  const winners = options.filter((c) => beats(c, best.card, d.trumps));
  const partnerWinning = view.seats[best.seat]!.side === view.seats[seat]!.side;
  const last = trick.length === view.seats.length - 1;
  if (winners.length === 0 || (partnerWinning && (last || worth(best.card, d.trumps) > 0.7))) return cheap(options);
  return last ? cheap(winners) : winners.reduce((a, b) => (worth(b, d.trumps) > worth(a, d.trumps) ? b : a));
}

/** How pleased side `me` would be with the end of an imagined deal. */
function pleased(view: View, d: Imagined, me: number): number {
  const points = d.taken.map((n) => n * 5);
  if (d.best && view.bonus) points[d.best.side]! += view.bonus;
  if (view.auction && view.high) {
    const side = view.seats[view.high.seat]!.side;
    const { amount } = view.high;
    const made = amount === 60 ? d.taken[side] === HAND : points[side]! >= amount;
    points[side] = !made ? -amount : amount === 60 ? 60 : view.config.auction!.capAtBid ? Math.min(amount, points[side]!) : points[side]!;
  }
  const after = view.scores.map((s, i) => s + points[i]!);
  const rivals = after.filter((_, i) => i !== me);
  const top = Math.max(...rivals);
  let score = points[me]! - 0.6 * (rivals.reduce((a, b) => a + b, 0) - view.scores.reduce((a, b, i) => a + (i === me ? 0 : b), 0)) / rivals.length;
  if (after[me]! >= view.target) score += 45;
  if (top >= view.target) score -= 40;
  return score;
}

// ---------------------------------------------------------------- choosing

function choosePlay(view: View, offers: MoveOffer[], level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  const trumps = view.trumps!;
  // Robbing swaps the weakest card for a trump, which is all but always right.
  const robs = offers.filter((m) => m.t === 'rob');
  if (robs.length) {
    const weakest = byWorth(you.hand, trumps).at(-1)!;
    if (worth(view.turnUp!, trumps) > worth(weakest, trumps)) return { t: 'rob', discard: weakest };
    if (offers.some((m) => m.t === 'keep')) return { t: 'keep' };
  }
  const plays = offers.filter((m) => m.t === 'play');
  if (plays.length === 1) return plays[0]!;

  const side = view.seats[you.seat]!.side;
  const known = shown(view);
  const totals = plays.map(() => 0);
  const already = view.sides.map(() => 0);
  let bestSoFar: Imagined['best'] = null;
  for (const t of view.tricks) {
    already[view.seats[t.winner]!.side]!++;
    for (const p of t.plays) {
      if (!isTrump(p.card, trumps)) continue;
      const strength = trumpStrength(p.card, trumps);
      if (!bestSoFar || strength > bestSoFar.strength) bestSoFar = { side: view.seats[p.seat]!.side, strength };
    }
  }
  const onTable = view.trickWinner === null ? view.trick : [];
  for (let i = 0; i < DEALS[level]; i++) {
    const hands = imagine(view, rng, known);
    plays.forEach((move, at) => {
      const d: Imagined = {
        hands: hands.map((h) => [...h]), leader: you.seat, trumps, trick: [...onTable], taken: [...already], best: bestSoFar,
      };
      const mine = d.hands[you.seat]!;
      mine.splice(mine.indexOf(move.card), 1);
      d.trick.push({ seat: you.seat, card: move.card });
      totals[at]! += pleased(view, playOut(view, d), side);
    });
  }
  // Between equals, spend the card that matters least.
  const ranked = plays.map((move, i) => ({ move, score: totals[i]! / DEALS[level] - worth(move.card, trumps) * 0.4 }))
    .sort((a, b) => b.score - a.score);
  // A gentle player sometimes takes the second-best idea, as people do.
  if (level === 'gentle' && ranked.length > 1 && rng.below(4) === 0) return ranked[1]!.move;
  return ranked[0]!.move;
}

function chooseBid(view: View, offers: MoveOffer[], level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  const side = view.seats[you.seat]!.side;
  const amounts = offers.filter((m) => m.t === 'bid' || m.t === 'take');
  const canPass = offers.some((m) => m.t === 'pass');
  if (amounts.length === 0) return { t: 'pass' };

  const named = view.config.auction!.trumpsFirst ? bestSuit(you.hand).suit : null;
  const deals = level === 'sharp' ? 70 : 24;
  const points: number[] = [];
  const all: boolean[] = [];
  for (let i = 0; i < deals; i++) {
    const loose = shuffle(fullDeck().filter((c) => !you.hand.includes(c)), rng);
    const ten = [...you.hand, ...loose.splice(0, HAND)];
    const suit = named ?? bestSuit(ten).suit;
    const keep = byWorth(ten, suit).slice(0, HAND);
    const d: Imagined = {
      hands: view.seats.map((s) => (s.seat === you.seat ? keep : loose.splice(0, HAND))),
      leader: (view.dealer + 1) % view.seats.length, trumps: suit, trick: [], taken: view.sides.map(() => 0), best: null,
    };
    playOut(view, d);
    points.push(d.taken[side]! * 5 + (d.best?.side === side ? view.bonus : 0));
    all.push(d.taken[side] === HAND);
  }
  const value = (amount: Bid): number => {
    let sum = 0;
    points.forEach((p, i) => { sum += amount === 60 ? (all[i] ? 60 : -60) : p >= amount ? p : -amount; });
    return sum / deals;
  };
  const best = amounts.map((move) => ({ move, value: value(move.amount) })).reduce((a, b) => (b.value > a.value ? b : a));
  // Without the bid you still pick up a few points, so bidding has to beat that.
  const nerve = level === 'sharp' ? 4 : 6;
  if (best.value > nerve || !canPass) return best.move;
  return { t: 'pass' };
}

/** Exposed for tests: the sums above rely on it. */
export const internals = { worth, shown, imagine, mayHoldBack };
