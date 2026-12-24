import { describe, expect, it } from 'vitest';
import { fullDeck, IllegalMove, RANKS, seededRng, shuffle, solitaire as sol, suitOf, SUITS } from '../src/index.ts';
import type { Card, Rng } from '../src/index.ts';

type State = sol.State;
type Move = sol.Move;
const game = sol.solitaire;
const COUNT = Math.min(2000, Number(process.env.SNUG_GAMES ?? 200));

const deal = (seed: number, options: Record<string, string> = { winnable: 'no' }) => game.start({ players: 1, options }, seededRng(seed)).state;
const play = (s: State, ...list: Move[]) => list.reduce((at, m) => game.play(at, 0, m).state, s);

/** A position laid out by hand. Columns are "face down | face up"; cards left over sit home or in the stock. */
function table(columns: string[], over: Partial<State> = {}): State {
  const pile = (text = '') => text.trim().split(/\s+/).filter(Boolean) as Card[];
  const s = sol.layOut(fullDeck(), over.draw ?? 1, 1);
  const cols = Array.from({ length: 7 }, (_, i) => {
    const [down, up] = (columns[i] ?? '|').split('|');
    return { down: pile(down), up: pile(up) };
  });
  return { ...s, columns: cols, stock: [], waste: [], ...over };
}
const homeCards = (s: State) => SUITS.flatMap((suit, i) => RANKS.slice(0, s.home[i]).map((r) => `${r}${suit}` as Card));
const allCards = (s: State) => [...s.columns.flatMap((c) => [...c.down, ...c.up]), ...homeCards(s), ...s.stock, ...s.waste];
const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];
const has = (s: State, move: Partial<sol.CardMove>) => game.moves(s, 0).some((m) => m.t === 'move' && m.card === move.card && m.to === move.to);

