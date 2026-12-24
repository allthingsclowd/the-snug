import { describe, expect, it } from 'vitest';
import { fullDeck, holdem, IllegalMove, rankOf, seededRng, suitOf } from '../src/index.ts';
import type { BotLevel, Card, Options } from '../src/index.ts';
import { cards } from './helpers.ts';

const { bestFive, blindsFor, code, decider, handName, kindOf, potsOf, score, scoreCodes, texasHoldem: game } = holdem;
type State = holdem.State;
type Event = holdem.Event;
type Offer = holdem.MoveOffer;
type Move = holdem.Move;

// ---------------------------------------------------------------- hands

describe('what beats what', () => {
  it.each([
    ['AS KS QS JS 10S', 'a royal flush'],
    ['9H 8H 7H 6H 5H KD KC', 'a straight flush, nine high'],
    ['AC 2C 3C 4C 5C KD KC', 'a straight flush, five high'],
    ['9H 9C 9D 9S AD KH KC', 'four nines'],
    ['KH KC KD 9S 9D 2C 3C', 'a full house, kings and nines'],
    ['KH KC KD 9S 9D 9C 3C', 'a full house, kings and nines'],
    ['2H KH 9H 4H 7H AS AD', 'a flush, king high'],
    ['AH 2C 3D 4S 5H KC KD', 'a straight, five high'],
    ['AH KC QD JS 10H 10C 2D', 'a straight, ace high'],
    ['6H 6C 6D KS 2H 9C 4D', 'three sixes'],
    ['KH KC 9D 9S 2H 2C AD', 'two pairs, kings and nines'],
    ['6H 6C 2D 9S JH QC AD', 'a pair of sixes'],
    ['AH KC 9D 7S 5H 3C 2D', 'ace high'],
    ['QH KC AD 2S 3H 9C 8D', 'ace high'],
  ])('%s is %s', (text, name) => {
    expect(handName(score(cards(text)))).toBe(name);
  });

  it('puts every five-card hand in the right place: all 2,598,960 of them', () => {
    const seen = Array<number>(9).fill(0);
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) for (let d = c + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) seen[kindOf(scoreCodes([a, b, c, d, e]))]!++;
    // High card, pair, two pairs, three, straight, flush, full house, four, straight flush.
    expect(seen).toEqual([1_302_540, 1_098_240, 123_552, 54_912, 10_200, 5_108, 3_744, 624, 40]);
  });

  it('has 7,462 different strengths, as poker does', () => {
    const all = new Set<number>();
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) for (let d = c + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) all.add(scoreCodes([a, b, c, d, e]));
    expect(all.size).toBe(7462);
  });

  it('finds the best five of seven, as trying all twenty-one ways does', () => {
    const rng = seededRng(5);
    for (let n = 0; n < 20_000; n++) {
      const pack = fullDeck();
      const seven = Array.from({ length: 7 }, () => pack.splice(rng.below(pack.length), 1)[0]!);
      let best = 0;
      for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) best = Math.max(best, score(seven.filter((_, k) => k !== i && k !== j)));
      expect(score(seven)).toBe(best);
      if (n % 20 === 0) {
        const five = bestFive(seven);
        expect(new Set(five).size).toBe(5);
        expect(five.every((c) => seven.includes(c))).toBe(true);
        expect(score(five)).toBe(best);
      }
    }
  });

  it.each([
    ['AH AC KD 9S 2H', 'AD AS QD JS 10H', 'a king'],
    ['KH KC 9D 9S 6H', 'KD KS 9H 9C 5H', 'a six'],
    ['8H 8C 9D 2S 3H', '7H 7C AD KS QH', null],
  ])('%s beats %s, by %s', (a, b, by) => {
    expect(score(cards(a))).toBeGreaterThan(score(cards(b)));
    expect(decider(score(cards(a)), score(cards(b)))).toBe(by);
  });

  it('never lets suits decide', () => {
    expect(score(cards('AS KS QD 9C 2H'))).toBe(score(cards('AH KD QC 9S 2D')));
    expect(code('2C')).toBe(0);
    expect(code('AS')).toBe(51);
  });
});

