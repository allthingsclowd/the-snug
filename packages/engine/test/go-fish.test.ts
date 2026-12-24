import { describe, expect, it } from 'vitest';
import { IllegalMove, fullDeck, goFish as gf, rankOf, seededRng } from '../src/index.ts';
import type { BotLevel, Card, Rank, Rng } from '../src/index.ts';

const game = gf.goFish;
type State = gf.State;
const cards = (text: string) => text.split(' ').filter(Boolean) as Card[];
const rng = seededRng(1);

/** A table laid out by hand, seat 0 to ask. Cards not named are in books already made, unless that breaks a rank. */
function laid(hands: string[], pool: string, over: Partial<State> = {}): State {
  return {
    config: { players: hands.length, ending: 'all', next: 'left' }, phase: 'ask', turn: 0, hands: hands.map(cards), pool: cards(pool),
    books: [], ask: null, drew: null, last: { t: 'deal', dealer: 0, first: 0, each: 5 }, goes: 0,
    known: hands.map(() => ({})), lacks: hands.map(() => []), winners: [], ...over,
  };
}
const ask = (s: State, seat: number, to: number, rank: Rank) => game.play(s, seat, { t: 'ask', to, rank });
const next = (s: State) => game.dealerActs(s, rng);

describe('Go Fish', () => {
  it('deals seven each to two players and five each to more', () => {
    for (const [players, each] of [[2, 7], [3, 5], [6, 5]] as const) {
      const { state } = game.start({ players, options: {} }, seededRng(players));
      expect(state.hands.map((h) => h.length)).toEqual(Array(players).fill(each));
      expect(state.pool.length).toBe(52 - players * each);
    }
    expect(() => game.start({ players: 7, options: {} }, rng)).toThrow(RangeError);
  });

  it('hands over every card of the rank, and gives another go', () => {
    let s = laid(['7H 2C', '7C 7D 9S', '3C'], 'KC');
    const step = ask(s, 0, 1, '7');
    expect(step.events).toEqual([{ t: 'ask', seat: 0, to: 1, rank: '7' }]);
    expect(game.toAct(step.state)).toEqual([]);
    const gave = next(step.state);
    expect(gave.events).toEqual([{ t: 'gave', seat: 0, to: 1, rank: '7', cards: ['7C', '7D'] }]);
    s = gave.state;
    expect(s.hands).toEqual([['7H', '2C', '7C', '7D'], ['9S'], ['3C']]);
    expect(game.toAct(s)).toEqual([0]);
  });

  it('goes fishing for a no, keeps the card secret, and passes to the left', () => {
    let step = next(ask(laid(['7H 2C', '9S', '3C'], 'KC 4D'), 0, 1, '7').state);
    expect(step.events[0]).toMatchObject({ t: 'go-fish', poolEmpty: false });
    step = next(step.state);
    expect(step.events).toEqual([{ t: 'drew', seat: 0, rank: '7', card: null }]);
    expect(game.view(step.state, 0).you!.drew).toBe('KC');
    for (const other of [1, 2, null]) expect(JSON.stringify(game.view(step.state, other))).not.toContain('KC');
    expect(game.toAct(step.state)).toEqual([1]);
  });

  it('shows the card and gives another go for fishing out the rank asked for', () => {
    const step = next(next(ask(laid(['7H 2C', '9S', '3C'], '7D 4D'), 0, 1, '7').state).state);
    expect(step.events).toEqual([{ t: 'drew', seat: 0, rank: '7', card: '7D' }]);
    expect(game.toAct(step.state)).toEqual([0]);
  });

  it('can pass the go to the player who was asked, as a house rule', () => {
    const s = laid(['7H 2C', '9S', '3C'], 'KC 4D', { config: { players: 3, ending: 'all', next: 'asked' } });
    expect(game.toAct(next(next(ask(s, 0, 2, '7').state).state).state)).toEqual([2]);
  });

  it('puts down a book as a step of its own, and refills an empty hand from the pool', () => {
    let step = next(ask(laid(['7H 7S', '7C 7D', '3C'], 'KC 4D'), 0, 1, '7').state);
    expect(step.events[0]!.t).toBe('gave');
    step = next(step.state);
    expect(step.events).toEqual([{ t: 'book', seat: 0, rank: '7' }]);
    expect(game.view(step.state, null).scores).toEqual([1, 0, 0]);
    step = next(step.state);
    expect(step.events).toEqual([{ t: 'refill', seat: 0, count: 2 }]);
    expect(step.state.hands[1]).toEqual([]);
    // The pool is empty now, so seat 1 is out, can't be asked, and is skipped.
    expect(game.moves(step.state, 0).every((m) => m.to === 2)).toBe(true);
    const missed = next(ask(step.state, 0, 2, 'K').state);
    expect(missed.events[0]).toMatchObject({ t: 'go-fish', poolEmpty: true });
    expect(game.toAct(missed.state)).toEqual([2]);
  });

  it('stops early under the shorter house rule', () => {
    const s = laid(['7H 7S 2C', '7C 7D', '3C'], 'KC 4D', { config: { players: 3, ending: 'first', next: 'left' } });
    const book = next(next(ask(s, 0, 1, '7').state).state);
    const over = next(book.state);
    expect(over.events).toEqual([{ t: 'over', winners: [0], books: 1 }]);
    expect(game.isOver(over.state)).toBe(true);
    expect(game.view(over.state, null).winner).toBe(0);
  });

  it('has no single winner when books are tied, and names everyone who tied', () => {
    const ranks: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'];
    const books = ranks.map((rank, i) => ({ seat: i < 6 ? 1 : i < 11 ? 0 : 2, rank }));
    let step = next(ask(laid(['KH KS', 'KC KD', ''], '', { books }), 0, 1, 'K').state);
    step = next(next(step.state).state);
    expect(step.events).toEqual([{ t: 'over', winners: [0, 1], books: 6 }]);
    expect(game.view(step.state, 0)).toMatchObject({ winner: null, winners: [0, 1] });
  });

  it('refuses anything it did not offer', () => {
    const s = laid(['7H 2C', '9S', '3C'], 'KC 4D');
    const bad: unknown[] = [null, undefined, 'ask', 7, [], {}, { t: 'ask' }, { t: 'ask', to: 1, rank: 'K' }, { t: 'ask', to: 0, rank: '7' },
      { t: 'ask', to: 3, rank: '7' }, { t: 'ask', to: -1, rank: '7' }, { t: 'ask', to: '1', rank: '7' }, { t: 'ask', to: 1, rank: 7 }, { t: 'take', at: 0 }];
    for (const move of bad) expect(() => game.play(s, 0, move), JSON.stringify(move)).toThrow(IllegalMove);
    expect(() => ask(s, 1, 0, '9')).toThrow(IllegalMove);
  });
});

