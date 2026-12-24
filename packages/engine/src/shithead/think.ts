/** Computer players: get rid of low cards early, keep twos and tens for trouble, and never look where a person couldn't. */
import { rankOf } from '../cards.ts';
import type { Card, Rank } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { height } from './rules.ts';
import type { Config, Move, View } from './types.ts';

type Play = Extract<Move, { t: 'play' }>;

/** How much a card is worth keeping for the end. */
function worth(rank: Rank, config: Config): number {
  if (rank === '10') return 30;
  if (rank === '2') return 28;
  if (rank === '8' && config.eightsClear) return 24;
  // With the house rule a seven gets you out of nothing but troubles the next player.
  return height(rank);
}

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you;
  if (!you || !you.moves.length) throw new Error('No move to choose');
  const { config } = view;
  const value = (c: Card) => worth(rankOf(c), config);

  if (view.phase === 'swap') {
    // The best cards go on the table: they are played last, when there is nothing left to draw.
    const best = [...you.hand].sort((a, b) => value(b) - value(a))[0]!;
    const worst = [...view.seats[you.seat]!.up].sort((a, b) => value(a) - value(b))[0]!;
    // A gentle player only bothers for a big improvement.
    return value(best) - value(worst) > (level === 'sharp' ? 0 : 5) ? { t: 'swap', give: best, take: worst } : { t: 'ready' };
  }

  const blinds = you.moves.filter((m) => m.t === 'blind');
  if (blinds.length) return blinds[rng.below(blinds.length)]!;

  const plays = you.moves.filter((m): m is Play => m.t === 'play');
  if (!plays.length) {
    // Nothing fits. Playing from the table, give up the face-up card least worth having there.
    const takes = you.moves.filter((m) => m.t === 'take');
    return takes.reduce((a, b) => (worth((b.with ?? '3') as Rank, config) < worth((a.with ?? '3') as Rank, config) ? b : a));
  }
  // A careless play now and then, and even a sharp player varies it at the end: two who never did could go round for ever.
  if (rng.below(4) === 0 && (level === 'gentle' || (!view.stock && rng.below(3) === 0))) return plays[rng.below(plays.length)]!;

  const onTop = view.pile.length ? rankOf(view.pile[view.pile.length - 1]!) : null;
  let run = 0;
  for (let i = view.pile.length - 1; i >= 0 && rankOf(view.pile[i]!) === onTop; i--) run++;
  const early = view.stock > 0;
  const score = (m: Play): number => {
    const four = m.count + (m.rank === onTop ? run : 0) >= 4;
    // Clearing the pile gives another go, and keeps a big pile out of your own hand.
    if (four) return 60 + view.pile.length;
    const cost = worth(m.rank, config);
    if (m.rank === '10') return level === 'sharp' && view.pile.length >= 8 ? 5 : -cost;
    // Special cards go one at a time. Of ordinary ones, all together, except that good ones are worth spreading out.
    const several = cost >= 20 ? -8 * (m.count - 1) : early && cost >= height('Q') ? -2 * (m.count - 1) : 3 * (m.count - 1);
    return several - cost;
  };
  return plays.reduce((a, b) => (score(b) > score(a) ? b : a));
}
