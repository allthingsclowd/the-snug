/** Card sense for the computer players of both games. Everything here works from what one player can see. */
import { fullDeck, rankOf, suitOf } from '../cards.ts';
import type { Card } from '../cards.ts';
import type { Rng } from '../rng.ts';
import { arrange, pointsOf, rankNo } from './melds.ts';
import type { Aces } from './melds.ts';

export const unseenFrom = (seen: Iterable<Card>): Card[] => {
  const known = new Set(seen);
  return fullDeck().filter((c) => !known.has(c));
};

/** Points left after adding a card and throwing away the worst loose one. */
export function afterThrow(cards: readonly Card[], aces: Aces, keep?: Card): number {
  const { dead, points } = arrange(cards, aces);
  const loose = dead.filter((c) => c !== keep).map((c) => pointsOf(c, aces));
  return points - (loose.length ? Math.max(...loose) : 0);
}

const near = (a: Card, b: Card) => suitOf(a) === suitOf(b) && Math.abs(rankNo(a) - rankNo(b)) <= 2;

/** How likely a thrown card is to suit somebody else: the ways it could still fill a set or run with cards nobody has shown. */
export function danger(card: Card, unseen: ReadonlySet<Card>, picked: readonly Card[]): number {
  const same = [...unseen].filter((c) => rankOf(c) === rankOf(card)).length;
  let ways = (same * (same - 1)) / 2;
  const n = rankNo(card);
  const has = (k: number) => [...unseen].some((c) => suitOf(c) === suitOf(card) && rankNo(c) === k);
  for (const [a, b] of [[n - 2, n - 1], [n - 1, n + 1], [n + 1, n + 2]] as const) if (has(a) && has(b)) ways++;
  // Someone who picked up a card is probably collecting around it.
  return ways + 4 * picked.filter((c) => rankOf(c) === rankOf(card) || near(c, card)).length;
}

/** The average points left after one more draw: low when many different cards would help. */
export function outlook(hand: readonly Card[], unseen: readonly Card[], aces: Aces): number {
  const now = arrange(hand, aces).points;
  let total = 0;
  for (const c of unseen) {
    // A card far from everything held can't help, except by being smaller than something loose.
    const helps = hand.filter((h) => rankOf(h) === rankOf(c) || near(h, c) || (aces === 'both' && suitOf(h) === suitOf(c))).length >= 2;
    total += helps ? Math.min(now, afterThrow([...hand, c], aces)) : now;
  }
  return unseen.length ? total / unseen.length : now;
}

/** The card to throw: the one that leaves the best hand, with an eye to what it gives away. */
export function worstCard(hand: readonly Card[], choices: readonly Card[], seen: Iterable<Card>, picked: readonly Card[], aces: Aces): Card {
  const unseen = unseenFrom(seen);
  const set = new Set(unseen);
  let best = choices[0]!;
  let least = Infinity;
  for (const c of choices) {
    const rest = hand.filter((h) => h !== c);
    const cost = arrange(rest, aces).points * 0.35 + outlook(rest, unseen, aces) * 1.4 + danger(c, set, picked) * 0.1;
    if (cost < least) { least = cost; best = c; }
  }
  return best;
}

/** How a friendly player throws: a high card with nothing near it, from memory of their own hand alone. Sometimes the second choice. */
export function easyThrow(hand: readonly Card[], loose: readonly Card[], aces: Aces, rng: Rng): Card {
  const friends = (c: Card) => hand.filter((h) => h !== c && (rankOf(h) === rankOf(c) || near(h, c))).length;
  const cost = (c: Card) => pointsOf(c, aces) - 5 * friends(c);
  const order = [...loose].sort((a, b) => cost(b) - cost(a));
  return order[order.length > 1 && rng.below(4) === 0 ? 1 : 0]!;
}
