import { cardName, chaseTheAce as cta, seededRng } from '@snug/engine';
import type { Card } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const say = (e: cta.Event, viewer: number | null) => wordsFor('chase-the-ace').fact(e, viewer, names);
const shown = (over: Partial<Extract<cta.Event, { t: 'show' }>>): cta.Event => ({
  t: 'show', cards: [{ seat: 0, card: '2C' }, { seat: 1, card: '2D' }, { seat: 2, card: '9H' }], lost: [0], out: [], saved: false, king: false, ...over,
});

describe('Chase the Ace in words', () => {
  it('says who swapped with whom, from each side', () => {
    expect([0, 1, 2].map((v) => say({ t: 'swap', seat: 0, to: 1 }, v))).toEqual(['You swapped with Pat.', 'Mary swapped with you.', 'Mary swapped with Pat.']);
    expect([0, 1, 2].map((v) => say({ t: 'king', seat: 0, to: 1, card: 'KD' }, v))).toEqual([
      'Pat has a king! No swap for you.', 'You have a king! No swap for Mary.', 'Pat has a king! No swap for Mary.']);
    expect([0, 1].map((v) => say({ t: 'keep', seat: 0 }, v))).toEqual(['You kept your card.', 'Mary kept their card.']);
  });
  it('says what the dealer did with the pack', () => {
    expect([0, 1].map((v) => say({ t: 'cut', seat: 0, king: null }, v))).toEqual(['You swapped with the pack.', 'Mary swapped with the pack.']);
    expect([0, 1].map((v) => say({ t: 'cut', seat: 0, king: 'KS' }, v))).toEqual(['You cut a king! No swap for you.', 'Mary cut a king! No swap for Mary.']);
  });
  it('says who was lowest, and what it cost them', () => {
    expect(say(shown({}), 0)).toBe('You were lowest, with the two of clubs, and lost a life.');
    expect(say(shown({}), 1)).toBe('Mary was lowest, with the two of clubs, and lost a life.');
    expect(say(shown({ out: [0] }), 1)).toBe('Mary was lowest, with the two of clubs, and is out.');
    expect(say(shown({ out: [0] }), 0)).toBe('You were lowest, with the two of clubs, and are out.');
    expect(say(shown({ lost: [0, 1] }), 1)).toBe('You and Mary tied for lowest with twos, and lost a life each.');
    expect(say(shown({ lost: [0, 1], out: [1] }), 2)).toBe('Mary and Pat tied for lowest with twos, and lost a life each. Pat is out.');
    expect(say(shown({ lost: [0, 1], saved: true }), 2)).toBe('Mary and Pat tied with twos. They’d both be out, so nobody loses a life.');
    expect(say(shown({ lost: [2], king: true }), 0)).toBe('Dave cut a king, and lost a life.');
  });
  it('names the winner, with a line for the dealer', () => {
    expect(say({ t: 'over', seat: 1, lives: 1 }, 0)).toBe('Pat won, with one life left.');
    expect(say({ t: 'over', seat: 1, lives: 2 }, 1)).toBe('You won, with two lives left.');
    expect(wordsFor('chase-the-ace').moments!([{ t: 'over', seat: 1, lives: 1 }], null)).toEqual(['game-won']);
  });
  it('has a line for every step of whole games, and never names a hidden card', () => {
    const game = cta.chaseTheAce;
    for (let n = 0; n < 40; n++) {
      const rng = seededRng(n);
      const players = 2 + (n % 5);
      let step = game.start({ players, options: { dealerKing: n % 2 ? 'life' : 'keep' } }, rng);
      for (let i = 0; i < 2000; i++) {
        const s = step.state;
        for (const viewer of [null, ...s.hands.keys()]) {
          for (const e of step.events) {
            const line = say(e, viewer)!;
            expect(line, e.t).toMatch(/^[A-Z].*[.!]$/);
            expect(line).not.toMatch(/undefined|null|  /);
            if (e.t !== 'show') for (const c of s.hands.filter((h): h is Card => !!h)) expect(line).not.toContain(cardName(c));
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
