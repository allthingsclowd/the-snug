/** Plain facts for Gin Rummy. A card drawn from the pack, or thrown face down in a knock, is never named. */
import type { Seat, gin } from '@snug/engine';
import type { Words } from '../games.ts';
import { capitalise, list, the } from '../words.ts';
import type { Names } from '../words.ts';
import { endings, people } from './rummy-words.ts';

function fact(event: gin.Event, viewer: Seat | null, names: Names): string | null {
  const { me, Who, who, whose } = people(viewer, names);
  switch (event.t) {
    case 'deal': return `Deal ${event.dealNo}: ${who(event.dealer)} dealt. ${capitalise(the(event.upcard))} is turned up.`;
    case 'pass': return `${Who(event.seat)} left the card that was turned up.`;
    case 'draw': return event.from === 'pack' ? `${Who(event.seat)} took a card from the pack.` : `${Who(event.seat)} took ${the(event.card)}.`;
    case 'discard': return `${Who(event.seat)} threw away ${the(event.card)}.`;
    case 'knock':
      if (event.points === 0) return `${Who(event.seat)} ${me(event.seat) ? 'have' : 'has'} gin! Every card is in a set or a run.`;
      return `${Who(event.seat)} knocked with ${event.points}.`;
    case 'laid': {
      const has = `${me(event.seat) ? 'have' : 'has'} ${event.points} left`;
      if (!event.cards.length) return `${Who(event.seat)} had nothing to lay off, and ${has}.`;
      return `${Who(event.seat)} laid off ${list(event.cards.map(the))} on ${whose(event.knocker)} cards, and ${has}.`;
    }
    case 'washout': return 'Only two cards are left in the pack, so nobody scores this deal.';
    case 'dealt-out': {
      const { knocker, winner, gin: isGin, undercut, points, left, bonus } = event.summary;
      const scores = `${Who(winner)} ${me(winner) ? 'score' : 'scores'} ${points}`;
      if (isGin) return `${scores}: ${points - bonus} for the cards ${who(1 - knocker)} had left, and ${bonus} for gin.`;
      if (undercut) return `Undercut! ${Who(winner)} had ${left[winner]} left and ${who(knocker)} had ${left[knocker]}. ${scores}, with ${bonus} extra for the undercut.`;
      return `${Who(knocker)} had ${left[knocker]} left and ${who(1 - knocker)} had ${left[1 - knocker]}. ${scores}.`;
    }
    case 'bonus': {
      const { gameBonus, totals } = event.summary;
      const first = gameBonus.findIndex((n) => n > 0);
      return `That’s the last deal. ${Who(first)} ${me(first) ? 'get' : 'gets'} ${gameBonus[first]} for the game, and every deal won is worth 20 more. ${totals.map((n, seat) => `${Who(seat)} ${n}`).join(', ')}.`;
    }
    case 'over': return `${Who(event.seat)} won the game${me(event.seat) ? '!' : '.'}`;
  }
}

export const ginRummyWords: Words = { fact, moments: (events) => endings(events) };
