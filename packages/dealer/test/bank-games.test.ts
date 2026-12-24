import { describe, expect, it } from 'vitest';
import { cardName, gameById, seededRng } from '@snug/engine';
import type { Card } from '@snug/engine';
import { wordsFor } from '../src/index.ts';

const NAMES = ['Mary', 'Pat', 'Dave', 'Aoife'];
const names = (seat: number) => NAMES[seat]!;

describe.each(['pontoon', 'texas-holdem'])('the words for %s', (id) => {
  const game = gameById(id);
  const words = wordsFor(id);
  const say = (event: unknown, viewer: number | null) => words.fact(event, viewer, names);

  it('has a plain sentence for everything, and tells nobody a hidden card', () => {
    const kinds = new Set<string>();
    for (let n = 0; n < 40; n++) {
      const rng = seededRng(n + 1);
      let { state, events } = game.start({ players: 2 + (n % 3), options: {} }, rng);
      for (;;) {
        for (const e of events) {
          kinds.add(e.t);
          // Cards named must be ones the event itself carries.
          const carried = (JSON.stringify(e).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g) ?? []).map((c) => cardName(c.slice(1, -1) as Card));
          for (const viewer of [null, 0, 1]) {
            const text = say(e, viewer)!;
            expect(text, JSON.stringify(e)).toMatch(/^[A-Z0-9].*[.!]$/);
            expect(text).not.toMatch(/undefined|null|NaN|you (is|has)|You (is|has)|[£€$]/);
            if (viewer !== null) expect(text).not.toContain(names(viewer));
            for (const m of text.match(/\w+ of (?:clubs|diamonds|hearts|spades)/g) ?? []) expect(carried).toContain(m);
          }
        }
        if (game.isOver(state)) break;
        if (game.dealerDue(state)) { ({ state, events } = game.dealerActs(state, rng)); continue; }
        const seat = game.toAct(state)[0]!;
        ({ state, events } = game.play(state, seat, game.think(game.view(state, seat), n % 2 ? 'sharp' : 'gentle', rng)));
      }
      expect(words.moments!(events, game.view(state, null))).toEqual(['game-won']);
    }
    const all = id === 'pontoon'
      ? ['deal', 'stake', 'second', 'split', 'buy', 'twist', 'stick', 'bust', 'pontoon', 'five', 'reveal', 'bank-sticks', 'settled', 'over']
      : ['deal', 'fold', 'check', 'call', 'raise', 'back', 'street', 'open', 'show', 'pot', 'out', 'over'];
    expect([...kinds].sort()).toEqual(all.sort());
  });
});

describe('from your side', () => {
  it('Pontoon', () => {
    const say = (e: unknown, viewer: number | null) => wordsFor('pontoon').fact(e, viewer, names);
    const summary = { round: 1, bank: 1, change: [5, -5, 0], scores: [105, 95, 100], nextBank: 0 };
    expect(say({ t: 'settled', summary }, 0)).toBe('You won 5 chips and Pat lost 5 chips as the bank. You have the bank next.');
    expect(say({ t: 'settled', summary }, 1)).toBe('You lost 5 chips as the bank. Mary has the bank next.');
    expect(say({ t: 'settled', summary }, null)).toBe('Mary won 5 chips, Pat lost 5 chips as the bank and Dave came out even. Mary has the bank next.');
    expect(say({ t: 'buy', seat: 0, amount: 1, stake: 2 }, 1)).toBe('Mary bought a card for 1 chip.');
  });
  it('Texas Hold’em', () => {
    const say = (e: unknown, viewer: number | null) => wordsFor('texas-holdem').fact(e, viewer, names);
    const pot = { t: 'pot', amount: 81, side: false, winners: [{ seat: 1, amount: 41 }, { seat: 0, amount: 40 }], name: 'a pair of kings' };
    expect(say(pot, 0)).toBe('Pat and you share 81 chips, each with a pair of kings.');
    expect(say({ ...pot, side: true, winners: [{ seat: 0, amount: 81 }] }, 1)).toBe('Mary won a side pot of 81 chips with a pair of kings.');
    expect(say({ t: 'show', seat: 0, cards: [], name: 'two pairs, kings and nines' }, 0)).toBe('You have two pairs, kings and nines.');
    expect(say({ t: 'back', seat: 0, amount: 70 }, 0)).toBe('70 chips nobody matched go back to you.');
  });
});
