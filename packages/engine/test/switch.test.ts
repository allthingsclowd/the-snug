import { describe, expect, it } from 'vitest';
import { IllegalMove, seededRng, switchGame } from '../src/index.ts';
import type { BotLevel, Card, Rng, Seat, Suit } from '../src/index.ts';

type State = switchGame.State;
type Move = switchGame.Move;
type Config = switchGame.Config;
const { game } = switchGame;

const cards = (text: string): Card[] => (text.trim() ? text.trim().split(/\s+/) as Card[] : []);
const plain: Config = { players: 3, jacks: 'turn', several: true, trickFinish: true, target: null };

/** A deal laid out by hand, seat 0 to play. */
function laid(top: string, hands: string[], config: Partial<Config> = {}, over: Partial<State> = {}): State {
  const discard = cards(top);
  return {
    config: { ...plain, players: hands.length, ...config }, phase: 'play', dealNo: 1, dealer: hands.length - 1, turn: 0, direction: 1,
    hands: hands.map(cards), stock: cards('3C 4C 5C 6C 7C 9C'), discard, suit: discard.at(-1)!.slice(-1) as Suit, owed: null, drew: null, pending: [],
    scores: hands.map(() => 0), dealWinner: null, winner: null, ...over,
  };
}
const does = (s: State, move: Move, seat: Seat = 0) => game.play(s, seat, move);
const put = (...c: string[]): Move => ({ t: 'play', cards: c as Card[] });
const firsts = (s: State) => game.moves(s, s.turn).flatMap((m) => (m.t === 'play' ? [m.card] : []));
/** Lets the dealer finish what it has to do, and lists what happened. */
function settle(s: State) {
  const said: switchGame.Event[] = [];
  while (game.dealerDue(s) && s.phase === 'settle') {
    const r = game.dealerActs(s, seededRng(1));
    s = r.state;
    said.push(...r.events);
  }
  return { state: s, said };
}

