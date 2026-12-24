/** Spotting the bits of a game worth a remark. Pure, and from public events only. */
import { rankOf, spoilFive, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';

const { isTrump, trumpStrength } = spoilFive;
type Event = spoilFive.Event;

export type Moment =
  | 'five-beats-jack'
  | 'tiny-trump-wins'
  | 'all-five-tricks'
  | 'bid-failed'
  | 'everyone-passed'
  | 'close-finish'
  | 'welcome-back'
  | 'game-won';

export const MOMENTS: readonly Moment[] = [
  'five-beats-jack', 'tiny-trump-wins', 'all-five-tricks', 'bid-failed', 'everyone-passed', 'close-finish', 'welcome-back', 'game-won',
];

/** A numbered trump this low winning a trick is worth a remark: red 2, 3, 4 or black 10, 9, 8, 7. */
const TINY = 4;
/** A game won by no more than one trick's worth of points is close. */
const CLOSE = 5;

/**
 * Which banter moments a batch of events (one move plus the dealer/computer steps after it) contains.
 * 'welcome-back' never comes from events: the server asks for it when someone returns.
 * A trick that started in an earlier batch is only partly seen here, so 'five-beats-jack' needs the jack played
 * in this batch. Each moment is listed at most once.
 */
export function moments(events: Event[], trumps: spoilFive.State['trumps']): Moment[] {
  const found = new Set<Moment>();
  let suit: Suit | null = trumps;
  let trick: Card[] = [];
  let lastScores: number[] | null = null;

  for (const e of events) {
    switch (e.t) {
      case 'deal':
        suit = e.turnUp ? suitOf(e.turnUp) : null;
        trick = [];
        break;
      case 'trumps':
        suit = e.suit;
        break;
      case 'all-passed':
        found.add('everyone-passed');
        break;
      case 'play':
        if (e.lead) trick = [];
        trick.push(e.card);
        break;
      case 'trick': {
        if (suit && isTrump(e.card, suit)) {
          const s = trumpStrength(e.card, suit);
          const jackSeen = trick.includes(`J${suit}` as Card);
          if (rankOf(e.card) === '5' && jackSeen) found.add('five-beats-jack');
          if (s <= TINY) found.add('tiny-trump-wins');
        }
        trick = [];
        break;
      }
      case 'dealt-out':
        if (e.summary.jink !== null) found.add('all-five-tricks');
        if (e.summary.bid && !e.summary.bid.made) found.add('bid-failed');
        lastScores = e.summary.scores;
        break;
      case 'over': {
        found.add('game-won');
        if (lastScores && lastScores.length > 1) {
          const winner = lastScores[e.side] ?? 0;
          const rest = lastScores.filter((_, side) => side !== e.side);
          if (winner - Math.max(...rest) <= CLOSE) found.add('close-finish');
        }
        break;
      }
      default:
        break;
    }
  }
  return MOMENTS.filter((m) => found.has(m));
}