// ---------------------------------------------------------------- laying out a deal

/** A first deal with these chips, dealer, cards and board. `button` deals. */
function table(chips: number[], button: number, holes?: string[], board = ''): State {
  const { state } = game.start({ players: chips.length, options: {} }, seededRng(1));
  // As if the game were only now starting, with these chips.
  const before: State = { ...state, phase: 'dealt', due: 'deal', dealNo: 0, button, chips, out: chips.map((n) => n === 0) };
  const s = game.dealerActs(before, seededRng(2)).state;
  if (!holes) return s;
  const given = holes.map((h) => (h ? cards(h) : []));
  const shared = board ? cards(board) : [];
  const used = new Set<Card>([...given.flat(), ...shared]);
  return { ...s, holes: given, stock: [...shared, ...fullDeck().filter((c) => !used.has(c))] };
}

/** Plays moves in turn. Between them the dealer does whatever is due. */
function run(state: State, ...script: [number, Move][]): { state: State; events: Event[] } {
  const events: Event[] = [];
  let s = state;
  const deal = () => {
    while (game.dealerDue(s) && s.phase === 'bet') {
      const r = game.dealerActs(s, seededRng(3));
      s = r.state;
      events.push(...r.events);
    }
  };
  deal();
  for (const [seat, move] of script) {
    expect(game.toAct(s), `before ${JSON.stringify(move)}`).toEqual([seat]);
    const r = game.play(s, seat, move);
    s = r.state;
    events.push(...r.events);
    deal();
  }
  return { state: s, events };
}
const call: Move = { t: 'call' };
const check: Move = { t: 'check' };
const fold: Move = { t: 'fold' };
const to = (n: number): Move => ({ t: 'raise', to: n });
const offers = (s: State) => game.moves(s, game.toAct(s)[0]!);
const raising = (s: State) => offers(s).find((o) => o.t === 'raise') as Extract<Offer, { t: 'raise' }> | undefined;
const potsPaid = (events: Event[]) => events.filter((e) => e.t === 'pot');

// ---------------------------------------------------------------- order of play

describe('the order of play', () => {
  it('starts left of the big blind, and the big blind may still raise when everyone has only called', () => {
    const s = table([1000, 1000, 1000, 1000], 0);
    expect([s.smallSeat, s.bigSeat, s.bets]).toEqual([1, 2, [0, 10, 20, 0]]);
    const r = run(s, [3, call], [0, call], [1, call]);
    expect(game.toAct(r.state)).toEqual([2]);
    expect(offers(r.state)).toEqual([{ t: 'check' }, { t: 'raise', min: 40, max: 1000, bet: false }]);
    // After the flop, the first still in on the dealer's left.
    const flop = run(r.state, [2, check]);
    expect(flop.state.street).toBe('flop');
    expect(flop.state.board).toHaveLength(3);
    expect(game.toAct(flop.state)).toEqual([1]);
  });

  it('with two players, the dealer posts the small blind, goes first before the flop and last after it', () => {
    const s = table([1000, 1000], 0);
    expect([s.smallSeat, s.bigSeat, game.toAct(s)]).toEqual([0, 1, [0]]);
    const r = run(s, [0, call], [1, check]);
    expect(game.toAct(r.state)).toEqual([1]);
    const next = run(r.state, [1, check], [0, to(20)], [1, fold]);
    expect(next.state.phase).toBe('dealt');
    const second = game.dealerActs(next.state, seededRng(4)).state;
    expect([second.button, second.smallSeat, second.bigSeat]).toEqual([1, 1, 0]);
  });

  it('when the table drops to two, nobody posts the big blind twice running', () => {
    for (const [button, lastBig, broke] of [[0, 2, 1], [0, 2, 0], [0, 1, 2]] as const) {
      const s = table([1000, 1000, 1000], button);
      const chips = [1000, 1000, 1000];
      chips[broke] = 0;
      const over: State = { ...s, phase: 'dealt', due: 'deal', bigSeat: lastBig, chips };
      const next = game.dealerActs(over, seededRng(4)).state;
      expect(next.bigSeat).not.toBe(lastBig);
      expect(next.smallSeat).toBe(next.button);
      expect(next.out[broke]).toBe(true);
      expect(next.holes[broke]).toEqual([]);
    }
  });

  it('skips players who are out, who are never asked to act', () => {
    const s = table([1000, 0, 1000, 1000], 0);
    expect([s.smallSeat, s.bigSeat, game.toAct(s)]).toEqual([2, 3, [0]]);
    expect(game.moves(s, 1)).toEqual([]);
    expect(() => game.play(s, 1, fold)).toThrow(IllegalMove);
    expect(game.view(s, 1).seats[1]).toMatchObject({ out: true, cards: 0 });
  });

  it('raises the blinds on time, and for ever', () => {
    const config = { players: 3, chips: 1000, every: 5 };
    expect([1, 5, 6, 11, 41, 46, 51].map((n) => blindsFor(config, n))).toEqual([[10, 20], [10, 20], [15, 30], [25, 50], [500, 1000], [1000, 2000], [2000, 4000]]);
  });
});

