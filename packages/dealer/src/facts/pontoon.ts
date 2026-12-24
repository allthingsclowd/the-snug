/** Pontoon in plain words. A stuck hand's total is never mentioned: only its owner knows it. */
import type { Seat, pontoon } from '@snug/engine';
import type { Moment } from '../moments.ts';
import type { Names } from '../words.ts';
import { list, the } from '../words.ts';

type Event = pontoon.Event;

export const chips = (n: number): string => `${n} ${n === 1 ? 'chip' : 'chips'}`;

export function pontoonFact(event: Event, viewer: Seat | null, names: Names): string | null {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const has = (seat: Seat) => (me(seat) ? 'You have' : `${names(seat)} has`);

  switch (event.t) {
    case 'deal': {
      const which = event.extra ? 'Level at the top, so one more round.' : `Round ${event.round} of ${event.rounds}.`;
      return `${which} ${has(event.bank)} the bank${event.newBank ? ' now' : ''}.`;
    }
    case 'stake': return `${Who(event.seat)} staked ${chips(event.amount)}.`;
    case 'second': return 'A second card for everyone, face down.';
    case 'split': return `${Who(event.seat)} split a pair into two hands.`;
    case 'buy': return `${Who(event.seat)} bought a card for ${chips(event.amount)}.`;
    case 'twist': return `${Who(event.seat)} twisted and got ${the(event.card)}.`;
    case 'stick': return `${Who(event.seat)} stuck.`;
    case 'bust':
      return event.bank
        ? `${Who(event.seat)} went bust with ${event.total}. The bank pays everyone still in.`
        : `${Who(event.seat)} went bust with ${event.total}, and lost ${chips(event.stake)}.`;
    case 'five': return `${has(event.seat)} a five card trick!`;
    case 'pontoon':
      return event.bank ? `${has(event.seat)} a pontoon! The bank takes double.` : `${has(event.seat)} a pontoon!`;
    case 'reveal': return `${Who(event.seat)} turned up the bank’s cards: ${event.total}.`;
    case 'bank-sticks': return `${Who(event.seat)} stuck on ${event.total}.`;
    case 'settled': {
      const { bank, change, nextBank } = event.summary;
      const parts: string[] = [];
      const result = (seat: Seat) => {
        const n = change[seat]!;
        return n === 0 ? `${Who(seat)} came out even` : `${Who(seat)} ${n > 0 ? 'won' : 'lost'} ${chips(Math.abs(n))}`;
      };
      const about = viewer === null ? change.map((_, i) => i) : [...new Set([viewer, bank])];
      parts.push(`${list(about.map((seat) => (seat === bank ? `${result(seat)} as the bank` : result(seat))))}.`);
      if (nextBank !== bank) parts.push(`${me(nextBank) ? 'You have' : `${names(nextBank)} has`} the bank next.`);
      return parts.join(' ');
    }
    case 'over': return me(event.side) ? 'You won the game!' : `${names(event.side)} won the game.`;
  }
}

export const pontoonMoments = (events: Event[]): Moment[] => (events.some((e) => e.t === 'over') ? ['game-won'] : []);
