import { describe, expect, it } from 'vitest';
import { seededRng, whoAmI } from '@snug/engine';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const { fact, moments } = wordsFor('who-am-i');
const game = whoAmI.whoAmI;

describe('Who Am I? in words', () => {
  it('speaks from the reader’s side', () => {
    const asked = { t: 'asked', seat: 0, text: 'Am I Irish?' };
    expect(fact(asked, 0, names)).toBe('You asked: Am I Irish?');
    expect(fact(asked, 1, names)).toBe('Mary asked: Am I Irish?');
    const yes = { t: 'answered', seat: 0, by: 'dealer', kind: 'question', answer: 'yes' };
    expect(fact(yes, 0, names)).toBe('The dealer said yes, so you go again.');
    expect(fact(yes, null, names)).toBe('The dealer said yes, so Mary goes again.');
    expect(fact({ ...yes, by: 1, answer: 'not-sure' }, 1, names)).toBe('You weren’t sure, so Mary goes again.');
    expect(fact({ ...yes, by: 1, answer: 'no', kind: 'guess' }, 0, names)).toBe('Pat said no, that’s not it.');
    expect(fact({ t: 'got-it', seat: 0, name: 'Bono', place: 1, questions: 1 }, 0, names)).toBe('Yes! You are Bono, and come first.');
    expect(fact({ t: 'got-it', seat: 0, name: 'Bono', place: 2, questions: 4 }, 1, names)).toBe('Yes! Mary is Bono, and comes second.');
    expect(fact({ t: 'gave-up', seat: 1, name: 'W. B. Yeats' }, 0, names)).toBe('Pat gave up. Pat was W. B. Yeats.');
    expect(fact({ t: 'over', winner: 0, last: { seat: 1, name: 'Shrek' } }, 1, names)).toBe('Mary won the game. You were Shrek.');
    expect(fact({ t: 'over', winner: 1, last: { seat: 1, name: 'Shrek' } }, 0, names)).toBe('Everyone else gave up, so Pat won the game. Pat was Shrek.');
    expect(moments!([{ t: 'over', winner: 0, last: null }], null)).toEqual(['game-won']);
  });

  it('never says a name to anyone before its owner is entitled to it, through whole games', () => {
    for (let n = 0; n < 60; n++) {
      const rng = seededRng(n + 1);
      let { state, events } = game.start({ players: 2 + (n % 7), options: { list: ['everyone', 'kids', 'irish'][n % 3]! } }, rng);
      const said = () => events.map((e) => [null, ...state.names.keys()].map((v) => fact(e, v, names)).join(' ')).join(' ');
      while (!game.isOver(state)) {
        // The computers never guess a name they can see, so any hidden name in a line is a leak.
        const line = said();
        for (const [seat, name] of state.names.entries()) {
          if (state.order.includes(seat) || state.gaveUp.includes(seat) || state.phase === 'answering' || state.just?.kind === 'guess') continue;
          if (line.includes(name!)) throw new Error(`Game ${n}: "${line}" names ${name}`);
        }
        const seat = game.toAct(state)[0];
        ({ state, events } = seat === undefined ? game.dealerActs(state, rng) : game.play(state, seat, game.think(game.view(state, seat), n % 2 ? 'sharp' : 'gentle', rng)));
      }
      expect(said()).toContain('won the game');
    }
  });
});
