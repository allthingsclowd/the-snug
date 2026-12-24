/** Old Maid in plain words. A card that was taken is never named: the two it passed between see it on their own screens. */
import { goFish, rankOf } from '@snug/engine';
import type { Seat, oldMaid } from '@snug/engine';
import { count } from '../words.ts';
import type { Names } from '../words.ts';

export function fact(event: oldMaid.Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const safe = (seat: Seat) => (me(seat) ? ' You have no cards left, so you’re safe!' : ` ${names(seat)} has no cards left, and is safe.`);

  switch (event.t) {
    case 'deal':
      return `${Who(event.dealer)} dealt all the cards. Now everyone puts down their pairs.`;
    case 'pairs':
      return `${Who(event.seat)} put down ${count(event.pairs.length, 'pair')}.${event.out ? safe(event.seat) : ''}`;
    case 'took':
      return `${Who(event.seat)} took ${event.out ? 'the last card' : 'a card'} from ${me(event.from) ? 'you' : names(event.from)}.${event.out ? safe(event.from) : ''}`;
    case 'pair':
      return `${Who(event.seat)} put down a pair of ${goFish.rankPlural(rankOf(event.pair[0]))}.${event.out ? safe(event.seat) : ''}`;
    case 'no-pair':
      return `No pair for ${me(event.seat) ? 'you' : names(event.seat)} this time.`;
    case 'over':
      return me(event.seat)
        ? `You were left with the Old Maid. Hard luck.`
        : `${names(event.seat)} was left with the Old Maid. Well played, everyone.`;
  }
}
