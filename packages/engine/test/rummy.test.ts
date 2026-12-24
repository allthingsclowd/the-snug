import { describe, expect, it } from 'vitest';
import { fullDeck, gameById, IllegalMove, rummy, seededRng } from '../src/index.ts';
import { cards, cardsIn, playOut } from './table-games.ts';
import type { Player } from './table-games.ts';

type State = rummy.State;
const game = rummy.rummy;
const COUNT = Number(process.env.SNUG_GAMES ?? 200);
const rng = seededRng(1);

/** Mary (seat 0) has drawn and may play. Everything not named is in the pack. */
function table(hands: string[], over: Partial<State> = {}, options = {}, melds: string[] = []): State {
  const { state } = game.start({ players: hands.length, options }, seededRng(4));
  const held = hands.map(cards);
  const down = melds.map(cards);
  const rest = fullDeck().filter((c) => !held.flat().includes(c) && !down.flat().includes(c));
  return {
    ...state, phase: 'play', turn: 0, dealer: hands.length - 1, hands: held, discards: rest.slice(0, 1), stock: rest.slice(1),
    melds: down.map((m, id) => ({ id, kind: rummy.kindOf(m), cards: m, by: 1 })), ...over,
  };
}

describe('the deal', () => {
  it.each([[2, 10], [3, 7], [4, 7], [5, 6], [6, 6]])('for %i players is %i cards each', (players, each) => {
    const { state } = game.start({ players, options: {} }, seededRng(players));
    expect(state.hands.map((h) => h.length)).toEqual(Array(players).fill(each));
    expect(state.turn).toBe((state.dealer + 1) % players);
    expect(state.stock).toHaveLength(52 - players * each - 1);
  });
});

describe('a turn', () => {
  it('starts with a card from the pack or the pile, and one from the pile stays for the turn', () => {
    const s = table(['2C 9D KS', '3H 4H 8S'], { phase: 'draw' });
    expect(game.moves(s, 0)).toEqual([{ t: 'draw', from: 'pile' }, { t: 'draw', from: 'pack' }]);
    const top = s.discards.at(-1)!;
    const { state } = game.play(s, 0, { t: 'draw', from: 'pile' });
    expect(() => game.play(state, 0, { t: 'discard', card: top })).toThrow(IllegalMove);
    expect(game.play(state, 0, { t: 'discard', card: 'KS' }).state.turn).toBe(1);
  });
  it('allows several melds, adding to anyone’s, and going out without a last throw', () => {
    let s = table(['5H 6H 7H 9C 9D 9S KC', '3H 4H 8S'], {}, {}, ['10C JC QC']);
    ({ state: s } = game.play(s, 0, { t: 'meld', cards: cards('7H 5H 6H') }));
    ({ state: s } = game.play(s, 0, { t: 'meld', cards: cards('9C 9D 9S') }));
    const { state, events } = game.play(s, 0, { t: 'layoff', card: 'KC', meld: 0 });
    expect(state.melds.map((m) => m.cards)).toEqual([cards('10C JC QC KC'), cards('5H 6H 7H'), cards('9C 9D 9S')]);
    expect(events.at(-1)).toEqual({ t: 'out', seat: 0 });
    const shown = game.dealerActs(state, rng).state;
    expect(game.view(state, 0).shown).toBeNull();
    expect(game.view(shown, 0).shown![1]).toEqual({ seat: 1, cards: cards('3H 4H 8S'), points: 15 });
    expect(game.dealerActs(shown, rng).state.scores).toEqual([15, 0]);
  });
  it('keeps to the stricter house rules when they are chosen', () => {
    const strict = { melds: 'one', adding: 'own' };
    let s = table(['5H 6H 7H 9C 9D 9S KC 2D', '3H 4H 8S'], {}, strict, ['10C JC QC']);
    expect(game.moves(s, 0).some((m) => m.t === 'layoff')).toBe(false);
    ({ state: s } = game.play(s, 0, { t: 'meld', cards: cards('5H 6H 7H') }));
    expect(game.moves(s, 0).some((m) => m.t === 'meld')).toBe(false);
    expect(game.moves(s, 0)).toContainEqual({ t: 'layoff', card: 'KC', meld: 0 });
  });
  it('plays aces low, or high as well under the house rule, when they cost fifteen', () => {
    const hand = ['QS KS AS 4D', 'AH 3C'];
    expect(game.moves(table(hand), 0).some((m) => m.t === 'meld')).toBe(false);
    const high = table(hand, {}, { aces: 'both' });
    expect(game.moves(high, 0)).toContainEqual({ t: 'meld', cards: cards('QS KS AS') });
    let s = game.play(high, 0, { t: 'meld', cards: cards('QS KS AS') }).state;
    s = game.play(s, 0, { t: 'discard', card: '4D' }).state;
    s = game.dealerActs(game.dealerActs(s, rng).state, rng).state;
    expect(s.scores).toEqual([18, 0]);
  });
  it('never leaves someone holding only a card they may not throw', () => {
    const s = table(['5H 6H 7H 2C', '3H 4H'], { drawn: { card: '2C', from: 'pile' }, picked: [cards('2C'), []] });
    const { state } = game.play(s, 0, { t: 'meld', cards: cards('5H 6H 7H') });
    expect(game.moves(state, 0)).toEqual([{ t: 'discard', card: '2C' }]);
  });
  it('refuses nonsense', () => {
    const s = table(['5H 6H 7H 9C KC', '3H 4H 8S'], {}, {}, ['10C JC QC']);
    for (const bad of [null, 3, {}, { t: 'meld' }, { t: 'meld', cards: 'x' }, { t: 'meld', cards: cards('5H 5H 6H') }, { t: 'meld', cards: cards('5H 6H 9C') },
      { t: 'meld', cards: cards('3H 4H 5H') }, { t: 'layoff', card: 'KC', meld: 5 }, { t: 'layoff', card: 'KC', meld: '0' }, { t: 'layoff', card: '9D', meld: 0 },
      { t: 'discard', card: '3H' }, { t: 'draw', from: 'pack' }]) expect(() => game.play(s, 0, bad)).toThrow(IllegalMove);
    expect(() => game.play(s, 1, { t: 'discard', card: '3H' })).toThrow(IllegalMove);
  });
});

