import type { gin, rummy } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const g = (e: gin.Event, viewer: number | null = null) => wordsFor('gin-rummy').fact(e, viewer, names);
const r = (e: rummy.Event, viewer: number | null = null) => wordsFor('rummy').fact(e, viewer, names);

describe('Gin Rummy in words', () => {
  it('speaks to each viewer about themselves', () => {
    expect(g({ t: 'draw', seat: 0, from: 'pack' })).toBe('Mary took a card from the pack.');
    expect(g({ t: 'draw', seat: 0, from: 'pile', card: '5H' }, 0)).toBe('You took the five of hearts.');
    expect(g({ t: 'knock', seat: 1, points: 7 })).toBe('Pat knocked with 7.');
    expect(g({ t: 'knock', seat: 1, points: 0 }, 1)).toBe('You have gin! Every card is in a set or a run.');
    expect(g({ t: 'laid', seat: 1, knocker: 0, cards: ['4H', '8H'], points: 15 }, 0)).toBe('Pat laid off the four of hearts and the eight of hearts on your cards, and has 15 left.');
    expect(g({ t: 'laid', seat: 1, knocker: 0, cards: [], points: 15 }, 1)).toBe('You had nothing to lay off, and have 15 left.');
  });
  it('does the sums out loud', () => {
    const base = { dealNo: 1, knocker: 0, gin: false, undercut: false, winner: 0, left: [7, 15], bonus: 0, points: 8, scores: [8, 0] };
    expect(g({ t: 'dealt-out', summary: base }, 0)).toBe('You had 7 left and Pat had 15. You score 8.');
    expect(g({ t: 'dealt-out', summary: { ...base, undercut: true, winner: 1, left: [7, 5], bonus: 10, points: 12, scores: [0, 12] } }, 0))
      .toBe('Undercut! Pat had 5 left and you had 7. Pat scores 12, with 10 extra for the undercut.');
    expect(g({ t: 'dealt-out', summary: { ...base, gin: true, left: [0, 35], bonus: 20, points: 55, scores: [55, 0] } }, 1))
      .toBe('Mary scores 55: 35 for the cards you had left, and 20 for gin.');
  });
  it('marks the end of a game, and a close one', () => {
    const moments = wordsFor('gin-rummy').moments!;
    expect(moments([{ t: 'over', seat: 0, scores: [280, 50] }], null)).toEqual(['game-won']);
    expect(moments([{ t: 'over', seat: 1, scores: [100, 104] }], null)).toEqual(['close-finish', 'game-won']);
    expect(moments([{ t: 'pass', seat: 0 }], null)).toEqual([]);
  });
});

describe('Rummy in words', () => {
  it('names sets and runs plainly', () => {
    expect(r({ t: 'meld', seat: 0, kind: 'set', cards: ['6C', '6D', '6H'] })).toBe('Mary put down three sixes.');
    expect(r({ t: 'meld', seat: 0, kind: 'run', cards: ['5H', '6H', '7H'] }, 0)).toBe('You put down the five, six and seven of hearts.');
    expect(r({ t: 'meld', seat: 0, kind: 'run', cards: ['5H', '6H', '7H', '8H', '9H'] })).toBe('Mary put down the five up to the nine of hearts.');
    expect(r({ t: 'layoff', seat: 1, card: '8H', kind: 'run', by: 0, to: ['5H', '6H', '7H'] })).toBe('Pat added the eight of hearts to the run of hearts.');
  });
  it('says who scores and why', () => {
    const s = { dealNo: 1, out: 1, left: [10, 0, 6], points: [0, 16, 0], scores: [0, 16, 0] };
    expect(r({ t: 'dealt-out', summary: s })).toBe('Pat scores 16 for the cards left in the other hands.');
    expect(r({ t: 'dealt-out', summary: { ...s, out: null, left: [4, 4, 9], points: [2, 2, 0] } }, 1)).toBe('Mary and you had the lowest hands, and score 2 each.');
  });
});
