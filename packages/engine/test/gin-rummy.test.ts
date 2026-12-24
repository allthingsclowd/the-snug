import { describe, expect, it } from 'vitest';
import { fullDeck, gameById, gin, IllegalMove, rummy, seededRng } from '../src/index.ts';
import type { Card } from '../src/index.ts';
import { cards, cardsIn, playOut } from './table-games.ts';
import type { Player } from './table-games.ts';

type State = gin.State;
const game = gin.ginRummy;
const COUNT = Number(process.env.SNUG_GAMES ?? 200);
const rng = seededRng(1);

/** Mary (seat 0) has eleven cards and is about to throw one; Pat has ten. */
function holding(mary: string, pat: string, over: Partial<State> = {}): State {
  const { state } = game.start({ players: 2, options: {} }, seededRng(5));
  const hands = [cards(mary), cards(pat)];
  const rest = fullDeck().filter((c) => !hands.flat().includes(c));
  return { ...state, phase: 'discard', turn: 0, dealer: 1, hands, discards: rest.slice(0, 1), stock: rest.slice(1), ...over };
}
const knockOut = (s: State, card: Card) => {
  const knocked = game.play(s, 0, { t: 'knock', card }).state;
  const steps = [knocked];
  while (steps.at(-1)!.phase !== 'dealt') steps.push(game.dealerActs(steps.at(-1)!, rng).state);
  return steps;
};

describe('sets and runs', () => {
  const { arrange, bestDefence, extend } = rummy;
  it('finds the arrangement that leaves least, whichever way a card could go', () => {
    // The seven of hearts could join the sevens or the run.
    expect(arrange(cards('7H 7S 7D 5H 6H 8H KC')).points).toBe(24);
    expect(arrange(cards('5H 6H 7H 7S 7D KC')).points).toBe(21);
    expect(arrange(cards('AH 2H 3H QS KS AS')).dead).toEqual(cards('AS QS KS'));
    expect(arrange(cards('AH 2H 3H QS KS AS'), 'both').points).toBe(0);
    expect(arrange(cards('KS AS 2S'), 'both').points).toBe(27);
    expect(arrange(cards('3C 4C 5C 6C 7C 8C')).melds).toHaveLength(1);
  });
  it('adds to either end of a run, and the fourth card to a set', () => {
    expect(extend(cards('5H 6H 7H'), '4H')).toEqual(cards('4H 5H 6H 7H'));
    expect(extend(cards('5H 6H 7H'), '8H')).toEqual(cards('5H 6H 7H 8H'));
    expect(extend(cards('5H 6H 7H'), '9H')).toBeNull();
    expect(extend(cards('JH QH KH'), 'AH')).toBeNull();
    expect(extend(cards('JH QH KH'), 'AH', 'both')).toEqual(cards('JH QH KH AH'));
    expect(extend(cards('QH KH AH'), '2H', 'both')).toBeNull();
    expect(extend(cards('9C 9D 9H'), '9S')).toEqual(cards('9C 9D 9H 9S'));
  });
  it('lays off one card after another, and breaks a meld when that leaves less', () => {
    expect(bestDefence(cards('8H 9H 10H KC'), [cards('5H 6H 7H')]).points).toBe(10);
    const chain = bestDefence(cards('8H 9H KC'), [cards('5H 6H 7H')]);
    expect(chain.points).toBe(10);
    expect(chain.table[0]).toEqual(cards('5H 6H 7H 8H 9H'));
    // Better to keep three nines and be left with the ten, until there is a jack to lay off as well.
    expect(bestDefence(cards('9C 9D 9H 10H'), [cards('6H 7H 8H')]).points).toBe(10);
    expect(bestDefence(cards('9C 9D 9H 10H JH'), [cards('6H 7H 8H')]).points).toBe(18);
  });
  it('agrees with trying everything', () => {
    const r = seededRng(9);
    for (let n = 0; n < 60; n++) {
      const pack = fullDeck().filter((c) => rummy.rankNo(c) < 6);
      const hand = Array.from({ length: 8 }, () => pack.splice(r.below(pack.length), 1)[0]!);
      const melds = rummy.meldsIn(hand);
      let least = Infinity;
      const all = (i: number, left: Card[]) => {
        if (i === melds.length) { least = Math.min(least, rummy.sumOf(left)); return; }
        all(i + 1, left);
        if (melds[i]!.every((c) => left.includes(c))) all(i + 1, left.filter((c) => !melds[i]!.includes(c)));
      };
      if (melds.length > 14) continue;
      all(0, hand);
      expect(arrange(hand).points).toBe(least);
    }
  });
});

