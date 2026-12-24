import { describe, expect, it } from 'vitest';
import { IllegalMove, seededRng, shithead } from '../src/index.ts';
import type { BotLevel, Card, Rng, Seat } from '../src/index.ts';

type State = shithead.State;
type Move = shithead.Move;
const { game, fits } = shithead;

const cards = (text: string): Card[] => (text.trim() ? text.trim().split(/\s+/) as Card[] : []);
const plain = { players: 3, sevensLow: false, eightsClear: false };

/** A game laid out by hand, seat 0 to play. Each player is "hand / face up / face down". */
function laid(players: string[], over: Partial<State> = {}): State {
  const parts = players.map((p) => p.split('/').map((x) => cards(x)));
  return {
    config: { ...plain, players: players.length }, phase: 'play', dealer: players.length - 1, turn: 0,
    hands: parts.map((p) => p[0] ?? []), up: parts.map((p) => p[1] ?? []), down: parts.map((p) => p[2] ?? []),
    stock: [], pile: [], burnt: [], pending: null, out: [], justOut: null, loser: null, ...over,
  };
}
const does = (s: State, move: Move, seat: Seat = 0) => game.play(s, seat, move);
const ranks = (s: State) => game.moves(s, s.turn).flatMap((m) => (m.t === 'play' && m.count === 1 ? [m.rank] : []));

describe('what may be played', () => {
  it('equal or higher, with twos and tens on anything', () => {
    const s = laid(['3C 9C JD 2H 10S KD', '4C', '5C'], { pile: cards('9H') });
    expect(ranks(s)).toEqual(['9', 'J', '2', '10', 'K']);
    expect(ranks({ ...s, pile: cards('AH') })).toEqual(['2', '10']);
    expect(ranks({ ...s, pile: cards('KH 2C') })).toEqual(['3', '9', 'J', '2', '10', 'K']);
  });
  it('seven or lower after a seven, only as a house rule', () => {
    expect(fits('9', cards('7H'), plain)).toBe(true);
    const low = { ...plain, sevensLow: true };
    expect((['3', '7', '8', 'A', '2', '10'] as const).map((r) => fits(r, cards('7H'), low))).toEqual([true, true, false, false, true, true]);
    expect(fits('8', cards('6H'), low)).toBe(true);
  });
  it('see-through eights, only as a house rule', () => {
    expect(fits('8', cards('KH'), plain)).toBe(false);
    const clear = { ...plain, eightsClear: true };
    expect(fits('8', cards('KH'), clear)).toBe(true);
    expect(fits('Q', cards('KH 8D 8C'), clear)).toBe(false);
    expect(fits('A', cards('KH 8D 8C'), clear)).toBe(true);
    expect(fits('3', cards('8D'), clear)).toBe(true);
    expect(fits('3', cards('7D 8D'), { ...clear, sevensLow: true })).toBe(true);
  });
  it('several of a rank together, then draws back up to three', () => {
    const s = laid(['6C 6D KD', '4C', '5C'], { stock: cards('JC 3D 4D 5D') });
    const { state, events } = does(s, { t: 'play', rank: '6', count: 2 });
    expect(state.pile).toEqual(cards('6C 6D'));
    expect(state.hands[0]).toEqual(cards('3D JC KD'));
    expect(state.turn).toBe(1);
    expect(events).toEqual([{ t: 'play', seat: 0, cards: cards('6C 6D') }]);
  });
  it('with more than three in hand, nothing is drawn', () => {
    const { state } = does(laid(['6C 7D KD 4H', '4C', '5C'], { stock: cards('JC') }), { t: 'play', rank: '6', count: 1 });
    expect(state.stock).toHaveLength(1);
  });
});

describe('clearing the pile', () => {
  it('a ten clears it, and the same player goes again', () => {
    const one = does(laid(['10C 6D', '4C', '5C'], { pile: cards('KH') }), { t: 'play', rank: '10', count: 1 });
    // The ten is seen on the pile first.
    expect(one.state.pile).toEqual(cards('KH 10C'));
    expect(game.dealerDue(one.state)).toBe(true);
    const two = game.dealerActs(one.state, seededRng(1));
    expect(two.state).toMatchObject({ pile: [], turn: 0, phase: 'play' });
    expect(two.events).toEqual([{ t: 'burn', seat: 0, why: 'ten', again: true, next: 0 }]);
  });
  it('so does a fourth of a kind, whoever played the others', () => {
    const s = laid(['9C 6D', '4C', '5C'], { pile: cards('3C 9H 9D 9S') });
    expect(does(s, { t: 'play', rank: '9', count: 1 }).state.pending).toEqual({ t: 'burn', seat: 0, why: 'four' });
    expect(does({ ...s, pile: cards('9H 9D') }, { t: 'play', rank: '9', count: 1 }).state.pending).toBeNull();
  });
  it('going out on a ten passes the lead to the next player still in', () => {
    const one = does(laid(['10C', '4C', '5C'], { pile: cards('KH') }), { t: 'play', rank: '10', count: 1 });
    expect(one.state.out).toEqual([0]);
    expect(game.dealerActs(one.state, seededRng(1)).state.turn).toBe(1);
  });
});

