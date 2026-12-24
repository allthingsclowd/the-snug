import { describe, expect, it } from 'vitest';
import { IllegalMove, oldMaid as om, rankOf, seededRng } from '../src/index.ts';
import type { Card } from '../src/index.ts';

const game = om.oldMaid;
type State = om.State;
const cards = (text: string) => text.split(' ').filter(Boolean) as Card[];

/** Seat 0 to take, with seat 1's cards (or whoever is next) held out in the order written. */
function laid(hands: string[], fan: string, over: Partial<State> = {}): State {
  return {
    config: { players: hands.length, from: 'left' }, phase: 'take', turn: 0, hands: hands.map(cards), fan: cards(fan), down: [], sorting: [],
    taken: null, last: { t: 'deal', dealer: 0 }, goes: 0, loser: null, ...over,
  };
}

describe('Old Maid', () => {
  it('leaves out one queen, deals everything, then has each player put down their pairs, one at a time', () => {
    const rng = seededRng(4);
    let { state } = game.start({ players: 4, options: {} }, rng);
    expect(state.hands.flat()).toHaveLength(51);
    expect(state.hands.flat()).not.toContain('QC');
    const sizes = state.hands.map((h) => h.length).sort();
    expect(sizes).toEqual([12, 13, 13, 13]);
    const seen: number[] = [];
    while (state.phase === 'pairs') {
      const step = game.dealerActs(state, rng);
      state = step.state;
      const e = step.events[0]!;
      if (e.t !== 'pairs') throw new Error(e.t);
      seen.push(e.seat);
      for (const [a, b] of e.pairs) expect(rankOf(a)).toBe(rankOf(b));
      expect(new Set(state.hands[e.seat]!.map(rankOf)).size).toBe(state.hands[e.seat]!.length);
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(game.toAct(state)).toHaveLength(1);
  });

  it('starts at once if nobody was dealt a pair', () => {
    // A stand-in for chance that never swaps two cards leaves the pack in order, so eight players get no pairs at all.
    const { state } = game.start({ players: 8, options: {} }, { below: (n) => n - 1 });
    expect(state.phase).toBe('take');
    expect(state.fan.length).toBeGreaterThan(5);
    expect(game.toAct(state)).toHaveLength(1);
  });

  it('takes the card at the place tapped, shows it only to the two players, then puts down a pair', () => {
    const rng = seededRng(2);
    const step = game.play(laid(['4H 9C', '9D QS 2C', '2S 4D'], 'QS 9D 2C'), 0, { t: 'take', at: 1 });
    expect(step.events).toEqual([{ t: 'took', seat: 0, from: 1, out: false }]);
    expect(game.view(step.state, 0).you!.moved).toBe('9D');
    expect(game.view(step.state, 1).you!.moved).toBe('9D');
    expect(JSON.stringify([game.view(step.state, 2), game.view(step.state, null)])).not.toContain('9D');
    const pair = game.dealerActs(step.state, rng);
    expect(pair.events).toEqual([{ t: 'pair', seat: 0, pair: ['9C', '9D'], out: false }]);
    expect(game.toAct(pair.state)).toEqual([1]);
    expect(game.view(pair.state, 1).fan).toEqual({ seat: 2, count: 2 });
  });

  it('keeps an unmatched card without saying which it was', () => {
    const step = game.play(laid(['4H 9C', '9D QS 2C', '2S 4D'], 'QS 9D 2C'), 0, { t: 'take', at: 0 });
    const kept = game.dealerActs(step.state, seededRng(1));
    expect(kept.events).toEqual([{ t: 'no-pair', seat: 0 }]);
    expect(kept.state.hands[0]).toContain('QS');
  });

  it('skips players who are out, both to take and to take from', () => {
    // Seat 1 gives its last card and is safe; the next go is seat 2's, who takes from seat 0.
    const step = game.play(laid(['4H 9C', '2C', '2S 4D QS 9D'], '2C'), 0, { t: 'take', at: 0 });
    expect(step.events).toEqual([{ t: 'took', seat: 0, from: 1, out: true }]);
    const on = game.dealerActs(step.state, seededRng(1)).state;
    expect(game.toAct(on)).toEqual([2]);
    expect(game.view(on, 2).fan).toEqual({ seat: 0, count: 3 });
  });

  it('can take from the player before, as a house rule', () => {
    const s = laid(['4H 9C', '9D QS 2C', '2S 4D'], '4D 2S', { config: { players: 3, from: 'right' } });
    expect(game.view(s, 0).fan).toEqual({ seat: 2, count: 2 });
    const step = game.play(s, 0, { t: 'take', at: 0 });
    expect(step.events).toEqual([{ t: 'took', seat: 0, from: 2, out: false }]);
  });

  it('ends with one player left holding the odd queen, and nobody the winner', () => {
    const rng = seededRng(1);
    let step = game.play(laid(['9C', '9D QS'], '9D QS'), 0, { t: 'take', at: 0 });
    step = game.dealerActs(step.state, rng);
    expect(step.events).toEqual([{ t: 'pair', seat: 0, pair: ['9C', '9D'], out: true }]);
    expect(game.isOver(step.state)).toBe(false);
    step = game.dealerActs(step.state, rng);
    expect(step.events).toEqual([{ t: 'over', seat: 1, card: 'QS' }]);
    expect(game.view(step.state, 0)).toMatchObject({ winner: null, loser: 1, phase: 'over' });
  });

  it('shuffles the cards held out, so a place in the fan says nothing', () => {
    const at = [0, 0, 0];
    const s = laid(['4H 9C', '5D', '9D QS 2C 7H'], '5D');
    const taken = game.play(s, 0, { t: 'take', at: 0 }).state;
    for (let seed = 0; seed < 400; seed++) {
      const offered = game.dealerActs(taken, seededRng(seed)).state;
      // Seat 1 is out, so seat 2 takes from seat 0's three cards.
      expect(offered.fan.slice().sort()).toEqual(cards('4H 5D 9C').sort());
      at[offered.fan.indexOf('9C')]!++;
    }
    for (const n of at) expect(n).toBeGreaterThan(90);
  });

  it('refuses anything it did not offer', () => {
    const s = laid(['4H 9C', '9D QS 2C', '2S 4D'], 'QS 9D 2C');
    const bad: unknown[] = [null, undefined, 'take', 0, [], {}, { t: 'take' }, { t: 'take', at: 3 }, { t: 'take', at: -1 }, { t: 'take', at: 0.5 },
      { t: 'take', at: '0' }, { t: 'take', at: 'length' }, { t: 'ask', at: 0 }];
    for (const move of bad) expect(() => game.play(s, 0, move), JSON.stringify(move)).toThrow(IllegalMove);
    expect(() => game.play(s, 1, { t: 'take', at: 0 })).toThrow(IllegalMove);
  });
});

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

describe('whole games of Old Maid', () => {
  it('210 games keep the pack whole, give nothing away, never stick, and leave one queen', () => {
    let steps = 0;
    let longest = 0;
    for (let n = 0; n < 210; n++) {
      const rng = seededRng(n * 17 + 3);
      const players = 2 + (n % 7);
      let step = game.start({ players, options: { from: n % 2 ? 'left' : 'right' } }, rng);
      let turns = 0;
      for (;;) {
        const s = step.state;
        const down = s.down.flatMap((d) => d.pair);
        const all = [...s.hands.flat(), ...down];
        if (all.length !== 51 || new Set(all).size !== 51) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        const open = new Set<string>([...down, ...(s.last.t === 'over' ? [s.last.card] : [])]);
        if (cardsIn(step.events).some((c) => !open.has(c))) throw new Error(`Game ${n}: the table was told too much`);
        for (const seat of [null, ...s.hands.keys()]) {
          const mine = new Set<string>(seat === null ? [] : s.hands[seat]);
          if (s.taken && s.taken.from === seat) mine.add(s.taken.card);
          const v = game.view(s, seat);
          const leaked = cardsIn(v).filter((c) => !mine.has(c) && !open.has(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
          // The player whose cards are held out isn't shown their shuffled order either.
          if (v.you) expect(v.you.hand).toEqual(game.view({ ...s, hands: s.hands.map((h) => [...h].reverse()) }, seat).you!.hand);
        }
        if (game.isOver(s)) break;
        if (++turns > 5000) throw new Error(`Game ${n} never ends`);
        steps++;
        if (game.dealerDue(s)) step = game.dealerActs(s, rng);
        else {
          const [seat, ...more] = game.toAct(s);
          if (more.length || game.moves(s, seat!).length === 0) throw new Error(`Game ${n}: stuck, or two to act`);
          for (let i = 0; i < players; i++) if (i !== seat && game.moves(s, i).length) throw new Error(`Game ${n}: seat ${i} could move out of turn`);
          step = game.play(s, seat!, game.think(game.view(s, seat!), n % 2 ? 'gentle' : 'sharp', rng));
        }
      }
      longest = Math.max(longest, turns);
      expect(step.state.hands.flat().map(rankOf)).toEqual(['Q']);
      expect(step.state.hands[step.state.loser!]).toHaveLength(1);
    }
    console.log(`Old Maid: 210 games, ${steps} steps, longest ${longest}`);
  });
});