describe('Switch', () => {
  it('matches suit or number, and an ace goes on anything', () => {
    expect(firsts(laid('9H', ['3H 9S KC AS', '3D', '4D']))).toEqual(['3H', '9S', 'AS']);
  });
  it('starts on an ordinary card with seven each', () => {
    for (let n = 0; n < 60; n++) {
      const { state } = game.start({ players: 2 + (n % 5), options: {} }, seededRng(n));
      expect(switchGame.isTrick(state.discard[0]!)).toBe(false);
      expect(state.hands.every((h) => h.length === 7)).toBe(true);
    }
  });
  it('an ace names a suit, as a step of its own', () => {
    const one = does(laid('9H', ['AS 3D 4D', '3H 5D', '4H']), put('AS')).state;
    expect(one).toMatchObject({ phase: 'suit', turn: 0 });
    const two = does(one, { t: 'suit', suit: 'D' }).state;
    expect(two).toMatchObject({ phase: 'play', turn: 1, suit: 'D' });
    expect(firsts(two)).toEqual(['5D']);
  });
  it('twos add up until someone has to pick up, and that ends their go', () => {
    const one = does(laid('9H', ['2H 3D 4D', '2S 5D 6D', 'AH 4H']), put('2H')).state;
    expect(one.owed).toEqual({ by: '2', count: 2 });
    expect(firsts(one)).toEqual(['2S']);
    const two = does(one, put('2S'), 1).state;
    // Not even an ace gets you out of it.
    expect(game.moves(two, 2)).toEqual([{ t: 'draw', count: 4 }]);
    const three = does(two, { t: 'draw' }, 2);
    expect(three.state.hands[2]).toHaveLength(6);
    expect(three.state).toMatchObject({ owed: null, turn: 0, phase: 'play' });
    expect(three.events).toEqual([{ t: 'draw', seat: 2, count: 4, owed: true }]);
  });
  it('an eight makes the next player miss a turn, and two eights the next two', () => {
    const s = laid('9H', ['8H 8S 3D 4D', '3H 4H', '5H 6H', 'KH QH']);
    expect(settle(does(s, put('8H')).state)).toMatchObject({ state: { turn: 2 }, said: [{ t: 'miss', seat: 1, next: 2 }] });
    expect(settle(does(s, put('8H', '8S')).state).state.turn).toBe(3);
    const two = laid('9H', ['8H 8S 3D 4D', '3H 4H']);
    expect(settle(does(two, put('8H')).state).state.turn).toBe(0);
    expect(settle(does(two, put('8H', '8S')).state).state.turn).toBe(0);
  });
  it('a jack turns the play round, but not between two', () => {
    const s = laid('9H', ['JH JS 3D 4D', '3H 4H', '5H 6H']);
    expect(settle(does(s, put('JH')).state).state).toMatchObject({ turn: 2, direction: -1 });
    expect(settle(does(s, put('JH', 'JS')).state).state).toMatchObject({ turn: 1, direction: 1 });
    expect(does(laid('9H', ['JH 3D 4D', '3H 4H']), put('JH')).state).toMatchObject({ turn: 1, phase: 'play' });
  });
  it('house rule: a black jack asks for five, and a red one cancels it', () => {
    const one = does(laid('9S', ['JS 3D 4D', 'JC 5D 6D', 'JH 2S 4H'], { jacks: 'black' }, { stock: cards('3C 4C 5C 6C 7C 9C 10C QC KC 3S') }), put('JS')).state;
    expect(one).toMatchObject({ owed: { by: 'J', count: 5 }, turn: 1, direction: 1 });
    const two = does(one, put('JC'), 1).state;
    expect(two.owed!.count).toBe(10);
    expect(firsts(two)).toEqual(['JH']);
    const three = does(two, put('JH'), 2);
    expect(three.state).toMatchObject({ owed: null, turn: 0, suit: 'H' });
    expect(three.events[0]).toMatchObject({ cancelled: true });
  });
  it('several of a number go down together, the last on top, unless the house says no', () => {
    const s = laid('9H', ['7H 7C 7D 3D', '3H 4H', '5H 6H']);
    expect(game.moves(s, 0)[0]).toEqual({ t: 'play', card: '7H', more: ['7C', '7D'], most: 3 });
    expect(does(s, put('7H', '7D')).state).toMatchObject({ suit: 'D', turn: 1 });
    expect(() => does(s, put('7C', '7H'))).toThrow(IllegalMove);
    const single = laid('9H', ['7H 7C 7D 3D', '3H 4H', '5H 6H'], { several: false });
    expect(() => does(single, put('7H', '7D'))).toThrow(IllegalMove);
  });
  it('picking up a card always asks whether to play it, and shows it to nobody else', () => {
    for (const [stock, canPlay] of [['4H 5C', true], ['4C 5C', false]] as const) {
      const one = does(laid('9H', ['3D 4D', '3H 4S', '5H 6H'], {}, { stock: cards(stock) }), { t: 'draw' });
      expect(one.state).toMatchObject({ phase: 'drawn', turn: 0 });
      expect(one.events).toEqual([{ t: 'draw', seat: 0, count: 1, owed: false }]);
      expect(game.view(one.state, 0).you!.drew).toBe(stock.slice(0, 2));
      expect(JSON.stringify(game.view(one.state, 1))).not.toContain(stock.slice(0, 2));
      expect(game.moves(one.state, 0).some((m) => m.t === 'play')).toBe(canPlay);
      expect(does(one.state, { t: 'keep' }).state).toMatchObject({ turn: 1, phase: 'play', drew: null });
    }
  });
  it('says last card on its own, then goes on', () => {
    const one = does(laid('9H', ['8H 3D', '3H 4H', '5H 6H']), put('8H')).state;
    expect(settle(one).said).toEqual([{ t: 'last-card', seat: 0 }, { t: 'miss', seat: 1, next: 2 }]);
  });
  it('shuffles what has been played when the cards run out, leaving the top one', () => {
    const s = laid('KC QC 9H', ['3H 3D', '3S 4H', '5H 6H'], {}, { stock: cards('4C') });
    const one = does(does(s, { t: 'draw' }).state, { t: 'keep' }).state;
    expect(one.pending).toEqual([{ t: 'reshuffle' }]);
    const two = settle(one).state;
    expect(two.discard).toEqual(cards('9H'));
    expect([...two.stock].sort()).toEqual(cards('KC QC'));
  });
  it('lets you pass only when there is nothing to play and nothing to pick up', () => {
    const s = laid('9H', ['3D 4D', '3H 4H', '5H 6H'], {}, { stock: [] });
    expect(game.moves(s, 0)).toEqual([{ t: 'pass' }]);
    expect(game.moves({ ...s, turn: 1 }, 1).some((m) => m.t === 'pass')).toBe(false);
  });
  it('first out wins, even on a special card', () => {
    const one = does(laid('9H', ['2H', '3H 4H', '5H 6H']), put('2H'));
    expect(one.events.map((e) => e.t)).toEqual(['play', 'went-out']);
    const two = settle(one.state).state;
    expect(two).toMatchObject({ phase: 'over', winner: 0 });
  });
  it('house rule: no going out on a special card, so you pick up instead', () => {
    expect(game.moves(laid('9H', ['2H', '3H 4H', '5H 6H'], { trickFinish: false }), 0)).toEqual([{ t: 'draw', count: 1 }]);
    const s = laid('9H', ['2H 2C', '3H 4H', '5H 6H'], { trickFinish: false });
    expect(() => does(s, put('2H', '2C'))).toThrow(IllegalMove);
    expect(does(s, put('2H')).state.hands[0]).toHaveLength(1);
  });
  it('a longer game adds up what the others hold, and deals again', () => {
    const one = does(laid('9H', ['3H', 'AH KH', '5H 6H'], { target: 200 }), put('3H')).state;
    const two = game.dealerActs(one, seededRng(1));
    expect(two.events).toEqual([{ t: 'dealt-out', seat: 0, points: 71, scores: [71, 0, 0] }]);
    expect(two.state.phase).toBe('dealt');
    expect(game.dealerActs(two.state, seededRng(1)).state).toMatchObject({ phase: 'play', dealNo: 2, dealer: 0, scores: [71, 0, 0] });
    const near = settle({ ...one, scores: [150, 0, 0] });
    expect(near.state).toMatchObject({ phase: 'over', winner: 0, scores: [221, 0, 0] });
  });
  it('refuses garbled moves', () => {
    const s = laid('9H', ['3H 9S KC AS', '3D', '4D']);
    for (const bad of [null, 1, 'draw', [], {}, { t: 'play' }, put(), put('KC'), put('3H', '3H'), put('3H', '9S'), { t: 'play', cards: '3H' }, { t: 'play', cards: [null] },
      { t: 'suit', suit: 'H' }, { t: 'keep' }, { t: 'pass' }]) expect(() => game.play(s, 0, bad)).toThrow(IllegalMove);
    expect(() => game.play(s, 1, { t: 'draw' })).toThrow(IllegalMove);
  });
});