describe('picking up', () => {
  it('is allowed even when you could play, and the next player starts afresh', () => {
    const { state } = does(laid(['9C', '4C', '5C'], { pile: cards('3C 4H') }), { t: 'take' });
    expect(state.hands[0]).toEqual(cards('3C 4H 9C'));
    expect(state).toMatchObject({ pile: [], turn: 1 });
  });
  it('is not offered when there is no pile', () => {
    expect(game.moves(laid(['9C', '4C', '5C']), 0)).toEqual([{ t: 'play', rank: '9', count: 1 }]);
  });
  it('takes one face-up card as well when playing from those', () => {
    const s = laid(['/4C 5D/6C 7C 8C', '4D', '5C'], { pile: cards('KH') });
    expect(game.moves(s, 0)).toEqual([{ t: 'take', with: '4' }, { t: 'take', with: '5' }]);
    expect(() => does(s, { t: 'take' })).toThrow(IllegalMove);
    const { state } = does(s, { t: 'take', with: '5' });
    expect(state.hands[0]).toEqual(cards('5D KH'));
    expect(state.up[0]).toEqual(cards('4C'));
  });
});

describe('face-down cards', () => {
  const blind = laid(['//6C 9C', '4D', '5C'], { pile: cards('7H') });
  it('are turned blind: one that fits stays', () => {
    const { state, events } = does(blind, { t: 'blind', at: 1 });
    expect(events).toEqual([{ t: 'turned', seat: 0, card: '9C', fits: true }]);
    expect(state).toMatchObject({ pile: cards('7H 9C'), turn: 1 });
  });
  it('one that does not fit is seen, then picked up with the pile', () => {
    const one = does(blind, { t: 'blind', at: 0 });
    expect(one.state.pile).toEqual(cards('7H 6C'));
    const two = game.dealerActs(one.state, seededRng(1));
    expect(two.state.hands[0]).toEqual(cards('6C 7H'));
    expect(two.state.turn).toBe(1);
  });
  it('are never shown to anyone, only counted', () => {
    for (const seat of [null, 0, 1, 2]) {
      const view = game.view(blind, seat);
      expect(view.seats[0]).toMatchObject({ hand: 0, up: [], down: 2 });
      expect(JSON.stringify(view)).not.toMatch(/"(6C|9C)"/);
    }
  });
  it('a last one that does not fit keeps you in', () => {
    const one = does(laid(['//6C', '4D', '5C'], { pile: cards('7H') }), { t: 'blind', at: 0 });
    expect(one.state.out).toEqual([]);
  });
});

describe('beginning and ending', () => {
  it('swaps one pair at a time, in turn, then the first three face up starts', () => {
    const s = laid(['KC 4C 5C/3H 6H 7H/8H 8C 8D', '9C 9D 9H/JC JD JH/QC QD QH'], { phase: 'swap', turn: 0, dealer: 1 });
    const one = does(s, { t: 'swap', give: 'KC', take: '3H' }).state;
    expect(one.hands[0]).toEqual(cards('3H 4C 5C'));
    expect(one.up[0]).toEqual(cards('KC 6H 7H'));
    expect(game.toAct(one)).toEqual([0]);
    expect(() => does(one, { t: 'ready' }, 1)).toThrow(IllegalMove);
    const two = does(one, { t: 'ready' }).state;
    expect(two).toMatchObject({ phase: 'swap', turn: 1 });
    const three = does(two, { t: 'ready' }, 1);
    expect(three.state).toMatchObject({ phase: 'play', turn: 0 });
    expect(three.events[1]).toEqual({ t: 'starts', seat: 0, rank: '3', where: 'hand' });
  });
  it('ends when one player is left with cards, and that one loses', () => {
    const one = does(laid(['9C', '4C 5C'], { pile: cards('3C') }), { t: 'play', rank: '9', count: 1 });
    expect(one.state).toMatchObject({ phase: 'settle', justOut: 0 });
    const two = game.dealerActs(one.state, seededRng(1));
    expect(two.state).toMatchObject({ phase: 'over', loser: 1 });
    expect(two.events).toEqual([{ t: 'over', loser: 1 }]);
    expect(game.view(two.state, 1).winner).toBeNull();
  });
  it('refuses garbled moves', () => {
    const s = laid(['9C', '4C', '5C'], { pile: cards('3C') });
    for (const bad of [null, 7, 'play', [], {}, { t: 'play' }, { t: 'play', rank: '9', count: 2 }, { t: 'play', rank: '9', count: '1' }, { t: 'blind', at: 0 },
      { t: 'take', with: '9' }, { t: 'play', rank: '__proto__', count: 1 }, { t: 'ready' }]) {
      expect(() => game.play(s, 0, bad)).toThrow(IllegalMove);
    }
    expect(() => game.play(s, 1, { t: 'play', rank: '4', count: 1 })).toThrow(IllegalMove);
  });
  it('has a clean name, and says nothing else rude', () => {
    expect(game.cleanName).toBe('Palace');
    const { name: _, id: _id, ...rest } = game;
    expect(JSON.stringify(rest)).not.toMatch(/shit/i);
  });
});

