import { describe, expect, it } from 'vitest';
import { seededRng, switchGame } from '@snug/engine';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const words = wordsFor('switch');
const say = (event: switchGame.Event, viewer: number | null = 1) => words.fact(event, viewer, names);

describe('Switch in words', () => {
  it('speaks to whoever is reading', () => {
    expect(say({ t: 'deal', dealNo: 1, dealer: 1, card: '9H' })).toBe('You dealt. The first card is the nine of hearts.');
    expect(say({ t: 'play', seat: 0, cards: ['7H', '7C'], owed: 0, cancelled: false })).toBe('Mary played two sevens, with the seven of clubs on top.');
    expect(say({ t: 'play', seat: 1, cards: ['2H'], owed: 4, cancelled: false })).toBe('You played the two of hearts. That\'s four cards to pick up!');
    expect(say({ t: 'suit', seat: 0, suit: 'D' })).toBe('Mary changed the suit to diamonds.');
    expect(say({ t: 'draw', seat: 1, count: 4, owed: true })).toBe('You had to pick up four cards.');
    expect(say({ t: 'last-card', seat: 2 })).toBe('Last card! Dave has only one left.');
    expect(say({ t: 'miss', seat: 1, next: 2 })).toBe('You miss a turn.');
    expect(say({ t: 'dealt-out', seat: 0, points: 71, scores: [71, 0] })).toBe('Mary won the deal and scores 71 for the cards the others held. Scores: Mary 71, You 0.');
    expect(say({ t: 'over', seat: 1 })).toBe('You won the game!');
  });
  it('never says which card was picked up, and has something to say at every step', () => {
    for (let n = 0; n < 20; n++) {
      const rng = seededRng(n);
      const { game } = switchGame;
      let { state, events } = game.start({ players: 2 + (n % 5), options: n % 2 ? { jacks: 'black', length: '200' } : {} }, rng);
      for (;;) {
        for (const e of events) {
          const line = say(e, 0)!;
          expect(line).toMatch(/^[A-Z].*[.!]$/);
          expect(line).not.toMatch(/undefined|null/);
          if (e.t === 'draw') expect(line).not.toMatch(/ of (hearts|clubs|spades|diamonds)/);
        }
        if (game.isOver(state)) break;
        ({ state, events } = game.dealerDue(state) ? game.dealerActs(state, rng) : game.play(state, state.turn, game.think(game.view(state, state.turn), 'gentle', rng)));
      }
      expect(words.moments!(events, game.view(state, null))).toEqual(['game-won']);
    }
  });
});
