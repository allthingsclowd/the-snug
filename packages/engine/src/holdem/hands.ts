/**
 * What beats what in poker. `score` takes from five to seven cards and gives one number: the bigger the better, and
 * equal exactly when the hands tie. Suits never break a tie.
 */
import { SUITS, rankOf, suitOf } from '../cards.ts';
import type { Card } from '../cards.ts';

const ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];

/** A card as a number from 0 to 51, so thousands of hands can be compared in a moment. */
export const code = (card: Card): number => ORDER.indexOf(rankOf(card)) * 4 + SUITS.indexOf(suitOf(card));
/** 0 for a two, up to 12 for an ace. */
export const height = (card: Card): number => ORDER.indexOf(rankOf(card));

const top = (mask: number): number => 31 - Math.clz32(mask);

/** The top card of a straight in these ranks, or -1. Ace, two, three, four, five counts as five high. */
function straight(ranks: number): number {
  const run = ranks & (ranks << 1) & (ranks << 2) & (ranks << 3) & (ranks << 4);
  if (run) return top(run);
  return (ranks & 0b1000000001111) === 0b1000000001111 ? 3 : -1;
}

/** The kind of hand, then up to five ranks that decide between two of that kind, four bits each. */
function pack(kind: number, ranks: readonly number[]): number {
  let n = kind;
  for (let i = 0; i < 5; i++) n = n * 16 + (ranks[i] ?? 0);
  return n;
}

/** The highest `n` ranks in the mask, leaving out any in `not`. */
function highest(mask: number, n: number, not = 0): number[] {
  const out: number[] = [];
  let left = mask & ~not;
  while (left && out.length < n) {
    const r = top(left);
    out.push(r);
    left ^= 1 << r;
  }
  return out;
}

export function scoreCodes(cards: readonly number[]): number {
  // `twos` holds the ranks seen at least twice, and so on.
  let ones = 0;
  let twos = 0;
  let threes = 0;
  let fours = 0;
  const suits = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  for (const c of cards) {
    const bit = 1 << (c >> 2);
    fours |= threes & bit;
    threes |= twos & bit;
    twos |= ones & bit;
    ones |= bit;
    suits[c & 3]! |= bit;
    counts[c & 3]!++;
  }
  const flush = counts.findIndex((n) => n >= 5);
  if (flush >= 0) {
    const high = straight(suits[flush]!);
    if (high >= 0) return pack(8, [high]);
  }
  if (fours) {
    const four = top(fours);
    return pack(7, [four, ...highest(ones, 1, 1 << four)]);
  }
  if (threes) {
    const three = top(threes);
    const pair = twos & ~(1 << three);
    if (pair) return pack(6, [three, top(pair)]);
  }
  if (flush >= 0) return pack(5, highest(suits[flush]!, 5));
  const high = straight(ones);
  if (high >= 0) return pack(4, [high]);
  if (threes) {
    const three = top(threes);
    return pack(3, [three, ...highest(ones, 2, 1 << three)]);
  }
  if (twos) {
    const pairs = highest(twos, 2);
    if (pairs.length === 2) return pack(2, [...pairs, ...highest(ones, 1, (1 << pairs[0]!) | (1 << pairs[1]!))]);
    return pack(1, [...pairs, ...highest(ones, 3, 1 << pairs[0]!)]);
  }
  return pack(0, highest(ones, 5));
}

export const score = (cards: readonly Card[]): number => scoreCodes(cards.map(code));

/** The five cards that make the hand, best first. */
export function bestFive(cards: readonly Card[]): Card[] {
  const want = score(cards);
  const byHeight = [...cards].sort((a, b) => height(b) - height(a));
  const pick = (from: number, five: Card[]): Card[] | null => {
    if (five.length === 5) return score(five) === want ? five : null;
    for (let i = from; i < byHeight.length; i++) {
      const found = pick(i + 1, [...five, byHeight[i]!]);
      if (found) return found;
    }
    return null;
  };
  return pick(0, [])!;
}

export const kindOf = (n: number): number => Math.floor(n / 16 ** 5);
const ranksOf = (n: number): number[] => [4, 3, 2, 1, 0].map((i) => Math.floor(n / 16 ** i) % 16);

const one = (r: number): string => NAMES[r]!;
const many = (r: number): string => (r === 4 ? 'sixes' : `${NAMES[r]!}s`);
const a = (r: number): string => (r === 12 || r === 6 ? `an ${one(r)}` : `a ${one(r)}`);

/** Plain words for a hand: "two pairs, kings and nines". */
export function handName(n: number): string {
  const [x, y] = ranksOf(n) as [number, number];
  switch (kindOf(n)) {
    case 8: return x === 12 ? 'a royal flush' : `a straight flush, ${one(x)} high`;
    case 7: return `four ${many(x)}`;
    case 6: return `a full house, ${many(x)} and ${many(y)}`;
    case 5: return `a flush, ${one(x)} high`;
    case 4: return `a straight, ${one(x)} high`;
    case 3: return `three ${many(x)}`;
    case 2: return `two pairs, ${many(x)} and ${many(y)}`;
    case 1: return `a pair of ${many(x)}`;
    default: return `${one(x)} high`;
  }
}

/** The card that decides between two hands with the same name: "a queen". Null when the names differ or they tie. */
export function decider(winner: number, loser: number): string | null {
  if (winner === loser || handName(winner) !== handName(loser)) return null;
  const w = ranksOf(winner);
  const l = ranksOf(loser);
  const at = w.findIndex((r, i) => r !== l[i]);
  return a(w[at]!);
}