describe('Solitaire', () => {
  it('deals one card to the first column up to seven in the last, only the last of each face up', () => {
    const s = deal(1);
    expect(s.columns.map((c) => [c.down.length, c.up.length])).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => [n, 1]));
    expect(s.stock).toHaveLength(24);
    expect(new Set(allCards(s)).size).toBe(52);
  });

  it('builds columns downwards in alternating colours, and suits upwards from the ace', () => {
    const s = table(['|6S', '|6D', '|5H 4C', '|AD', '|2D']);
    expect(has(s, { card: '5H', to: 0 })).toBe(true);
    expect(has(s, { card: '5H', to: 1 })).toBe(false);
    expect(has(s, { card: '4C', to: 0 })).toBe(false);
    expect(has(s, { card: 'AD', to: 'home' })).toBe(true);
    expect(has(s, { card: '2D', to: 'home' })).toBe(false);
    const moved = play(s, { t: 'move', card: '5H', to: 0 });
    expect(moved.columns[0]!.up).toEqual(['6S', '5H', '4C']);
    expect(has(play(s, { t: 'move', card: 'AD', to: 'home' }), { card: '2D', to: 'home' })).toBe(true);
  });

  it('turns up the hidden card a move uncovers, and says so', () => {
    const { state, events } = game.play(table(['|6S', '9C|5H']), 0, { t: 'move', card: '5H', to: 0 });
    expect(state.columns[1]).toEqual({ down: [], up: ['9C'] });
    expect(events).toEqual([{ t: 'move', seat: 0, card: '5H', more: 0, to: 0, onto: '6S', shown: '9C' }]);
  });

  it('puts only a king in an empty column, and never swaps one empty column for another', () => {
    const s = table(['|', '|QH', '3C|KS', '|KD QS']);
    expect(has(s, { card: 'QH', to: 0 })).toBe(false);
    expect(has(s, { card: 'KS', to: 0 })).toBe(true);
    expect(has(s, { card: 'KD', to: 0 })).toBe(false);
  });

  it('lets a card come back down from the top', () => {
    const s = table(['|6S'], { home: [0, 0, 5, 0] });
    expect(has(s, { card: '5H', to: 0 })).toBe(true);
    expect(play(s, { t: 'move', card: '5H', to: 0 }).home).toEqual([0, 0, 4, 0]);
  });

  it.each([1, 3] as const)('turns %i at a time, and goes round again in the same order', (draw) => {
    let s = deal(2, { draw: String(draw), winnable: 'no' });
    const order: Card[] = [];
    for (let i = 0; i < 24 / draw; i++) { s = play(s, { t: 'turn' }); order.push(s.waste.at(-1)!); }
    expect(s.stock).toHaveLength(0);
    s = play(s, { t: 'turn' });
    expect([s.stock.length, s.waste.length]).toEqual([24, 0]);
    for (const card of order) { s = play(s, { t: 'turn' }); expect(s.waste.at(-1)).toBe(card); }
  });

  it('undoes one move at a time, right back to the deal', () => {
    const rng = seededRng(5);
    const past = [deal(5)];
    for (let i = 0; i < 60; i++) {
      const s = past.at(-1)!;
      const list = game.moves(s, 0).filter((m) => m.t === 'move' || m.t === 'turn');
      past.push(play(s, list[rng.below(list.length)]!));
    }
    let s = past.pop()!;
    while (past.length) { s = play(s, { t: 'undo' }); expect(s).toEqual(past.pop()); }
    expect(game.moves(s, 0).some((m) => m.t === 'undo')).toBe(false);
  });

  it('refuses anything not on the list, however garbled', () => {
    const s = deal(3);
    for (const bad of [null, undefined, 7, 'turn', [], {}, { t: 'finish' }, { t: 'undo' }, { t: 'move' }, { t: 'move', card: 'KS', to: '0' }, { t: 'move', card: {}, to: 9 }, { t: 'move', card: 'AS', to: -1 }, { t: '__proto__' }]) {
      expect(() => game.play(s, 0, bad), JSON.stringify(bad)).toThrow(IllegalMove);
    }
    expect(() => game.play(s, 1, { t: 'turn' })).toThrow(IllegalMove);
  });

  it('ends without a winner when the player gives up', () => {
    const s = play(deal(4), { t: 'give-up' });
    expect(game.isOver(s)).toBe(true);
    expect(game.view(s, 0).winner).toBeNull();
    expect(game.moves(s, 0)).toEqual([]);
  });

  it('finishes by itself, a card at a time, once every card is face up', () => {
    const run = (color: [string, string]) => RANKS.slice().reverse().map((r, i) => r + color[i % 2]).join(' ');
    const whole = table([`|${run(['S', 'H'])}`, `|${run(['H', 'S'])}`, `|${run(['C', 'D'])}`], { stock: RANKS.map((r, i) => (r + (i % 2 ? 'C' : 'D')) as Card) });
    expect(new Set(allCards(whole)).size).toBe(52);
    let s = play(whole, { t: 'finish' });
    let steps = 0;
    while (!game.isOver(s)) {
      const before = homeCards(s).length;
      s = game.dealerActs(s, seededRng(1)).state;
      expect(homeCards(s).length - before).toBeLessThanOrEqual(1);
      steps++;
    }
    expect(s.won).toBe(true);
    expect(steps).toBeGreaterThanOrEqual(52);
    // Not while something is still face down.
    expect(game.moves(table(['3C|KS']), 0).some((m) => m.t === 'finish')).toBe(false);
  });

  it('says when nothing useful is left, but not before every card has been seen', () => {
    // The four is stuck, and nothing in the stock helps.
    const s = table(['9C 2S|4H', '|KS QH', '|KH QS', '|KC QD', '|KD QC'], { stock: ['8H', '8D'] });
    expect(game.view(s, 0).you).toMatchObject({ hint: { t: 'turn' }, stuck: null });
    const seen = play(s, { t: 'turn' }, { t: 'turn' });
    expect(game.view(seen, 0).you).toMatchObject({ hint: null, stuck: 'sure' });
    // A card coming back from the top can be the way on, and then it isn't stuck.
    const back = { ...table(['9C 2S|4H'], { home: [5, 0, 0, 0] }), known: true };
    back.columns[1]!.up = ['6H'];
    expect(game.view(back, 0).you).toMatchObject({ hint: { t: 'move', card: '5C', to: 1 }, stuck: null });
  });

  it('knows when a tapped card has only one place worth offering', () => {
    const places = (s: State, card: Card) => sol.placesFor(game.view(s, 0), card).worth;
    expect(places(table(['|6S', '|6C', '|5H']), '5H')).toEqual([0, 1]);
    // A two is never needed below, so it goes straight home; a five might be, so ask.
    expect(places(table(['|3S', '|2H'], { home: [0, 0, 1, 0] }), '2H')).toEqual(['home']);
    expect(places(table(['|6S', '|5H'], { home: [0, 0, 4, 0] }), '5H')).toEqual(['home', 0]);
    expect(places(table(['|', '|', '9C|KS']), 'KS')).toHaveLength(1);
    expect(places(table(['|9C']), '9C')).toEqual([]);
  });

  it('gives the same hint whatever the hidden cards are', () => {
    for (let seed = 0; seed < 60; seed++) {
      const rng = seededRng(seed);
      let s = deal(seed, { winnable: 'no', draw: seed % 2 ? '3' : '1' });
      for (let i = 0; i < 3 * seed; i++) {
        const { hint } = game.view(s, 0).you!;
        if (!hint) break;
        s = play(s, hint);
        // Shuffle the cards nobody has seen and put them back any old way.
        const unseen = shuffle([...s.columns.flatMap((c) => c.down), ...(s.known ? [] : s.stock)], rng);
        const other: State = {
          ...s, columns: s.columns.map((c) => ({ up: c.up, down: unseen.splice(0, c.down.length) })),
          stock: s.known ? s.stock : unseen.splice(0),
        };
        const a = game.view(s, 0);
        const b = game.view(other, 0);
        expect(b).toEqual(a);
      }
    }
  });

  it(`stays whole and gives nothing away through ${COUNT} random games`, () => {
    let wins = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n + 1);
      let s = deal(n, { winnable: 'no', draw: n % 2 ? '3' : '1' });
      for (let i = 0; i < 250 && !game.isOver(s); i++) {
        const list = game.moves(s, 0).filter((m) => m.t !== 'give-up');
        const { state, events } = game.dealerDue(s) ? game.dealerActs(s, rng) : game.play(s, 0, list[rng.below(list.length)]!);
        s = state;
        if (allCards(s).length !== 52 || new Set(allCards(s)).size !== 52) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        expect(game.isOver(s) || game.dealerDue(s) || game.moves(s, 0).length > 0).toBe(true);
        const hidden = new Set<string>([...s.stock, ...s.columns.flatMap((c) => c.down)]);
        if (i % 5 === 0) {
          for (const seat of [0, null, 1]) {
            const view = game.view(s, seat);
            const leaked = cardsIn(view).filter((c) => hidden.has(c));
            if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
            if (seat !== 0) expect(view.you).toBeNull();
          }
          expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        }
        expect(cardsIn(events).filter((c) => hidden.has(c))).toEqual([]);
      }
      if (s.won) wins++;
      else if (!game.isOver(s)) expect(game.isOver(play(s, ...(game.dealerDue(s) ? [] : [{ t: 'give-up' } as const])))).toBe(!game.dealerDue(s));
    }
    console.log(`Solitaire: ${COUNT} random games, ${wins} won by luck`);
  });
});

