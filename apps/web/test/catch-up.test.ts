import { describe, expect, it } from 'vitest';
import { gameById, seededRng } from '@snug/engine';
import { catchUp } from '../src/table/source.ts';
import type { BaseView, Frame } from '../src/table/source.ts';

const frame = (seq: number, phase: string, out: boolean): Frame => ({
  seq, facts: [], line: null,
  view: { turn: null, phase, sides: [[0], [1]], scores: [0, 5], seats: [{ seat: 0, side: 0, cards: 0, out }, { seat: 1, side: 1, cards: 2 }], winner: null, you: { seat: 0, moves: [] } },
});

describe('watching computers finish a game you are out of', () => {
  it('keeps how each deal ended, and the end', () => {
    const frames = Array.from({ length: 60 }, (_, i) => frame(i + 1, i === 59 ? 'over' : i % 10 === 9 ? 'dealt' : 'bet', i >= 5));
    expect(catchUp(frames).map((f) => f.seq)).toEqual([1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 60]);
  });
  it('leaves alone a game you are still in, and a few steps at a time', () => {
    const still = Array.from({ length: 60 }, (_, i) => frame(i + 1, 'bet', false));
    expect(catchUp(still)).toEqual(still);
    const few = Array.from({ length: 5 }, (_, i) => frame(i + 1, 'bet', true));
    expect(catchUp(few)).toEqual(few);
  });
  it('knows from Texas Hold’em when you are out', () => {
    const game = gameById('texas-holdem');
    const { state } = game.start({ players: 3, options: {} }, seededRng(1));
    const view = game.view({ ...state, out: [true, false, false] }, 0) as BaseView;
    expect(view.seats[0]!.out).toBe(true);
  });
});
