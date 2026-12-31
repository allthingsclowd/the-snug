/** How three cards rank at brag. Suits never matter between hands, so two hands can tie. */
import { RANKS, rankName, rankOf, suitOf } from '../cards.ts';
import type { Card, Rank } from '../cards.ts';

/** Worst to best. */
const KINDS = ['high', 'pair', 'flush', 'run', 'running-flush', 'three'] as const;
export type Kind = (typeof KINDS)[number];

const ACE = 14;
/** 2 up to 14: aces are high. */
const height = (card: Card): number => (rankOf(card) === 'A' ? ACE : RANKS.indexOf(rankOf(card)) + 1);
const rankAt = (h: number): Rank => (h === ACE ? 'A' : RANKS[h - 1]!);
/** Ace, two, three is the best run, and three threes the best three of a kind: better than an ace could make them. */
const TOP = ACE + 1;

interface Hand { kind: Kind; /** What settles it between two hands of a kind, most important first. */ by: number[] }

function read(cards: readonly Card[]): Hand {
  const [a, b, c] = cards.map(height).sort((x, y) => y - x) as [number, number, number];
  if (a === b && b === c) return { kind: 'three', by: [a === 3 ? TOP : a] };
  const flush = new Set(cards.map(suitOf)).size === 1;
  const low = a === ACE && b === 3 && c === 2;
  if (low || (a - b === 1 && b - c === 1)) return { kind: flush ? 'running-flush' : 'run', by: [low ? TOP : a] };
  if (flush) return { kind: 'flush', by: [a, b, c] };
  if (a === b) return { kind: 'pair', by: [a, c] };
  if (b === c) return { kind: 'pair', by: [b, a] };
  return { kind: 'high', by: [a, b, c] };
}

export const kindOf = (cards: readonly Card[]): Kind => read(cards).kind;

/** Higher is better, and the same is a tie. */
export function score(cards: readonly Card[]): number {
  const { kind, by } = read(cards);
  return [KINDS.indexOf(kind), ...by, 0, 0].slice(0, 4).reduce((sum, n) => sum * 16 + n, 0);
}

const several = (rank: Rank): string => `${rankName(rank)}${rank === '6' ? 'es' : 's'}`;

/** "a pair of sixes", "a run, nine to jack", "king high". */
export function handName(cards: readonly Card[]): string {
  const { kind, by } = read(cards);
  const top = by[0]!;
  switch (kind) {
    case 'three': return `three ${several(rankOf(cards[0]!))}`;
    case 'running-flush':
    case 'run': return `a ${kind === 'run' ? 'run' : 'running flush'}, ${top === TOP ? 'ace to three' : `${rankName(rankAt(top - 2))} to ${rankName(rankAt(top))}`}`;
    case 'flush': return `a flush, ${rankName(rankAt(top))} high`;
    case 'pair': return `a pair of ${several(rankAt(top))}`;
    case 'high': return `${rankName(rankAt(top))} high`;
  }
}