type Player = BotLevel | 'random';
function choose(kind: Player, s: State, seat: number, r: Rng) {
  const v = game.view(s, seat);
  return kind === 'random' ? v.you!.moves[r.below(v.you!.moves.length)]! : game.think(v, kind, r);
}

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

describe('whole games of Go Fish', () => {
  it('200 random games keep the pack whole, give nothing away, never stick, and end', () => {
    let steps = 0;
    let longest = 0;
    for (let n = 0; n < 200; n++) {
      const r = seededRng(n * 31 + 7);
      const players = 2 + (n % 5);
      const options = { ending: n % 3 ? 'all' : 'first', next: n % 2 ? 'left' : 'asked' };
      let step = game.start({ players, options }, r);
      let turns = 0;
      for (;;) {
        const s = step.state;
        const all = [...s.hands.flat(), ...s.pool, ...s.books.flatMap((b) => fullDeck().filter((c) => rankOf(c) === b.rank))];
        if (all.length !== 52 || new Set(all).size !== 52) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        if (n % 10 === 0) expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        // What everyone may see: cards handed over or shown in this very step. Books are ranks, not cards.
        const open = new Set<string>(s.last.t === 'gave' ? s.last.cards : s.last.t === 'drew' && s.last.card ? [s.last.card] : []);
        if (cardsIn(step.events).some((c) => !open.has(c))) throw new Error(`Game ${n}: the table was told too much`);
        for (const seat of [null, ...s.hands.keys()]) {
          const mine = new Set<string>(seat === null ? [] : s.hands[seat]);
          const leaked = cardsIn(game.view(s, seat)).filter((c) => !mine.has(c) && !open.has(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
        }
        // What computers remember must be true: never more than a hand holds, never a rank it has.
        s.hands.forEach((h, i) => {
          for (const [rank, k] of Object.entries(s.known[i]!)) if (h.filter((c) => rankOf(c) === rank).length < k) throw new Error(`Game ${n}: wrong about what seat ${i} has`);
          if (h.some((c) => s.lacks[i]!.includes(rankOf(c)) && !(s.drew?.seat === i) && !(s.known[i]![rankOf(c)]))) throw new Error(`Game ${n}: wrong about what seat ${i} lacks`);
        });
        if (game.isOver(s)) break;
        if (++turns > 5000) throw new Error(`Game ${n} never ends`);
        steps++;
        if (game.dealerDue(s)) step = game.dealerActs(s, r);
        else {
          const [seat, ...more] = game.toAct(s);
          if (more.length || game.moves(s, seat!).length === 0) throw new Error(`Game ${n}: stuck, or two to act`);
          for (let i = 0; i < players; i++) if (i !== seat && game.moves(s, i).length) throw new Error(`Game ${n}: seat ${i} could move out of turn`);
          step = game.play(s, seat!, choose('random', s, seat!, r));
        }
      }
      longest = Math.max(longest, turns);
      const v = game.view(step.state, null);
      if (options.ending === 'all') expect(v.scores.reduce((a, b) => a + b)).toBe(13);
      expect(step.events.at(-1)).toMatchObject({ t: 'over', winners: v.winners });
      expect(v.winner === null).toBe(v.winners.length > 1);
    }
    console.log(`Go Fish: 200 games, ${steps} steps, longest ${longest}`);
  });

  const match = (kinds: Player[], seed: number) => {
    const r = seededRng(seed);
    let s = game.start({ players: kinds.length, options: {} }, r).state;
    let steps = 0;
    for (; !game.isOver(s) && steps < 5000; steps++) {
      s = (game.dealerDue(s) ? game.dealerActs(s, r) : game.play(s, s.turn, choose(kinds[s.turn]!, s, s.turn, r))).state;
    }
    return { winners: s.winners, over: game.isOver(s), steps };
  };

  it('a sharp player beats three random ones, and three gentle ones, far more often than chance', () => {
    for (const other of ['random', 'gentle'] as const) {
      let wins = 0;
      for (let i = 0; i < 100; i++) {
        const kinds: Player[] = Array(4).fill(other);
        kinds[i % 4] = 'sharp';
        const { winners } = match(kinds, 500 + i);
        if (winners.length === 1 && winners[0] === i % 4) wins++;
      }
      console.log(`Go Fish: sharp won ${wins} of 100 against three ${other} players`);
      expect(wins).toBeGreaterThan(40);
    }
  });

  it.each(['gentle', 'sharp'] as const)('%s players finish at every size of table', (kind) => {
    for (let players = 2; players <= 6; players++) {
      const runs = Array.from({ length: 20 }, (_, i) => match(Array(players).fill(kind), i));
      expect(runs.every((r) => r.over)).toBe(true);
      console.log(`Go Fish ${kind} x${players}: about ${Math.round(runs.reduce((n, r) => n + r.steps, 0) / 20)} steps, at most ${Math.max(...runs.map((r) => r.steps))}`);
    }
  });
});