describe('the start of a deal', () => {
  it('offers the first card to the other player, then the dealer, and then makes the first draw from the pack', () => {
    let { state } = game.start({ players: 2, options: {} }, seededRng(3));
    const first = 1 - state.dealer;
    expect(state.hands.map((h) => h.length)).toEqual([10, 10]);
    expect(game.toAct(state)).toEqual([first]);
    expect(game.moves(state, first)).toEqual([{ t: 'draw', from: 'pile' }, { t: 'pass' }]);
    expect(() => game.play(state, first, { t: 'draw', from: 'pack' })).toThrow(IllegalMove);
    ({ state } = game.play(state, first, { t: 'pass' }));
    expect(game.toAct(state)).toEqual([state.dealer]);
    ({ state } = game.play(state, state.dealer, { t: 'pass' }));
    expect(game.toAct(state)).toEqual([first]);
    expect(game.moves(state, first)).toEqual([{ t: 'draw', from: 'pack' }]);
  });
  it('gives the turn to the other player if the dealer takes it', () => {
    let { state } = game.start({ players: 2, options: {} }, seededRng(3));
    const { dealer } = state;
    ({ state } = game.play(state, 1 - dealer, { t: 'pass' }));
    ({ state } = game.play(state, dealer, { t: 'draw', from: 'pile' }));
    const throwable = game.moves(state, dealer).filter((m) => m.t === 'discard');
    expect(throwable).toHaveLength(10);
    expect(throwable).not.toContainEqual({ t: 'discard', card: state.drawn!.card });
    ({ state } = game.play(state, dealer, throwable[0]));
    expect(game.toAct(state)).toEqual([1 - dealer]);
    expect(game.moves(state, 1 - dealer)).toHaveLength(2);
  });
});