// ---------------------------------------------------------------- raising

describe('raising', () => {
  it('must go up by at least the last raise', () => {
    let s = run(table([1000, 1000, 1000], 0), [0, to(70)]).state;
    expect(raising(s)).toMatchObject({ min: 120, max: 1000 });
    expect(() => game.play(s, 1, to(119))).toThrow(IllegalMove);
    s = run(s, [1, to(200)]).state;
    expect(raising(s)).toMatchObject({ min: 330 });
  });

  it('starts afresh each street, at one big blind', () => {
    const s = run(table([1000, 1000, 1000], 0), [0, to(300)], [1, call], [2, fold]).state;
    expect(raising(s)).toEqual({ t: 'raise', min: 20, max: 700, bet: true });
  });

  it('refuses anything garbled', () => {
    const s = table([1000, 1000, 1000], 0);
    const bad = [null, 7, 'fold', {}, { t: 'raise' }, to(39), to(1001), to(55.5), to(NaN), to(-40), { t: 'raise', to: '60' }, { t: 'raise', to: [60] }, { t: 'bet', to: 60 }, check, { t: '__proto__' }];
    for (const move of bad) expect(() => game.play(s, 0, move), JSON.stringify(move)).toThrow(IllegalMove);
    expect(() => game.play(s, 2, call)).toThrow(IllegalMove);
  });

  it('a short all-in does not let those who have acted raise again', () => {
    // Seat 0 makes it 100. Seat 1 is all in for 150, which is 50 more: less than the raise of 80.
    const s = run(table([1000, 150, 1000], 0), [0, to(100)], [1, to(150)]).state;
    // Seat 2 hasn't acted, so may raise, by a full 80.
    expect(raising(s)).toMatchObject({ min: 230 });
    const back = run(s, [2, call]).state;
    expect(game.toAct(back)).toEqual([0]);
    expect(offers(back)).toEqual([{ t: 'fold' }, { t: 'call', amount: 50, allIn: false }]);
    expect(() => game.play(back, 0, to(1000))).toThrow(IllegalMove);
  });

  it('but short all-ins that add up to a full raise do', () => {
    const s = run(table([1000, 150, 190, 1000], 3), [2, to(190)], [3, call], [0, call], [1, call]).state;
    expect(s.street).toBe('flop');
    // Four players: 0 raises to 100, then 1 goes to 150 and 2 to 190. Together that is 90, more than the 80 raise.
    const t = run(table([1000, 150, 190, 1000], 1), [0, to(100)], [1, to(150)], [2, to(190)], [3, call]).state;
    expect(game.toAct(t)).toEqual([0]);
    expect(raising(t)).toMatchObject({ min: 270, max: 1000 });
  });

  it('a full all-in raise reopens the betting', () => {
    const s = run(table([1000, 180, 1000], 0), [0, to(100)], [1, to(180)], [2, fold]).state;
    // Only seat 1, who is all in, is left to bet against, so there is nothing to raise for.
    expect(offers(s)).toEqual([{ t: 'fold' }, { t: 'call', amount: 80, allIn: false }]);
    const t = run(table([1000, 180, 1000], 0), [0, to(100)], [1, to(180)], [2, call]).state;
    expect(raising(t)).toMatchObject({ min: 260 });
  });

  it('after a check, an all-in for less than a big blind can only be called', () => {
    const s = run(table([1000, 1000, 35], 0), [0, call], [1, call], [2, check], [1, check], [2, to(15)], [0, call]).state;
    expect(game.toAct(s)).toEqual([1]);
    expect(offers(s)).toEqual([{ t: 'fold' }, { t: 'call', amount: 15, allIn: false }]);
  });

  it('a big blind who is short does not lower what the others must call', () => {
    const s = table([1000, 1000, 5], 0);
    expect(s.bets).toEqual([0, 10, 5]);
    expect(offers(s)[1]).toMatchObject({ t: 'call', amount: 20 });
    // With only that player left against you, their five is all there is to match.
    const r = run(s, [0, fold]);
    expect(r.events).toContainEqual({ t: 'back', seat: 1, amount: 5 });
    expect(r.state.phase).toBe('dealt');
  });
});

