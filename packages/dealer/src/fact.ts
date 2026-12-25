/** Plain facts: one short line per event, written for the person reading it. */
import { rankOf, suitOf } from '@snug/engine';
import type { Seat, spoilFive } from '@snug/engine';
import { capitalise, count, list, suitWord, the } from './words.ts';
import type { Names } from './words.ts';

type Event = spoilFive.Event;
type DealSummary = spoilFive.DealSummary;

/**
 * Plain words for one event as `viewer` sees it ("You won the trick", "Pat played the jack of hearts").
 * null viewer = onlooker. Returns null for events not worth a line.
 * Events only ever carry what the whole table saw, and this never adds anything: a thrown-away card is a count,
 * and the card under a rob or a "kept" is the turn-up, which everyone saw.
 */
export function fact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  /** Who did it, at the start of a sentence. */
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const who = (seat: Seat) => (me(seat) ? 'you' : names(seat));

  switch (event.t) {
    case 'deal': {
      const opening = `Deal ${event.dealNo}: ${who(event.dealer)} dealt.`;
      if (!event.turnUp) return opening;
      return `${opening} ${capitalise(the(event.turnUp))} is turned up, so ${suitWord(suitOf(event.turnUp))} are trumps.`;
    }
    case 'rob':
      return `${Who(event.seat)} robbed: took ${the(event.card)} that was turned up, and put a card face down in its place.`;
    case 'kept':
      // With the ace itself turned up, it was the dealer's to take: they don't hold it.
      if (rankOf(event.card) === 'A') return `${Who(event.seat)} left ${the(event.card)} turned up.`;
      return `${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} the ace of trumps, and left ${the(event.card)} turned up.`;
    case 'bid':
      if (event.took) return `${Who(event.seat)} matched the bid of ${event.amount}.`;
      return event.amount === 60
        ? `${Who(event.seat)} bid 60: all five tricks or bust.`
        : `${Who(event.seat)} bid ${event.amount}.`;
    case 'pass':
      return `${Who(event.seat)} passed.`;
    case 'all-passed':
      return 'Everyone passed, so the cards go in and the next dealer deals again.';
    case 'won-bid':
      return `${Who(event.seat)} won the bid at ${event.amount}.`;
    case 'threw':
      return `${Who(event.seat)} threw away ${count(event.count, 'card')}.`;
    case 'trumps':
      return `${Who(event.seat)} named ${suitWord(event.suit)} as trumps.`;
    case 'play':
      return `${Who(event.seat)} ${event.lead ? 'led' : 'played'} ${the(event.card)}.`;
    case 'trick':
      return `${Who(event.seat)} won the trick with ${the(event.card)}.`;
    case 'dealt-out':
      return dealtOut(event.summary, viewer, names);
    case 'over': {
      const others = event.seats.filter((s) => !me(s)).map(names);
      const inIt = event.seats.some(me);
      const winners = inIt ? list(['You', ...others]) : list(others);
      const how = event.how === 'jink' ? ' by taking all five tricks' : '';
      return `${winners} won the game${how}${inIt ? '!' : '.'}`;
    }
  }
}

function dealtOut(s: DealSummary, viewer: Seat | null, names: Names): string {
  const sides = s.points.length;
  const players = s.tricks.length;
  const seatsOf = (side: number) => Array.from({ length: players }, (_, seat) => seat).filter((seat) => seat % sides === side);
  /** "You and Dave", "Pat", "Mary and Aoife". */
  const sideName = (side: number, capital: boolean) => {
    const seats = seatsOf(side);
    const mine = viewer !== null && seats.includes(viewer);
    const others = seats.filter((seat) => seat !== viewer).map(names);
    return mine ? list([capital ? 'You' : 'you', ...others]) : list(others);
  };

  const parts = [`End of deal ${s.dealNo}.`];
  if (s.jink !== null) parts.push(`${sideName(s.jink, true)} took all five tricks.`);
  if (s.bid) {
    const { seat, amount, made } = s.bid;
    const mine = seat === viewer;
    if (made) parts.push(mine ? `You made your bid of ${amount}.` : `${names(seat)} made the bid of ${amount}.`);
    else parts.push(mine ? `Your bid of ${amount} failed, so ${amount} comes off.` : `${names(seat)}'s bid of ${amount} failed, so ${amount} comes off.`);
  }
  if (s.best && s.bonus) {
    const mine = s.best.seat === viewer;
    parts.push(`${mine ? 'You' : names(s.best.seat)} played the best trump, ${the(s.best.card)}, for ${s.bonus} extra.`);
  }
  const scores = s.scores.map((n, side) => `${sideName(side, true)} ${n}`);
  parts.push(`Scores: ${scores.join(', ')}.`);
  return parts.join(' ');
}