// ---------------------------------------------------------------- whole games

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

function check(s: State) {
  const all = [...s.hands, s.stock, s.discard].flat();
  if (all.length !== 52 || new Set(all).size !== 52) throw new Error('A card has gone missing or been copied');
  for (const seat of [null, ...s.hands.map((_, i) => i)]) {
    const allowed = new Set<string>([...s.discard, ...(seat === null ? [] : s.hands[seat]!)]);
    const leaked = cardsIn(game.view(s, seat)).filter((c) => !allowed.has(c));
    if (leaked.length) throw new Error(`Seat ${seat} was shown ${leaked}`);
  }
}

function random(offers: switchGame.MoveOffer[], rng: Rng): Move {
  const offer = offers[rng.below(offers.length)]!;
  if (offer.t !== 'play') return offer;
  const more = [...offer.more];
  const extra = rng.below(offer.most);
  return { t: 'play', cards: [offer.card, ...Array.from({ length: extra }, () => more.splice(rng.below(more.length), 1)[0]!)] };
}

function whole(kinds: (BotLevel | 'random')[], options: Record<string, string>, rng: Rng, checking = true) {
  let { state } = game.start({ players: kinds.length, options }, rng);
  let steps = 0;
  while (!game.isOver(state)) {
    if (++steps > 50_000) throw new Error('This game never ends');
    let events: switchGame.Event[];
    if (checking) check(state);
    if (game.dealerDue(state)) {
      expect(game.toAct(state)).toEqual([]);
      ({ state, events } = game.dealerActs(state, rng));
    } else {
      const [seat, ...others] = game.toAct(state);
      expect(others).toEqual([]);
      const offers = game.moves(state, seat!);
      if (!offers.length) throw new Error('Stuck with no legal move');
      const kind = kinds[seat!]!;
      const move = kind === 'random' ? random(offers, rng) : game.think(game.view(state, seat!), kind, rng);
      ({ state, events } = game.play(state, seat!, move));
    }
    if (checking) {
      const told = cardsIn(events).filter((c) => !state.discard.includes(c as Card));
      if (told.length) throw new Error(`The table was told about ${told}`);
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    }
  }
  return { state, steps };
}
const anyOptions = (rng: Rng) => Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));

describe('whole games of Switch', () => {
  it('200 random ones end, with every card accounted for and none given away', () => {
    let most = 0;
    for (let n = 0; n < 200; n++) {
      const rng = seededRng(n * 7919 + 5);
      most = Math.max(most, whole(Array(2 + (n % 5)).fill('random'), anyOptions(rng), rng, n % 4 === 0 || n < 40).steps);
    }
    console.log(`switch: longest random game ${most} steps`);
  });
  it('computer players finish in good time', () => {
    for (const level of ['gentle', 'sharp'] as const) {
      const lengths: number[] = [];
      for (let n = 0; n < 1000; n++) {
        const rng = seededRng(n + 77);
        lengths.push(whole(Array(2 + (n % 5)).fill(level), { ...anyOptions(rng), length: 'one' }, rng, n < 20).steps);
      }
      lengths.sort((a, b) => a - b);
      console.log(`switch ${level}: median ${lengths[500]}, 95% ${lengths[950]}, longest ${lengths[999]} steps`);
      expect(lengths[950]).toBeLessThan(400);
    }
  });
  it('a sharp player wins far more often than random ones', () => {
    let won = 0;
    for (let n = 0; n < 200; n++) {
      const kinds: (BotLevel | 'random')[] = ['random', 'random', 'random', 'random'];
      kinds[n % 4] = 'sharp';
      if (whole(kinds, {}, seededRng(n + 900), false).state.winner === n % 4) won++;
    }
    console.log(`switch: sharp won ${won} of 200 against three random players`);
    expect(won).toBeGreaterThan(80);
  });
});
