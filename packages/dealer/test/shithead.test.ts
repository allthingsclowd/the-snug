import { describe, expect, it } from 'vitest';
import { seededRng, shithead } from '@snug/engine';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const words = wordsFor('shithead');
const say = (event: shithead.Event, viewer: number | null = 1) => words.fact(event, viewer, names);

describe('Shithead in words', () => {
  it('speaks to whoever is reading', () => {
    expect(say({ t: 'play', seat: 0, cards: ['6H', '6D'] })).toBe('Mary played two sixes.');
    expect(say({ t: 'play', seat: 1, cards: ['6H'] })).toBe('You played the six of hearts.');
    expect(say({ t: 'starts', seat: 1, rank: '8', where: 'hand' })).toBe('You have an eight, the lowest card in hand, and start.');
    expect(say({ t: 'turned', seat: 2, card: '4C', fits: false })).toBe("Dave turned over the four of clubs. It doesn't fit.");
    expect(say({ t: 'take', seat: 2, count: 12, with: 'KH' })).toBe('Dave picked up the pile and a king.');
    expect(say({ t: 'take', seat: 1, count: 1, with: null })).toBe('You picked up one card.');
    expect(say({ t: 'burn', seat: 1, why: 'ten', again: true, next: 1 })).toBe('The ten clears the pile. You go again.');
    expect(say({ t: 'burn', seat: 0, why: 'four', again: false, next: 1 })).toBe('Four of a kind clears the pile. You lead next.');
    expect(say({ t: 'out', seat: 1, place: 1 })).toBe('You are out first, and safe!');
    expect(say({ t: 'over', loser: 1 })).toBe("You're the last one holding cards, so you lose.");
    expect(say({ t: 'over', loser: 0 })).toBe('Mary is the last one holding cards, and loses.');
    expect(say({ t: 'swap', seat: 0, give: 'AH', take: '6C' })).toBe('Mary put an ace on the table and took a six into hand.');
  });
  it('stays clean, and has something to say at every step of whole games', () => {
    for (let n = 0; n < 20; n++) {
      const rng = seededRng(n);
      const { game } = shithead;
      let { state, events } = game.start({ players: 2 + (n % 4), options: {} }, rng);
      for (;;) {
        for (const e of events) {
          const line = say(e, 0)!;
          expect(line).toMatch(/^[A-Z].*[.!]$/);
          expect(line).not.toMatch(/shit|undefined|null/i);
        }
        if (game.isOver(state)) break;
        ({ state, events } = game.dealerDue(state) ? game.dealerActs(state, rng) : game.play(state, state.turn, game.think(game.view(state, state.turn), 'gentle', rng)));
      }
      expect(words.moments!(events, game.view(state, null))).toEqual(['game-won']);
    }
  });
});