describe('knocking', () => {
  const mary = '5H 6H 7H 9C 9D 9S 2C 3D 4S AS KD';
  it('is offered only with ten or less, best first, with the points it leaves', () => {
    const knocks = game.moves(holding(mary, 'KH KS QC QD JH JS 8C 8D 2D 2S'), 0).filter((m) => m.t === 'knock');
    expect(knocks).toEqual([{ t: 'knock', card: 'KD', points: 10 }]);
  });
  it('scores the difference, after the other player lays off', () => {
    const steps = knockOut(holding(mary, '4H 8H 9H KS KC KH 10S 2D 2S AD'), 'KD');
    expect(steps.map((s) => s.phase)).toEqual(['knocked', 'laid', 'dealt']);
    const [knocked, laid, dealt] = steps as [State, State, State];
    expect(knocked.shown).toHaveLength(1);
    // Pat puts the 4, 8 and 9 of hearts on the run, and is left with 10 + 2 + 2 + 1.
    expect(laid.shown[0]!.melds.flatMap((m) => m.added).sort()).toEqual(cards('4H 8H 9H'));
    expect(laid.shown[1]!.points).toBe(15);
    expect(dealt.scores).toEqual([5, 0]);
    expect(dealt.handsWon).toEqual([1, 0]);
    // The winner deals the next one.
    const next = game.dealerActs(dealt, rng).state;
    expect([next.dealer, next.turn, next.dealNo]).toEqual([0, 1, 2]);
  });
  it('is undercut by the same or fewer points, for ten extra', () => {
    const dealt = knockOut(holding(mary, 'KH KS KC QC QD QH 8C 2D AD AC'), 'KD').at(-1)!;
    // 8 + 2 + 1 + 1 is twelve: no undercut.
    expect(dealt.lastDeal).toMatchObject({ undercut: false, points: 2, winner: 0 });
    const level = knockOut(holding(mary, 'KH KS KC QC QD QH 7C 2D AD 10S'), 'KD').at(-1)!;
    expect(level.lastDeal!.undercut).toBe(false);
    const under = knockOut(holding(mary, 'KH KS KC QC QD QH 3C 2D AD 4C'), 'KD').at(-1)!;
    expect(under.lastDeal).toMatchObject({ undercut: true, winner: 1, bonus: 10, points: 10, left: [10, 10] });
    expect(under.scores).toEqual([0, 10]);
  });
  it('gin scores twenty extra and allows no laying off', () => {
    const s = holding('5H 6H 7H 9C 9D 9S JC QC KC 10C KD', '4H 8H KS KH QD QS 2C 2D 3S AD');
    const steps = knockOut(s, 'KD');
    expect(steps.map((x) => x.phase)).toEqual(['knocked', 'dealt']);
    expect(steps[1]!.shown[0]!.melds.every((m) => m.added.length === 0)).toBe(true);
    expect(steps[1]!.scores[0]).toBe(20 + 4 + 8 + 40 + 2 + 2 + 3 + 1);
  });
  it('never tells anyone which card was thrown face down', () => {
    const { state, events } = game.play(holding(mary, 'KH KS QC QD JH JS 8C 8D 2D 2S'), 0, { t: 'knock', card: 'KD' });
    expect(cardsIn(events)).not.toContain('KD');
    for (const seat of [null, 0, 1]) expect(cardsIn(game.view(state, seat))).not.toContain('KD');
  });
});

describe('endings', () => {
  it('scraps the deal when the pack is down to two, and the same dealer deals again', () => {
    const s = holding('KH QH 2C 4D 6S 8C 10D 3H 5S 7C 9H', 'AC 3D 5H 7S 9C JD KS 2S 4H 6D');
    const low = { ...s, stock: s.stock.slice(0, 2), discards: [...s.discards, ...s.stock.slice(2)] };
    const { state, events } = game.play(low, 0, { t: 'discard', card: 'KH' });
    expect(state.phase).toBe('washout');
    expect(events.at(-1)).toEqual({ t: 'washout' });
    const next = game.dealerActs(state, rng).state;
    expect([next.dealer, next.dealNo, ...next.scores]).toEqual([1, 2, 0, 0]);
  });
  it('adds the bonuses once somebody reaches the target, and the higher total wins', () => {
    const s = holding('5H 6H 7H 9C 9D 9S JC QC KC 10C KD', '4H 8H KS KH QD QS 2C 2D 3S AD', { scores: [40, 30], handsWon: [2, 1] });
    const dealt = knockOut(s, 'KD').at(-1)!;
    expect(dealt.scores).toEqual([120, 30]);
    const bonus = game.dealerActs(dealt, rng).state;
    expect(bonus.final).toEqual({ points: [120, 30], handsWon: [3, 1], handBonus: [60, 20], gameBonus: [100, 0], totals: [280, 50] });
    const over = game.dealerActs(bonus, rng).state;
    expect(game.isOver(over)).toBe(true);
    expect([over.winner, ...over.scores]).toEqual([0, 280, 50]);
    const whitewash = game.dealerActs({ ...dealt, scores: [120, 0], handsWon: [3, 0] }, rng).state;
    expect(whitewash.final!.gameBonus).toEqual([200, 0]);
  });
});