describe('when the pack runs out', () => {
  const s = table(['2C 9D KS', '3H 5H 8S']);
  const spent: State = { ...s, stock: [], discards: [...s.discards, ...s.stock] };
  it('turns the pile over, shuffled, leaving its top card', () => {
    const after = game.play(spent, 0, { t: 'discard', card: 'KS' }).state;
    expect(after.phase).toBe('turnover');
    const { state } = game.dealerActs(after, rng);
    expect(state.discards).toEqual(['KS']);
    expect(state.stock).toHaveLength(46);
    expect(game.toAct(state)).toEqual([1]);
  });
  it('ends the deal the third time, and the lowest hand scores the differences', () => {
    let after = game.play({ ...spent, turnovers: 2 }, 0, { t: 'discard', card: 'KS' }).state;
    expect(after.phase).toBe('blocked');
    after = game.dealerActs(game.dealerActs(after, rng).state, rng).state;
    // Mary holds 2 + 9, Pat 3 + 5 + 8.
    expect(after.scores).toEqual([5, 0]);
    expect(after.lastDeal!.out).toBeNull();
  });
  it('shares the points between two equal lowest hands', () => {
    const three = table(['2C 9D KS', '3H 8S', '10D JD'], { phase: 'shown', hands: [cards('2C 9D'), cards('3H 8S'), cards('10D JD')] });
    expect(game.dealerActs(three, rng).state.scores).toEqual([4, 4, 0]);
  });
});

describe('whole games', () => {
  it(`plays ${COUNT} with every card accounted for and nothing given away`, () => {
    let steps = 0;
    let most = 0;
    const seen = { turnover: 0, blocked: 0, out: 0, layoff: 0 };
    for (let n = 0; n < COUNT; n++) {
      const r = seededRng(n);
      const players = 2 + (n % 5);
      const options = Object.fromEntries(game.options.map((o) => [o.id, o.choices[r.below(o.choices.length)]!.value]));
      const kinds = Array.from({ length: players }, (): Player => (['random', 'random', 'gentle', 'sharp'] as const)[r.below(4)]!);
      playOut(game, kinds, n * 17 + 3, options, ({ state: s, events, before, seat, move }) => {
        steps++;
        most = Math.max(most, s.melds.length);
        const all = [...s.hands.flat(), ...s.stock, ...s.discards, ...s.melds.flatMap((m) => m.cards)];
        if (all.length !== 52 || new Set(all).size !== 52) throw new Error(`Game ${n}: the pack isn't whole`);
        // The last thing thrown, and the melds, were seen by all; so was anything taken from the pile.
        const open = ['shown', 'dealt', 'over'].includes(s.phase);
        const table = new Set([...s.discards, ...s.picked.flat(), ...s.melds.flatMap((m) => m.cards), ...(open ? s.hands.flat() : [])]);
        for (let at = -1; at < players; at++) {
          const mine = at < 0 ? [] : s.hands[at]!;
          const leaked = cardsIn(game.view(s, at < 0 ? null : at)).filter((c) => !table.has(c) && !mine.includes(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${at} was shown ${leaked}`);
        }
        const told = cardsIn(events).filter((c) => !table.has(c));
        if (told.length) throw new Error(`Game ${n}: the table was told about ${told}`);
        for (const e of events) {
          if (e.t in seen) seen[e.t as 'out']++;
          if (e.t === 'shown' && e.out === null) seen.blocked++;
          if (e.t === 'dealt-out') expect(s.scores).toEqual(before!.scores.map((b, i) => b + e.summary.points[i]!));
        }
        if (seat !== null && (move as { t: string }).t !== 'draw') expect(s.hands[seat]!.length).toBeLessThan(before!.hands[seat]!.length);
        if (n % 20 === 0) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
      });
    }
    console.log(`Rummy: ${COUNT} games, ${steps} steps, at most ${most} melds on the table`, seen);
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(0);
  }, Math.max(60_000, COUNT * 300));
});

describe('computer players', () => {
  const share = (hero: Player, rest: Player, games: number, players: number) => {
    let won = 0;
    for (let i = 0; i < games; i++) {
      const seats: Player[] = Array(players).fill(rest);
      seats[i % players] = hero;
      if (playOut(game, seats, 900 + i).winner === i % players) won++;
    }
    return won;
  };
  it('sharp beats random far more often than chance, and holds its own against gentle', () => {
    const overRandom = share('sharp', 'random', 40, 4);
    const overGentle = share('sharp', 'gentle', 80, 2);
    console.log(`Rummy: sharp won ${overRandom} of 40 against three random players, ${overGentle} of 80 against one gentle`);
    expect(overRandom).toBeGreaterThan(24);
    expect(overGentle).toBeGreaterThan(40);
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
    console.log(`Rummy: slowest thought ${worst.toFixed(1)} ms`);
    expect(worst).toBeLessThan(500);
  });
  it('is on the list of games', () => expect(gameById('rummy')).toBe(game));
});
