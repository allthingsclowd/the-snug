import { cardName, goFish as gf, oldMaid as om, seededRng } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { wordsFor } from '../src/index.ts';
import { names } from './helpers.ts';

const fish = (e: gf.Event, viewer: number | null) => wordsFor('go-fish').fact(e, viewer, names);
const maid = (e: om.Event, viewer: number | null) => wordsFor('old-maid').fact(e, viewer, names);

describe('Go Fish in words', () => {
  it('says who asked whom for what, from each side', () => {
    const ask: gf.Event = { t: 'ask', seat: 0, to: 1, rank: '6' };
    expect([0, 1, 2].map((v) => fish(ask, v))).toEqual(['You asked Pat for sixes.', 'Mary asked you for sixes.', 'Mary asked Pat for sixes.']);
    const gave: gf.Event = { t: 'gave', seat: 0, to: 1, rank: '7', cards: ['7C', '7H'] };
    expect([0, 1, 2].map((v) => fish(gave, v))).toEqual([
      'Pat gave you two sevens. Ask again!', 'You gave Mary two sevens.', 'Pat gave Mary two sevens.']);
    expect(fish({ ...gave, cards: ['7H'] }, 2)).toBe('Pat gave Mary one seven.');
    const no: gf.Event = { t: 'go-fish', seat: 0, to: 1, rank: '7', poolEmpty: false };
    expect([0, 1, 2].map((v) => fish(no, v))).toEqual(['Pat has no sevens. Go fish!', 'You have no sevens. Go fish!', 'Pat has no sevens. Go fish!']);
  });
  it('tells of a lucky fish, and keeps any other to the player who drew it', () => {
    expect(fish({ t: 'drew', seat: 0, rank: '8', card: '8C' }, 0)).toBe('You fished an eight! Ask again!');
    expect(fish({ t: 'drew', seat: 0, rank: '8', card: '8C' }, 1)).toBe('Mary fished an eight! Another go.');
    expect(fish({ t: 'drew', seat: 0, rank: '8', card: null }, 1)).toBe('Mary fished a card.');
  });
  it('names a tie, and has a line for a winner only', () => {
    expect(fish({ t: 'over', winners: [0, 2], books: 5 }, 2)).toBe('You and Mary tied with five books each.');
    expect(fish({ t: 'over', winners: [1], books: 6 }, null)).toBe('Pat won with six books.');
    const { moments } = wordsFor('go-fish');
    expect(moments!([{ t: 'over', winners: [1], books: 6 }], null)).toEqual(['game-won']);
    expect(moments!([{ t: 'over', winners: [0, 1], books: 6 }], null)).toEqual([]);
  });
});

describe('Old Maid in words', () => {
  it('is kind about who was left with her', () => {
    expect(maid({ t: 'over', seat: 1, card: 'QS' }, 0)).toBe('Pat was left with the Old Maid. Well played, everyone.');
    expect(maid({ t: 'over', seat: 1, card: 'QS' }, 1)).toMatch(/^You were left with the Old Maid/);
  });
  it('says who is safe', () => {
    expect(maid({ t: 'took', seat: 0, from: 1, out: true }, 1)).toBe('Mary took the last card from you. You have no cards left, so you’re safe!');
    expect(maid({ t: 'pair', seat: 1, pair: ['9C', '9D'], out: true }, 0)).toBe('Pat put down a pair of nines. Pat has no cards left, and is safe.');
  });
});

describe.each([['go-fish', gf.goFish, 6], ['old-maid', om.oldMaid, 6]] as const)('whole games of %s in words', (id, game, max) => {
  it('have a line for every step, to every viewer, and never name a secret card', () => {
    const { fact } = wordsFor(id);
    for (let n = 0; n < 40; n++) {
      const rng = seededRng(n);
      const players = 2 + (n % (max - 1));
      let step: { state: any; events: any[] } = game.start({ players, options: {} }, rng);
      for (let i = 0; i < 5000; i++) {
        const s = step.state;
        const secret: string[] = id === 'go-fish' ? (s.drew && step.events[0].card === null ? [s.drew.card] : []) : s.taken ? [s.taken.card] : [];
        for (const e of step.events) {
          for (const viewer of [null, ...Array(players).keys()]) {
            const line = fact(e, viewer, names);
            expect(line, e.t).toMatch(/^[A-Z].*[.!]$/);
            expect(line).not.toMatch(/undefined|null|  /);
            for (const c of secret) expect(line).not.toContain(cardName(c as never));
          }
        }
        if (game.isOver(s)) break;
        step = game.dealerDue(s) ? game.dealerActs(s, rng) : game.play(s, game.toAct(s)[0]!, game.think(game.view(s, game.toAct(s)[0]!) as never, 'gentle', rng));
      }
      expect(game.isOver(step.state)).toBe(true);
    }
  });
});