describe('whole games', () => {
  const kinds: Player[][] = [['random', 'gentle'], ['gentle', 'random'], ['sharp', 'random'], ['gentle', 'gentle']];
  it(`plays ${COUNT} with every card accounted for and nothing given away`, () => {
    let steps = 0;
    const seen = { gin: 0, undercut: 0, washout: 0, laid: 0 };
    for (let n = 0; n < COUNT; n++) {
      const options = { target: ['50', '50', '50', '50', '100', '200'][n % 6]!, bonus: n % 2 ? '20-10' : '25-25' };
      playOut(game, kinds[n % kinds.length]!, n * 31 + 7, options, ({ state: s, events, before }) => {
        steps++;
        const all = [...s.hands.flat(), ...s.stock, ...s.discards, ...(s.away ? [s.away] : [])];
        if (all.length !== 52 || new Set(all).size !== 52) throw new Error(`Game ${n}: the pack isn't whole`);
        const table = [...s.discards, ...s.picked.flat(), ...s.shown.flatMap((h) => s.hands[h.seat]!)];
        for (const seat of [null, 0, 1]) {
          const known = new Set([...table, ...(seat === null ? [] : s.hands[seat]!)]);
          const leaked = cardsIn(game.view(s, seat)).filter((c) => !known.has(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
        }
        const told = cardsIn(events).filter((c) => !table.includes(c));
        if (told.length) throw new Error(`Game ${n}: the table was told about ${told}`);
        for (const e of events) {
          if (e.t === 'washout') seen.washout++;
          if (e.t === 'laid' && e.cards.length) seen.laid++;
          if (e.t !== 'dealt-out') continue;
          if (e.summary.gin) seen.gin++;
          if (e.summary.undercut) seen.undercut++;
          expect(s.scores.reduce((a, b) => a + b, 0)).toBe(before!.scores.reduce((a, b) => a + b, 0) + e.summary.points);
        }
        if (n % 20 === 0) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
      }, 200_000);
    }
    console.log(`Gin Rummy: ${COUNT} games, ${steps} steps`, seen);
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(0);
  }, Math.max(60_000, COUNT * 300));
  it('refuses nonsense', () => {
    const s = holding('5H 6H 7H 9C 9D 9S 2C 3D 4S AS KD', 'KH KS QC QD JH JS 8C 8D 2D 2S');
    for (const bad of [null, 'knock', {}, { t: 'knock' }, { t: 'knock', card: '5H' }, { t: 'knock', card: ['KD'] }, { t: 'discard', card: 'KH' },
      { t: 'discard', card: 7 }, { t: 'draw', from: 'pack' }, { t: 'pass' }]) expect(() => game.play(s, 0, bad)).toThrow(IllegalMove);
    expect(() => game.play(s, 1, { t: 'discard', card: 'KH' })).toThrow(IllegalMove);
  });
});

describe('computer players', () => {
  const wins = (a: Player, b: Player, games: number) => {
    let won = 0;
    for (let i = 0; i < games; i++) if (playOut(game, i % 2 ? [b, a] : [a, b], 500 + i, {}, undefined, 200_000).winner === i % 2) won++;
    return won;
  };
  it('sharp beats random every time or nearly, and beats gentle more often than not', () => {
    const overRandom = wins('sharp', 'random', 20);
    const overGentle = wins('sharp', 'gentle', 60);
    console.log(`Gin Rummy: sharp won ${overRandom} of 20 against random, ${overGentle} of 60 against gentle`);
    expect(overRandom).toBeGreaterThanOrEqual(18);
    expect(overGentle).toBeGreaterThan(36);
  }, 120_000);
  it('answer quickly', () => {
    let worst = 0;
    playOut(game, ['sharp', 'sharp'], 77, {}, ({ state }) => {
      if (!game.toAct(state).length) return;
      const v = game.view(state, state.turn);
      const from = performance.now();
      game.think(v, 'sharp', rng);
      worst = Math.max(worst, performance.now() - from);
    });
    console.log(`Gin Rummy: slowest thought ${worst.toFixed(1)} ms`);
    // Generous, for a busy machine; it is a few milliseconds on a quiet one.
    expect(worst).toBeLessThan(500);
  });
  it('is on the list of games', () => expect(gameById('gin-rummy')).toBe(game));
});