// ---------------------------------------------------------------- pots

describe('pots', () => {
  it('are built as pagat describes, with the unmatched part going back', () => {
    // A, B and C all in for 25, 60 and 100, D covers, E folded after 40.
    const pots = potsOf({ folded: [false, false, false, false, true], out: Array(5).fill(false) }, [25, 60, 100, 100, 40]);
    expect(pots).toEqual([
      { amount: 125, seats: [0, 1, 2, 3] },
      { amount: 120, seats: [1, 2, 3] },
      { amount: 80, seats: [2, 3] },
    ]);
  });

  it('do not split just because someone folded part-way', () => {
    expect(potsOf({ folded: [true, false, false], out: [false, false, false] }, [30, 80, 80])).toEqual([{ amount: 190, seats: [1, 2] }]);
  });

  it('three all in for different amounts: each pot goes to the best hand that paid into it', () => {
    const s = table([100, 300, 600, 1000], 3, ['AH AC', 'KH KC', 'QH QC', '7D 2S'], '3C 4D 9S JH 8D');
    const r = run(s, [2, to(600)], [3, call], [0, call], [1, call]);
    expect(potsPaid(r.events)).toEqual([
      { t: 'pot', amount: 600, side: true, winners: [{ seat: 2, amount: 600 }], name: 'a pair of queens' },
      { t: 'pot', amount: 600, side: true, winners: [{ seat: 1, amount: 600 }], name: 'a pair of kings' },
      { t: 'pot', amount: 400, side: false, winners: [{ seat: 0, amount: 400 }], name: 'a pair of aces' },
    ]);
    expect(r.state.chips).toEqual([400, 600, 600, 400]);
  });

  it('chips nobody matched go straight back', () => {
    const r = run(table([1000, 300], 0, ['AH AC', 'KH KC'], '3C 4D 9S JH 8D'), [0, to(1000)], [1, call]);
    expect(r.events).toContainEqual({ t: 'back', seat: 0, amount: 700 });
    expect(r.state.chips).toEqual([1300, 0]);
    expect(r.events).toContainEqual({ t: 'out', seat: 1 });
    expect(r.state.due).toBe('over');
  });

  it('a split pot shares the odd chips out from the dealer’s left', () => {
    // Three put in 41 and the small blind's ten stays: 133 between two.
    const board = '3C 4D 9S JH 8D';
    const r = run(table([1000, 1000, 1000, 1000], 0, ['AH KC', '2C 2D', 'AD KS', '5C 6S'], board),
      [3, to(41)], [0, call], [1, fold], [2, call],
      [2, check], [3, check], [0, check], [2, check], [3, check], [0, check], [2, check], [3, check], [0, check]);
    const [pot] = potsPaid(r.events);
    expect(pot).toMatchObject({ amount: 133, name: 'ace high', winners: [{ seat: 2, amount: 67 }, { seat: 0, amount: 66 }] });
  });

  it('three ways with two odd chips gives one each to the first two', () => {
    const board = 'AS KD QC JH 10S';
    // Seat 3 puts in 41 and folds to a bet that everyone else calls.
    const r = run(table([1000, 1000, 1000, 1000], 0, ['2H 3H', '2C 3C', '2D 3D', '4C 5S'], board),
      [3, to(41)], [0, call], [1, call], [2, call],
      [1, to(20)], [2, call], [3, fold], [0, call],
      [1, check], [2, check], [0, check], [1, check], [2, check], [0, check]);
    const [pot] = potsPaid(r.events);
    expect(pot).toMatchObject({ amount: 224, winners: [{ seat: 1, amount: 75 }, { seat: 2, amount: 75 }, { seat: 0, amount: 74 }], name: 'a straight, ace high' });
  });
});