// ---------------------------------------------------------------- whole games

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

function check(s: State, players: number) {
  const all = [...s.hands, ...s.up, ...s.down, s.stock, s.pile, s.burnt].flat();
  if (all.length !== 52 || new Set(all).size !== 52) throw new Error('A card has gone missing or been copied');
  for (const seat of [null, ...Array.from({ length: players }, (_, i) => i)]) {
    const allowed = new Set<string>([...s.up.flat(), ...s.pile, ...(seat === null ? [] : s.hands[seat]!)]);
    const leaked = cardsIn(game.view(s, seat)).filter((c) => !allowed.has(c));
    if (leaked.length) throw new Error(`Seat ${seat} was shown ${leaked}`);
  }
}

function whole(kinds: (BotLevel | 'random')[], options: Record<string, string>, rng: Rng, checking = true) {
  let { state } = game.start({ players: kinds.length, options }, rng);
  let steps = 0;
  while (!game.isOver(state)) {
    if (++steps > 20_000) throw new Error('This game never ends');
    if (checking) check(state, kinds.length);
    const before = state;
    let events: shithead.Event[];
    if (game.dealerDue(state)) {
      expect(game.toAct(state)).toEqual([]);
      ({ state, events } = game.dealerActs(state, rng));
    } else {
      const [seat, ...others] = game.toAct(state);
      expect(others).toEqual([]);
      const offers = game.moves(state, seat!);
      if (!offers.length) throw new Error('Stuck with no legal move');
      const kind = kinds[seat!]!;
      const move = kind === 'random' ? offers[rng.below(offers.length)]! : game.think(game.view(state, seat!), kind, rng);
      ({ state, events } = game.play(state, seat!, move));
    }
    if (checking) {
      // Whatever is said was on the table before or after it was said.
      const seen = new Set<string>([...before.up.flat(), ...before.pile, ...state.up.flat(), ...state.pile]);
      const told = cardsIn(events).filter((c) => !seen.has(c));
      if (told.length) throw new Error(`The table was told about ${told}`);
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    }
  }
  expect(state.out).toHaveLength(kinds.length - 1);
  expect(state.out).not.toContain(state.loser);
  return { state, steps };
}
const anyOptions = (rng: Rng) => Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));

describe('whole games', () => {
  it('200 random ones end, with every card accounted for and none given away', () => {
    let most = 0;
    for (let n = 0; n < 200; n++) {
      const rng = seededRng(n * 7919 + 5);
      const { steps } = whole(Array(2 + (n % 4)).fill('random'), anyOptions(rng), rng, n % 4 === 0 || n < 40);
      most = Math.max(most, steps);
    }
    console.log(`shithead: longest random game ${most} steps`);
  });
  it('computer players finish in good time', () => {
    for (const level of ['gentle', 'sharp'] as const) {
      const lengths: number[] = [];
      for (let n = 0; n < 1000; n++) {
        const rng = seededRng(n + 77);
        lengths.push(whole(Array(2 + (n % 4)).fill(level), anyOptions(rng), rng, n < 20).steps);
      }
      lengths.sort((a, b) => a - b);
      console.log(`shithead ${level}: median ${lengths[500]}, 95% ${lengths[950]}, longest ${lengths[999]} steps`);
      expect(lengths[950]).toBeLessThan(400);
    }
  });
  it('a sharp player loses far less often than random ones', () => {
    let lost = 0;
    for (let n = 0; n < 200; n++) {
      const kinds: (BotLevel | 'random')[] = ['random', 'random', 'random', 'random'];
      kinds[n % 4] = 'sharp';
      if (whole(kinds, {}, seededRng(n + 900), false).state.loser === n % 4) lost++;
    }
    console.log(`shithead: sharp lost ${lost} of 200 against three random players`);
    expect(lost).toBeLessThan(25);
  });
});
