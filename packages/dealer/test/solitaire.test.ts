import { solitaire as sol } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const { fact } = wordsFor('solitaire');
const say = (e: sol.Event, viewer: number | null = 0) => fact(e, viewer, names);

describe('Solitaire in words', () => {
  it('says what moved, where to, and what it turned up', () => {
    expect(say({ t: 'move', seat: 0, card: '5H', more: 0, to: 2, onto: '6S', shown: null })).toBe('The five of hearts went on the six of spades.');
    expect(say({ t: 'move', seat: 0, card: '5H', more: 2, to: 2, onto: '6S', shown: '9C' })).toBe('The five of hearts and two more cards went on the six of spades. Up came the nine of clubs.');
    expect(say({ t: 'move', seat: 0, card: 'KS', more: 0, to: 2, onto: null, shown: null })).toBe('The king of spades took the empty space.');
    expect(say({ t: 'move', seat: 0, card: 'AS', more: 0, to: 'home', onto: null, shown: null })).toBe('The ace of spades went home.');
  });
  it('speaks to the player, or about them to anyone else', () => {
    expect(say({ t: 'turn', seat: 0, cards: ['5H'] })).toBe('You turned the five of hearts.');
    expect(say({ t: 'turn', seat: 0, cards: ['5H', '2C', 'KD'] })).toBe('You turned three cards, the king of diamonds on top.');
    expect(say({ t: 'again', seat: 0 }, null)).toBe(`${names(0)} turned the pack over, to go through it again.`);
  });
});