/** Plays to the end by the hints alone, and says whether it won. */
function follow(start: State, rng: Rng, level: 'sharp' | 'gentle' | 'random'): boolean {
  let s = start;
  const cap = level === 'sharp' ? 2000 : 400;
  for (let i = 0; i < cap; i++) {
    if (game.isOver(s)) return s.won;
    if (game.dealerDue(s)) { s = game.dealerActs(s, rng).state; continue; }
    const list = game.moves(s, 0).filter((m) => m.t === 'move' || m.t === 'turn' || m.t === 'finish');
    s = play(s, level === 'random' ? list[rng.below(list.length)]! : game.think(game.view(s, 0), level, rng));
  }
  if (level === 'sharp') throw new Error('The hints go round in circles');
  return false;
}

describe('Solitaire hints and deals', () => {
  it.each(['1', '3'])('hints always lead somewhere, and win far more often than luck (turning %s)', (draw) => {
    let hints = 0;
    let luck = 0;
    const games = 100;
    for (let n = 0; n < games; n++) {
      const s = deal(n, { winnable: 'yes', draw });
      if (follow(s, seededRng(n), 'sharp')) hints++;
      if (follow(s, seededRng(n), 'random')) luck++;
    }
    console.log(`Solitaire turning ${draw}: hints won ${hints} of ${games}, random moves ${luck}`);
    expect(hints).toBeGreaterThan(luck + 10);
  });

  it.each(['1', '3'])('a deal said to be winnable really can be won, by the rules of the game (turning %s)', (draw) => {
    let found = 0;
    let longest = 0;
    for (let n = 0; n < 40; n++) {
      const began = performance.now();
      let s = deal(n, { winnable: 'yes', draw });
      longest = Math.max(longest, performance.now() - began);
      const num = (c: Card) => SUITS.indexOf(suitOf(c)) * 13 + RANKS.indexOf(c.slice(0, -1) as never);
      const { path } = sol.search({
        draw: s.draw, down: s.columns.map((c) => c.down.map(num)), up: s.columns.map((c) => c.up.map(num)),
        home: [0, 0, 0, 0], talon: [...s.stock].reverse().map(num), turned: 0,
      }, 'win', 400);
      if (!path) continue;
      found++;
      for (const step of path) {
        for (let i = 0; i < step.turns; i++) s = play(s, { t: 'turn' });
        s = play(s, { t: 'move', card: `${RANKS[step.card % 13]}${SUITS[Math.floor(step.card / 13)]}` as Card, to: step.to === 7 ? 'home' : step.to });
      }
      expect(s.won).toBe(true);
    }
    console.log(`Solitaire turning ${draw}: ${found} of 40 deals proved winnable, longest deal ${Math.round(longest)} ms`);
    expect(found).toBe(40);
  });
});