// ---------------------------------------------------------------- showing

describe('the showdown', () => {
  const board = '3C 4D 9S JH 8D';
  it('starts with the last to bet on the river, or left of the dealer if nobody did', () => {
    const deal = () => table([1000, 1000, 1000], 0, ['AH KC', '2C 2D', 'AD KS'], board);
    const quiet: [number, Move][] = [[0, call], [1, call], [2, check], [1, check], [2, check], [0, check], [1, check], [2, check], [0, check]];
    const shows = (events: Event[]) => events.flatMap((e) => (e.t === 'show' ? [e.seat] : []));
    expect(shows(run(deal(), ...quiet, [1, check], [2, check], [0, check]).events)).toEqual([1, 2, 0]);
    expect(shows(run(deal(), ...quiet, [1, check], [2, to(40)], [0, call], [1, call]).events)).toEqual([2, 0, 1]);
  });

  it('never happens when everyone else has folded, and no cards are seen', () => {
    const r = run(table([1000, 1000, 1000], 0), [0, fold], [1, fold]);
    expect(potsPaid(r.events)).toEqual([{ t: 'pot', amount: 20, side: false, winners: [{ seat: 2, amount: 20 }], name: null }]);
    expect(r.events.some((e) => e.t === 'show' || e.t === 'open')).toBe(false);
    expect(game.view(r.state, null).faceUp).toEqual([null, null, null]);
  });

  it('turns everyone up as soon as the betting is over, then deals each street as its own step', () => {
    let s = game.play(table([1000, 1000], 0), 0, to(1000)).state;
    s = game.play(s, 1, call).state;
    const steps: string[] = [];
    while (s.phase === 'bet') {
      const r = game.dealerActs(s, seededRng(1));
      steps.push(r.events[0]!.t === 'street' ? (r.events[0] as { street: string }).street : r.events[0]!.t);
      s = r.state;
    }
    expect(steps).toEqual(['open', 'flop', 'turn', 'river', 'show', 'show', 'pot']);
  });

  it('never shows a folded hand', () => {
    const r = run(table([200, 200, 200], 0), [0, to(60)], [1, fold], [2, to(200)], [0, call]);
    const seen = game.view(r.state, 0).faceUp;
    expect(seen[1]).toBeNull();
    expect(seen[0]).toHaveLength(2);
    expect(seen[2]).toHaveLength(2);
  });
});

// ---------------------------------------------------------------- whole games

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

