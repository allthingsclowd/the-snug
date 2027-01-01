import { brag, cardName, seededRng } from '@snug/engine';
import type { Card } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const say = (e: brag.Event, viewer: number | null) => wordsFor('bastard-brag').fact(e, viewer, names);
const shown = (over: Partial<Extract<brag.Event, { t: 'show' }>>): brag.Event => ({
  t: 'show', hands: [{ seat: 0, cards: ['4C', '5D', 'KH'] }, { seat: 1, cards: ['4D', '5H', 'KS'] }, { seat: 2, cards: ['6C', '6D', '8H'] }], lost: [0], out: [], saved: false, ...over,
});

describe('Bastard Brag in words', () => {
  it('says what was swapped, from each side', () => {
    expect([0, 1].map((v) => say({ t: 'swap', seat: 0, give: '5D', take: 'JS' }, v))).toEqual([
      'You swapped the five of diamonds for the jack of spades.', 'Mary swapped the five of diamonds for the jack of spades.']);
    expect([0, 1].map((v) => say({ t: 'all', seat: 0 }, v))).toEqual(['You swapped all three.', 'Mary swapped all three.']);
    expect([0, 1].map((v) => say({ t: 'keep', seat: 0 }, v))).toEqual(['You kept your cards.', 'Mary kept their cards.']);
  });
  it('makes a knock plain to everyone', () => {
    expect([0, 1, null].map((v) => say({ t: 'knock', seat: 0, left: [1, 2] }, v))).toEqual([
      'You knocked! Everyone else gets one more go.', 'Mary knocked! You get one more go.', 'Mary knocked! Everyone else gets one more go.']);
  });
  it('doesn’t promise a go to somebody who is out', () => {
    expect(say({ t: 'knock', seat: 0, left: [1] }, 2)).toBe('Mary knocked! Everyone else gets one more go.');
  });
  it('says whose hand was worst, and what it cost them', () => {
    expect(say(shown({}), 0)).toBe('You had the worst hand, king high, and lost a life.');
    expect(say(shown({}), 1)).toBe('Mary had the worst hand, king high, and lost a life.');
    expect(say(shown({ out: [0] }), 1)).toBe('Mary had the worst hand, king high, and is out.');
    expect(say(shown({ out: [0] }), 0)).toBe('You had the worst hand, king high, and are out.');
    expect(say(shown({ lost: [0, 1] }), 1)).toBe('You and Mary tied for the worst hand, king high, and lost a life each.');
    expect(say(shown({ lost: [0, 1], out: [1] }), 2)).toBe('Mary and Pat tied for the worst hand, king high, and lost a life each. Pat is out.');
    expect(say(shown({ lost: [0, 1], saved: true }), 2)).toBe('Mary and Pat tied, king high. They’d both be out, so nobody loses a life.');
  });
  it('names the winner, with a line for the dealer', () => {
    expect(say({ t: 'over', seat: 1, lives: 1 }, 0)).toBe('Pat won, with one life left.');
    expect(wordsFor('bastard-brag').moments!([{ t: 'over', seat: 1, lives: 1 }], null)).toEqual(['game-won']);
  });
  it('has a line for every step of whole games, and never names a hidden card', () => {
    const game = brag.bastardBrag;
    for (let n = 0; n < 40; n++) {
      const rng = seededRng(n);
      let step = game.start({ players: 2 + (n % 5), options: {} }, rng);
      for (let i = 0; i < 3000; i++) {
        const s = step.state;
        for (const viewer of [null, ...s.hands.keys()]) {
          for (const e of step.events) {
            const line = say(e, viewer)!;
            expect(line, e.t).toMatch(/^[A-Z].*[.!]$/);
            expect(line).not.toMatch(/undefined|null|  /);
            // The card just taken was face up until that moment.
            const seen: Card | null = e.t === 'swap' ? e.take : null;
            if (e.t !== 'show') for (const c of s.hands.flat()) if (c !== seen) expect(line).not.toContain(cardName(c));
          }
        }
        if (game.isOver(s)) break;
        const [seat] = game.toAct(s);
        step = seat === undefined ? game.dealerActs(s, rng) : game.play(s, seat, game.think(game.view(s, seat), 'gentle', rng));
      }
      expect(game.isOver(step.state)).toBe(true);
    }
  });
});
