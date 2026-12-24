/** Plain facts for Rummy. A card drawn from the pack is never named. */
import type { Seat, rummy } from '@snug/engine';
import type { Words } from '../games.ts';
import { capitalise, count, list, the } from '../words.ts';
import type { Names } from '../words.ts';
import { endings, meldWords, onTable, people } from './rummy-words.ts';

function fact(event: rummy.Event, viewer: Seat | null, names: Names): string | null {
  const { me, Who, who } = people(viewer, names);
  switch (event.t) {
    case 'deal': return `Deal ${event.dealNo}: ${who(event.dealer)} dealt ${count(event.cards, 'card')} each. ${capitalise(the(event.upcard))} is turned up.`;
    case 'draw': return event.from === 'pack' ? `${Who(event.seat)} took a card from the pack.` : `${Who(event.seat)} took ${the(event.card)}.`;
    case 'meld': return `${Who(event.seat)} put down ${meldWords(event.cards, event.kind)}.`;
    case 'layoff': return `${Who(event.seat)} added ${the(event.card)} to ${onTable(event.to, event.kind)}.`;
    case 'discard': return `${Who(event.seat)} threw away ${the(event.card)}.`;
    case 'turnover': return 'The pack has run out, so the pile is shuffled and turned over.';
    case 'out': return `${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} no cards left, and ${me(event.seat) ? 'win' : 'wins'} the deal!`;
    case 'shown': return event.out === null
      ? 'The pack has run out for the last time. The lowest hand wins the deal.'
      : `Now count what everyone else still holds.`;
    case 'dealt-out': {
      const { points, left, out } = event.summary;
      const winners = points.flatMap((n, seat) => (n > 0 ? [seat] : []));
      if (!winners.length) return 'All the hands are level, so nobody scores.';
      const each = points[winners[0]!]!;
      if (winners.length > 1) return `${list(winners.map((s, i) => (i ? who(s) : Who(s))))} had the lowest hands, and score ${each} each.`;
      const w = winners[0]!;
      return out === null
        ? `${Who(w)} had the lowest hand, with ${left[w]}, and ${me(w) ? 'score' : 'scores'} ${each}.`
        : `${Who(w)} ${me(w) ? 'score' : 'scores'} ${each} for the cards left in the other ${points.length > 2 ? 'hands' : 'hand'}.`;
    }
    case 'over': return `${Who(event.seat)} won the game${me(event.seat) ? '!' : '.'}`;
  }
}

export const rummyWords: Words = { fact, moments: (events) => endings(events) };