/** What each seat should win, worked out one chip level at a time, before any rounding. */
function fairShares(s: State): number[] {
  const out = s.put.map(() => 0);
  const live = s.put.map((_, i) => i).filter((i) => !s.folded[i] && !s.out[i]);
  const strength = (i: number) => (live.length > 1 ? score([...s.holes[i]!, ...s.board]) : 1);
  const deepest = Math.max(...live.map((i) => s.put[i]!));
  for (let chip = 1; chip <= Math.max(...s.put); chip++) {
    const inFor = s.put.filter((p) => p >= chip).length;
    const can = live.filter((i) => s.put[i]! >= Math.min(chip, deepest));
    const top = Math.max(...can.map(strength));
    const won = can.filter((i) => strength(i) === top);
    for (const i of won) out[i]! += inFor / won.length;
  }
  return out;
}

const COUNT = Number(process.env.SNUG_GAMES ?? 200);

describe('whole random games', () => {
  it(`${COUNT} of them keep every card and chip, pay every pot fairly, give nothing away, and end`, () => {
    let steps = 0;
    let deals = 0;
    let sides = 0;
    let splits = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n * 104_729 + 7);
      const players = 2 + (n % 7);
      const options: Options = Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));
      let { state, events } = game.start({ players, options }, rng);
      const all = state.config.chips * players;
      for (let turns = 0; !game.isOver(state); turns++) {
        if (turns > 20_000) throw new Error(`Game ${n} never ends`);
        const before = state;
        if (game.dealerDue(state)) ({ state, events } = game.dealerActs(state, rng));
        else {
          const [seat, ...more] = game.toAct(state);
          expect(more).toEqual([]);
          const list = game.moves(state, seat!);
          expect(list.length).toBeGreaterThan(0);
          for (let i = 0; i < players; i++) if (i !== seat && game.moves(state, i).length) throw new Error('out of turn');
          expect(state.out[seat!]).toBe(false);
          expect(state.chips[seat!]).toBeGreaterThan(0);
          const o = list[rng.below(list.length)]!;
          let move: Move;
          if (o.t === 'raise') {
            expect(o.min).toBeLessThanOrEqual(o.max);
            expect(o.min).toBeGreaterThan(state.level);
            const kind = rng.below(4);
            move = to(kind === 0 ? o.max : kind === 1 ? o.min : o.min + rng.below(Math.min(200, o.max - o.min) + 1));
          } else move = { t: o.t };
          ({ state, events } = game.play(state, seat!, move));
        }
        steps++;
        // Chips.
        const inPlay = state.chips.reduce((a, b) => a + b, 0) + game.view(state, null).pot;
        if (inPlay !== all) throw new Error(`Game ${n}: ${inPlay} chips, not ${all}`);
        if (state.chips.some((c) => c < 0 || !Number.isInteger(c))) throw new Error(`Game ${n}: chips ${state.chips}`);
        // Cards.
        const pack = [...state.holes.flat(), ...state.board, ...state.stock];
        if (pack.length !== 52 || new Set(pack).size !== 52) throw new Error(`Game ${n}: the pack isn't whole`);
        // Pots.
        if (before.pots === null && state.pots) {
          const fair = fairShares(state);
          let s = state;
          let paid = 0;
          for (; s.phase === 'bet'; paid++) {
            const r = game.dealerActs(s, rng);
            if (potsPaid(r.events).some((e) => e.winners.length > 1)) splits++;
            s = r.state;
          }
          if (paid > 1) sides++;
          deals++;
          s.chips.forEach((c, i) => {
            if (Math.abs(c - state.chips[i]! - fair[i]!) >= paid) throw new Error(`Game ${n}: seat ${i} won ${c - state.chips[i]!}, not about ${fair[i]}`);
          });
        }
        // Secrets: a seat may see its own cards, the board, and hands turned up at the end by players still in.
        const up = state.holes.flatMap((h, i) => (!state.folded[i] && (state.open || state.shown.some((x) => x.seat === i)) ? h : []));
        const open = new Set<string>([...state.board, ...up]);
        for (let seat = -1; seat < players; seat++) {
          const mine = seat < 0 ? [] : state.holes[seat]!;
          const leaked = cardsIn(game.view(state, seat < 0 ? null : seat)).filter((c) => !open.has(c) && !mine.includes(c as Card));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
        }
        const told = cardsIn(events).filter((c) => !open.has(c));
        if (told.length) throw new Error(`Game ${n}: the table was told about ${told}`);
        if (steps % 25 === 0) expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      }
      expect(state.chips[state.winner!]).toBe(all);
    }
    console.log(`Texas Hold'em: ${COUNT} games, ${deals} deals, ${steps} steps, ${sides} with side pots, ${splits} split pots`);
    expect(sides).toBeGreaterThan(COUNT / 4);
    expect(splits).toBeGreaterThan(5);
  }, Math.max(60_000, COUNT * 200));
});

