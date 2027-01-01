import { describe, expect, it } from 'vitest';
import { IllegalMove, brag, fullDeck, gameById, gameName, seededRng } from '../src/index.ts';
import type { Card } from '../src/index.ts';
import { cards, cardsIn, playOut } from './table-games.ts';
import type { Player } from './table-games.ts';

const game = brag.bastardBrag;
type State = brag.State;
const COUNT = Number(process.env.SNUG_GAMES ?? 200);

/** A deal laid out by hand: seat 0 to go, everyone past their first go, and the last seat dealing. '-' is a player who is out. */
function laid(hands: string, middle = '2C 7D JS', over: Partial<State> = {}): State {
  const held = hands.split(' / ').map((h) => (h === '-' ? [] : cards(h)));
  const used = new Set<Card>([...held.flat(), ...cards(middle)]);
  return {
    config: { players: held.length, lives: 3 }, phase: 'choose', round: 1, dealer: held.length - 1, turn: 0, hands: held, middle: cards(middle),
    stock: fullDeck().filter((c) => !used.has(c)), lives: held.map((h) => (h.length ? 3 : 0)), did: held.map(() => 'swapped'),
    knocked: null, lost: [], last: { t: 'deal', dealer: held.length - 1, first: 0, round: 1 }, goes: 0, goesThisDeal: held.length, winner: null, ...over,
  };
}
const kinds = (s: State, seat: number) => [...new Set(game.moves(s, seat).map((m) => m.t))].sort();
const deal = (s: State) => game.dealerActs(s, seededRng(1));
const beats = (a: string, b: string) => brag.score(cards(a)) > brag.score(cards(b));

describe('hands at Bastard Brag', () => {
  it('rank from three of a kind down to a high card', () => {
    const best = ['3C 3D 3H', 'AC AD AH', 'KC KD KH', '2C 2D 2H', 'AH 2H 3H', 'QH KH AH', 'JH QH KH', '2H 3H 4H', 'AC 2D 3H', 'QC KD AH', '2C 3D 4H',
      '2S 9S AS', '2S 3S 5S', 'AC AD KH', 'AC AD 2H', '2C 2D AH', '2C 2D 3H', 'AC KD JH', '2C 3D 5H'];
    for (const [i, hand] of best.slice(1).entries()) expect(beats(best[i]!, hand), `${best[i]} over ${hand}`).toBe(true);
  });
  it('do not care about suits, or the order the cards are held in', () => {
    expect(brag.score(cards('AC KD JH'))).toBe(brag.score(cards('JS AD KC')));
    expect(brag.score(cards('3H AH 2H'))).toBe(brag.score(cards('AS 2S 3S')));
  });
  it('do not run round the corner', () => {
    expect(brag.score(cards('KC AD 2H'))).toBeLessThan(brag.score(cards('2C 2D 3H')));
  });
  it('have names people use', () => {
    expect(['3C 3D 3H', 'AH 2H 3H', 'QC KD AH', '9C 10D JH', '2S 9S KS', '6C 6D AH', 'AC KD JH'].map((h) => brag.handName(cards(h)))).toEqual([
      'three threes', 'a running flush, ace to three', 'a run, queen to ace', 'a run, nine to jack', 'a flush, king high', 'a pair of sixes', 'ace high']);
  });
});