// ---------------------------------------------------------------- computers

function match(seats: (BotLevel | 'random')[], seed: number): { winner: number; deals: number; slowest: number } {
  const rng = seededRng(seed);
  let { state } = game.start({ players: seats.length, options: {} }, rng);
  let slowest = 0;
  while (!game.isOver(state)) {
    if (game.dealerDue(state)) { ({ state } = game.dealerActs(state, rng)); continue; }
    const seat = game.toAct(state)[0]!;
    const kind = seats[seat]!;
    const view = game.view(state, seat);
    let move: Move;
    if (kind === 'random') {
      const o = view.you!.moves[rng.below(view.you!.moves.length)]!;
      move = o.t === 'raise' ? to(o.min + rng.below(o.max - o.min + 1)) : { t: o.t };
    } else {
      const from = performance.now();
      move = game.think(view, kind, rng);
      slowest = Math.max(slowest, performance.now() - from);
    }
    ({ state } = game.play(state, seat, move));
  }
  return { winner: state.winner!, deals: state.dealNo, slowest };
}

describe('computer players', () => {
  it('sharp ones beat three random ones far more often than chance', () => {
    let wins = 0;
    let slowest = 0;
    for (let i = 0; i < 80; i++) {
      const seats: (BotLevel | 'random')[] = ['random', 'random', 'random', 'random'];
      seats[i % 4] = 'sharp';
      const m = match(seats, 500 + i);
      slowest = Math.max(slowest, m.slowest);
      if (m.winner === i % 4) wins++;
    }
    console.log(`Texas Hold'em: sharp won ${wins} of 80 against three random players; slowest move ${slowest.toFixed(1)} ms`);
    expect(wins / 80).toBeGreaterThan(0.45);
  });

  it('sharp ones beat gentle ones, and games between computers end in good time', () => {
    let wins = 0;
    let deals = 0;
    let longest = 0;
    for (let i = 0; i < 40; i++) {
      const seats: BotLevel[] = i % 2 ? ['sharp', 'gentle'] : ['gentle', 'sharp'];
      if (match(seats, 900 + i).winner === (i % 2 ? 0 : 1)) wins++;
      const m = match(['sharp', 'gentle', 'gentle', 'sharp', 'gentle'], 2000 + i);
      deals += m.deals;
      longest = Math.max(longest, m.deals);
    }
    console.log(`Texas Hold'em: sharp won ${wins} of 40 against one gentle player; five computers take ${deals / 40} deals on average, at most ${longest}`);
    expect(wins).toBeGreaterThan(20);
    expect(longest).toBeLessThan(120);
  });

  it('decide from their own view: other people’s cards make no difference', () => {
    const a = table([1000, 1000, 1000], 0, ['9H 9C', 'AH AC', '2D 7S']);
    const b = table([1000, 1000, 1000], 0, ['9H 9C', '3D 4S', 'KD KS']);
    for (let seed = 0; seed < 10; seed++) expect(game.think(game.view(a, 0), 'sharp', seededRng(seed))).toEqual(game.think(game.view(b, 0), 'sharp', seededRng(seed)));
  });
});

it('ranks and suits of the pack read as they should', () => {
  expect(fullDeck().every((c) => rankOf(c) && suitOf(c))).toBe(true);
});