describe('Bastard Brag', () => {
  it('goes by its clean name with children about', () => {
    expect(gameName(gameById('bastard-brag'))).toBe('Bastard Brag');
    expect(gameName(gameById('bastard-brag'), true)).toBe('Stop the Bus');
  });

  it('deals three cards and three lives each, and three face up in the middle, and starts on the dealer’s left', () => {
    const { state, events } = game.start({ players: 5, options: {} }, seededRng(4));
    expect(state.hands.map((h) => h.length)).toEqual([3, 3, 3, 3, 3]);
    expect(state.middle).toHaveLength(3);
    expect(state.lives).toEqual([3, 3, 3, 3, 3]);
    expect(state.turn).toBe((state.dealer + 1) % 5);
    expect(events).toEqual([{ t: 'deal', dealer: state.dealer, first: state.turn, round: 1 }]);
    expect(game.view(state, null).middle).toEqual(state.middle);
  });

  it('has everyone swap on their first go: no knocking, and no passing', () => {
    const s = laid('4C 5D 9H / 6C 6D 8H', undefined, { did: [null, null] });
    expect(kinds(s, 0)).toEqual(['all', 'swap']);
    expect(game.moves(s, 0)).toHaveLength(10);
    expect(() => game.play(s, 0, { t: 'knock' })).toThrow(IllegalMove);
    expect(() => game.play(s, 0, { t: 'keep' })).toThrow(IllegalMove);
  });

  it('after that you swap or knock, and still can’t pass', () => {
    const s = laid('4C 5D 9H / 6C 6D 8H');
    expect(kinds(s, 0)).toEqual(['all', 'knock', 'swap']);
    expect(() => game.play(s, 0, { t: 'keep' })).toThrow(IllegalMove);
  });

  it('swaps one card with the middle, for everyone to see', () => {
    const { state, events } = game.play(laid('4C 5D 9H / 6C 6D 8H', '2C 7D JS'), 0, { t: 'swap', give: '5D', take: 'JS' });
    expect(state.hands[0]).toEqual(['4C', 'JS', '9H']);
    expect(state.middle).toEqual(['2C', '7D', '5D']);
    expect(events).toEqual([{ t: 'swap', seat: 0, give: '5D', take: 'JS' }]);
    expect(game.toAct(state)).toEqual([1]);
  });

  it('or swaps all three, but never two', () => {
    const s = laid('4C 5D 9H / 6C 6D 8H', '2C 7D JS');
    const { state, events } = game.play(s, 0, { t: 'all' });
    expect(state.hands[0]).toEqual(['2C', '7D', 'JS']);
    expect(state.middle).toEqual(['4C', '5D', '9H']);
    expect(events).toEqual([{ t: 'all', seat: 0 }]);
    expect(() => game.play(s, 0, { t: 'swap', give: ['4C', '5D'], take: ['2C', '7D'] })).toThrow(IllegalMove);
  });

  it('gives everyone else one more go after a knock, when they may also stay as they are', () => {
    let { state, events } = game.play(laid('4C 5D 9H / 6C 6D 8H / 10C KD KH'), 0, { t: 'knock' });
    expect(events).toEqual([{ t: 'knock', seat: 0, left: [1, 2] }]);
    expect(kinds(state, 1)).toEqual(['all', 'keep', 'swap']);
    ({ state } = game.play(state, 1, { t: 'swap', give: '8H', take: '2C' }));
    ({ state } = game.play(state, 2, { t: 'keep' }));
    expect(game.toAct(state)).toEqual([]);
    expect(game.dealerDue(state)).toBe(true);
  });

  it('then shows every hand, and the worst loses a life', () => {
    const { state, events } = deal(laid('4C 5D 9H / 6C 6D 8H / 10C KD KH', undefined, { phase: 'show', knocked: 2 }));
    expect(events[0]).toMatchObject({ t: 'show', lost: [0], out: [], saved: false });
    expect(state.lives).toEqual([2, 3, 3]);
    expect(game.view(state, null).seats.map((s) => s.hand)).toEqual(state.hands);
  });

  it('costs whoever knocked the life, if theirs is the worst', () => {
    expect(deal(laid('4C 5D 9H / 6C 6D 8H', undefined, { phase: 'show', knocked: 0 })).state.lives).toEqual([2, 3]);
  });

  it('costs everyone who ties for worst a life', () => {
    expect(deal(laid('4C 5D 9H / 4D 5H 9S / 6C 6D 8H', undefined, { phase: 'show' })).state.lives).toEqual([2, 2, 3]);
  });

  it('spares everyone if the last players would all go out together', () => {
    const { state, events } = deal(laid('- / 4C 5D 9H / 4D 5H 9S', undefined, { phase: 'show', lives: [0, 1, 1] }));
    expect(events[0]).toMatchObject({ lost: [1, 2], out: [], saved: true });
    expect(state.lives).toEqual([0, 1, 1]);
    expect(deal(state).events[0]).toMatchObject({ t: 'deal' });
  });

  it('skips players who are out, and passes the deal to the next one still in', () => {
    const { state, events } = game.play(laid('4C 5D 9H / - / 6C 6D 8H'), 0, { t: 'knock' });
    expect(game.toAct(state)).toEqual([2]);
    expect(events).toEqual([{ t: 'knock', seat: 0, left: [2] }]);
    const shown = deal(laid('9C 9D 9H / QC QD 9S / KC KD 8H / 2H 4S 5S', undefined, { phase: 'show', lives: [3, 3, 1, 1], dealer: 2 }));
    expect(shown.events[0]).toMatchObject({ lost: [3], out: [3] });
    // Not out until the cards have been read, so the table waits for them like anyone else.
    expect(game.view(shown.state, 3).seats[3]).toMatchObject({ lives: 0, out: false });
    const next = deal(shown.state);
    expect(next.events).toEqual([{ t: 'deal', dealer: 0, first: 1, round: 2 }]);
    expect(next.state.hands[3]).toEqual([]);
    expect(next.state.did).toEqual([null, null, null, null]);
    expect(next.state.knocked).toBeNull();
    expect(game.view(next.state, 3).seats[3]).toMatchObject({ cards: 0, out: true });
  });

  it('is won by the last player with a life left', () => {
    const shown = deal(laid('- / 4C 5D 9H / 6C 6D 8H', undefined, { phase: 'show', lives: [0, 1, 2] }));
    expect(game.isOver(shown.state)).toBe(false);
    const over = deal(shown.state);
    expect(over.events).toEqual([{ t: 'over', seat: 2, lives: 2 }]);
    expect(game.view(over.state, 0)).toMatchObject({ winner: 2, phase: 'over', turn: null });
  });

  it('refuses anything it did not offer', () => {
    const s = laid('4C 5D 9H / 6C 6D 8H');
    for (const move of [null, undefined, 'knock', 0, [], {}, { t: 'pass' }, { t: 'swap' }, { t: 'swap', give: '6C', take: '2C' }, { t: 'swap', give: '4C', take: '5D' }]) {
      expect(() => game.play(s, 0, move), JSON.stringify(move)).toThrow(IllegalMove);
    }
    expect(() => game.play(s, 1, { t: 'knock' })).toThrow(IllegalMove);
    expect(() => game.play({ ...s, phase: 'dealt' }, 0, { t: 'all' })).toThrow(IllegalMove);
    expect(() => deal(s)).toThrow(IllegalMove);
    expect(() => game.start({ players: 9, options: {} }, seededRng(1))).toThrow(RangeError);
  });
});

describe('computer players at Bastard Brag', () => {
  const sharp = (s: State) => game.think(game.view(s, 0), 'sharp', seededRng(1));

  it('take the card that makes a hand, and knock on a good one', () => {
    expect(sharp(laid('9C 9D 4H / 6C 6D 8H', '9S 7D JS'))).toEqual({ t: 'swap', give: '4H', take: '9S' });
    expect(sharp(laid('9C 9D 9H / 6C 6D 8H', '2S 7D JS'))).toEqual({ t: 'knock' });
  });
  it('take all three when the middle is better than anything they could make', () => {
    expect(sharp(laid('2C 5D 9H / 6C 6D 8H', 'QS QD QH')).t).toBe('all');
  });
  it('stay as they are on the last go, if a swap would only make things worse', () => {
    expect(sharp(laid('8C 9C 10C / 6C 6D 8H', '2S 7D JS', { knocked: 1 }))).toEqual({ t: 'keep' });
  });

  it('play better when sharp than when gentle, and both better than chance', () => {
    const wins = (levels: Player[]) => {
      let won = 0;
      for (let n = 0; n < 600; n++) {
        const me = n % levels.length;
        const seats = levels.map((_, i) => levels[(i - me + levels.length) % levels.length]!);
        if (playOut(game, seats, n).winner === me) won++;
      }
      return won / 600;
    };
    const result = { gentle: wins(['gentle', 'random', 'random', 'random']), sharp: wins(['sharp', 'gentle', 'gentle', 'gentle']) };
    console.log('Bastard Brag, wins out of four players:', result);
    expect(result.gentle).toBeGreaterThan(0.35);
    expect(result.sharp).toBeGreaterThan(0.3);
  }, 60_000);
});

describe('whole games of Bastard Brag', () => {
  it('keep the pack whole, give nothing away, never stick, and leave one winner', () => {
    let longest = 0;
    let longestRound = 0;
    for (let n = 0; n < COUNT; n++) {
      const players = 2 + (n % 7);
      const seats = Array.from({ length: players }, (_, i): Player => (['gentle', 'sharp', 'random'] as const)[(n + i) % 3]!);
      let steps = 0;
      let inRound = 0;
      const end = playOut(game, seats, n * 17 + 3, { lives: ['3', '5', '1'][n % 3]! }, ({ state: s, events }) => {
        steps++;
        inRound = events[0]!.t === 'deal' ? 0 : inRound + 1;
        longestRound = Math.max(longestRound, inRound);
        const all = [...s.hands.flat(), ...s.middle, ...s.stock];
        if (all.length !== 52 || new Set(all).size !== 52) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        if (s.phase !== 'over') s.hands.forEach((h, i) => { if (h.length !== 0 && h.length !== 3) throw new Error(`Game ${n}: seat ${i} holds ${h.length}`); });
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        const facedUp = s.phase === 'dealt' || s.phase === 'over';
        // The card last taken was lying face up until then, so naming it tells nobody anything.
        const open = new Set<Card>([...s.middle, ...(facedUp ? s.hands.flat() : []), ...(s.last.t === 'swap' ? [s.last.take] : [])]);
        for (const c of cardsIn(events)) if (!open.has(c)) throw new Error(`Game ${n}: the table was told too much`);
        for (const seat of [null, ...s.hands.keys()]) {
          const mine = new Set<Card>(seat === null ? [] : s.hands[seat]);
          const leaked = cardsIn(game.view(s, seat)).filter((c) => !mine.has(c) && !open.has(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
        }
      });
      longest = Math.max(longest, steps);
      expect(end.lives.filter((l) => l > 0)).toHaveLength(1);
      expect(end.lives[end.winner!]).toBeGreaterThan(0);
    }
    console.log(`Bastard Brag: ${COUNT} games, longest ${longest} steps, longest round ${longestRound}`);
  }, 600_000);

  it('do not drag on when only computers are left', () => {
    for (let n = 0; n < 60; n++) {
      let goes = 0;
      playOut(game, Array.from({ length: 2 + (n % 7) }, (): Player => (n % 2 ? 'sharp' : 'gentle')), n, {}, ({ state, events }) => {
        goes = events[0]!.t === 'deal' ? 0 : goes + 1;
        if (goes > state.config.players * 7) throw new Error(`Game ${n}: nobody has knocked after ${goes} goes`);
      });
    }
  }, 60_000);
});
