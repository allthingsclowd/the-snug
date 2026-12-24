import { describe, expect, it } from 'vitest';
import { IllegalMove, chaseTheAce as cta, rankOf, seededRng } from '../src/index.ts';
import type { BotLevel, Card } from '../src/index.ts';
import { cardsIn } from './table-games.ts';

const game = cta.chaseTheAce;
type State = cta.State;
const COUNT = Number(process.env.SNUG_GAMES ?? 200);

/** A deal laid out by hand: seat 0 to go, and the last seat dealing. '-' is a player who is out. */
function laid(cards: string, over: Partial<State> = {}, config: Partial<cta.Config> = {}): State {
  const hands = cards.split(' ').map((c) => (c === '-' ? null : c as Card));
  const none = hands.map(() => null);
  return {
    config: { players: hands.length, lives: 3, dealerKing: 'keep', ...config },
    phase: 'choose', round: 1, dealer: hands.length - 1, turn: 0, hands, stock: ['9C', '8C'],
    lives: hands.map((h) => (h ? 3 : 0)), shown: hands.map(() => false), did: [...none], took: [...none],
    lost: [], last: { t: 'deal', dealer: hands.length - 1, first: 0, round: 1 }, goes: 0, winner: null, ...over,
  };
}
const keep = (s: State, seat: number) => game.play(s, seat, { t: 'keep' });
const swap = (s: State, seat: number) => game.play(s, seat, { t: 'swap' });
const deal = (s: State) => game.dealerActs(s, seededRng(1));

describe('Chase the Ace', () => {
  it('deals one card and three lives each, and starts on the dealer’s left', () => {
    const { state, events } = game.start({ players: 5, options: {} }, seededRng(4));
    expect(state.hands.filter(Boolean)).toHaveLength(5);
    expect(state.stock).toHaveLength(47);
    expect(state.lives).toEqual([3, 3, 3, 3, 3]);
    expect(state.turn).toBe((state.dealer + 1) % 5);
    expect(events).toEqual([{ t: 'deal', dealer: state.dealer, first: state.turn, round: 1 }]);
  });

  it('keeping passes the go on, and tells nobody the card', () => {
    const step = keep(laid('4C 5D 6H'), 0);
    expect(step.events).toEqual([{ t: 'keep', seat: 0 }]);
    expect(game.toAct(step.state)).toEqual([1]);
    expect(JSON.stringify([game.view(step.state, 1), step.events])).not.toContain('4C');
  });

  it('swaps with the player on the left, who then knows where their old card went', () => {
    const { state, events } = swap(laid('4C 5D 6H'), 0);
    expect(events).toEqual([{ t: 'swap', seat: 0, to: 1 }]);
    expect(state.hands).toEqual(['5D', '4C', '6H']);
    expect(game.view(state, 1).you).toMatchObject({ card: '4C', took: { seat: 0, card: '5D' } });
    expect(JSON.stringify([game.view(state, 2), game.view(state, null)])).not.toMatch(/4C|5D/);
  });

  it('a king stops a swap, is shown to everyone, and its owner has no go', () => {
    const { state, events } = swap(laid('4C KD 6H'), 0);
    expect(events).toEqual([{ t: 'king', seat: 0, to: 1, card: 'KD' }]);
    expect(state.hands).toEqual(['4C', 'KD', '6H']);
    expect(game.view(state, null).seats[1]!.card).toBe('KD');
    expect(game.toAct(state)).toEqual([2]);
  });

  it('goes straight to showing the cards when it was the dealer who had the king', () => {
    const s = swap(laid('9C 4C KD', { turn: 1 }), 1).state;
    expect(game.toAct(s)).toEqual([]);
    expect(deal(s).events[0]).toMatchObject({ t: 'show', lost: [1] });
  });

  it('lets a player with a king only keep it', () => {
    const s = laid('KC 5D 6H');
    expect(game.moves(s, 0)).toEqual([{ t: 'keep' }]);
    expect(() => swap(s, 0)).toThrow(IllegalMove);
  });

  it('skips players who are out, to swap with and to go next', () => {
    const { state, events } = swap(laid('4C - 6H 7S'), 0);
    expect(events).toEqual([{ t: 'swap', seat: 0, to: 2 }]);
    expect(game.toAct(state)).toEqual([2]);
  });

  it('has the dealer swap with the pack, telling the others only that it happened', () => {
    const { state, events } = swap(laid('9C 5D 2H', { turn: 2, stock: ['8C', '7C'] }), 2);
    expect(events).toEqual([{ t: 'cut', seat: 2, king: null }]);
    expect(game.view(state, 2).you!.card).toBe('8C');
    expect(JSON.stringify([game.view(state, 0), events])).not.toContain('8C');
    expect(game.toAct(state)).toEqual([]);
  });

  it('has the dealer keep their card if they cut a king', () => {
    const { state, events } = swap(laid('9C 5D 2H', { turn: 2, stock: ['KS', '7C'] }), 2);
    expect(events).toEqual([{ t: 'cut', seat: 2, king: 'KS' }]);
    expect(state.hands[2]).toBe('2H');
    expect(deal(state).events[0]).toMatchObject({ t: 'show', lost: [2], king: false });
  });

  it('or, as a house rule, has the dealer alone lose a life for cutting a king', () => {
    const { state } = swap(laid('2C 5D 6H', { turn: 2, stock: ['KS', '7C'] }, { dealerKing: 'life' }), 2);
    const shown = deal(state);
    expect(shown.events[0]).toMatchObject({ t: 'show', lost: [2], king: true });
    expect(shown.state.lives).toEqual([3, 3, 2]);
  });

  it('shows every card at the end, and the lowest loses a life, aces low', () => {
    const { state, events } = deal(laid('9C AD 2H', { phase: 'show' }));
    expect(events).toEqual([{
      t: 'show', cards: [{ seat: 0, card: '9C' }, { seat: 1, card: 'AD' }, { seat: 2, card: '2H' }], lost: [1], out: [], saved: false, king: false,
    }]);
    expect(state.lives).toEqual([3, 2, 3]);
    expect(state.phase).toBe('dealt');
    expect(game.view(state, null).seats.map((s) => s.card)).toEqual(['9C', 'AD', '2H']);
  });

  it('costs everyone who ties for lowest a life', () => {
    expect(deal(laid('4C 4D 6H', { phase: 'show' })).state.lives).toEqual([2, 2, 3]);
  });

  it('puts out whoever loses their last life, and passes the deal to the next player still in', () => {
    const { state, events } = deal(laid('9C 8D 7S 2H', { phase: 'show', lives: [3, 3, 1, 1], dealer: 2 }));
    expect(events[0]).toMatchObject({ lost: [3], out: [3] });
    // Not out until the cards have been read, so the table waits for them like anyone else.
    expect(game.view(state, 3).seats[3]).toMatchObject({ lives: 0, out: false });
    const next = deal(state);
    expect(game.view(next.state, 3).seats[3]).toMatchObject({ cards: 0, out: true });
    expect(next.events).toEqual([{ t: 'deal', dealer: 0, first: 1, round: 2 }]);
    expect(next.state.hands[3]).toBeNull();
    expect(next.state.stock).toHaveLength(49);
  });

  it('spares everyone if the last players would all go out together', () => {
    const { state, events } = deal(laid('- 4D 4H', { phase: 'show', lives: [0, 1, 1] }));
    expect(events[0]).toMatchObject({ lost: [1, 2], out: [], saved: true });
    expect(state.lives).toEqual([0, 1, 1]);
    expect(deal(state).events[0]).toMatchObject({ t: 'deal' });
  });

  it('is won by the last player with a life left', () => {
    const shown = deal(laid('- 4D 5H', { phase: 'show', lives: [0, 1, 2] }));
    expect(game.isOver(shown.state)).toBe(false);
    const over = deal(shown.state);
    expect(over.events).toEqual([{ t: 'over', seat: 2, lives: 2 }]);
    expect(game.view(over.state, 0)).toMatchObject({ winner: 2, phase: 'over', turn: null });
  });

  it('refuses anything it did not offer', () => {
    const s = laid('4C 5D 6H');
    for (const move of [null, undefined, 'keep', 0, [], {}, { t: 'cut' }, { t: 'take' }]) expect(() => game.play(s, 0, move), JSON.stringify(move)).toThrow(IllegalMove);
    expect(() => keep(s, 1)).toThrow(IllegalMove);
    expect(() => keep({ ...s, phase: 'dealt' }, 0)).toThrow(IllegalMove);
    expect(() => deal(s)).toThrow(IllegalMove);
    expect(() => game.start({ players: 9, options: {} }, seededRng(1))).toThrow(RangeError);
  });
});

describe('computer players at Chase the Ace', () => {
  const sharp = (s: State, seat: number) => game.think(game.view(s, seat), 'sharp', seededRng(1)).t;

  it('get rid of a low card and hold a high one', () => {
    expect(sharp(laid('2C 5D 6H 7S'), 0)).toBe('swap');
    expect(sharp(laid('JC 5D 6H 7S'), 0)).toBe('keep');
  });

  it('keep even a low card when they know someone has a lower one', () => {
    const s = swap(laid('4C 2D 6H'), 0).state;
    expect(sharp(s, 1)).toBe('keep');
  });

  it('play better when sharp than when gentle, and both better than chance', () => {
    const wins = (levels: (BotLevel | 'random')[]) => {
      let won = 0;
      for (let n = 0; n < 2000; n++) {
        const rng = seededRng(n);
        const me = n % levels.length;
        let { state } = game.start({ players: levels.length, options: {} }, rng);
        while (!game.isOver(state)) {
          const [seat] = game.toAct(state);
          if (seat === undefined) { ({ state } = game.dealerActs(state, rng)); continue; }
          const level = levels[(seat - me + levels.length) % levels.length]!;
          const moves = game.moves(state, seat);
          const move = level === 'random' ? moves[rng.below(moves.length)]! : game.think(game.view(state, seat), level, rng);
          ({ state } = game.play(state, seat, move));
        }
        if (state.winner === me) won++;
      }
      return won / 2000;
    };
    const chance = 1 / 4;
    const result = { gentle: wins(['gentle', 'random', 'random', 'random']), sharp: wins(['sharp', 'gentle', 'gentle', 'gentle']) };
    console.log('Chase the Ace, wins out of four players:', result);
    expect(result.gentle).toBeGreaterThan(chance + 0.05);
    expect(result.sharp).toBeGreaterThan(chance + 0.02);
  });
});

describe('whole games of Chase the Ace', () => {
  it('keep the pack whole, give nothing away, never stick, and leave one winner', () => {
    let longest = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n * 17 + 3);
      const players = 2 + (n % 7);
      let step = game.start({ players, options: { lives: ['3', '5', '1'][n % 3]!, dealerKing: n % 2 ? 'keep' : 'life' } }, rng);
      let turns = 0;
      for (;;) {
        const s = step.state;
        const all = [...s.hands.filter((c) => c !== null), ...s.stock];
        if (all.length !== 52 || new Set(all).size !== 52) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        const facedUp = s.phase === 'dealt' || s.phase === 'over';
        const open = new Set<string>([...s.hands.filter((c, i) => c && (facedUp || s.shown[i])) as Card[], ...cardsIn(step.events).filter((c) => rankOf(c as Card) === 'K')]);
        if (cardsIn(step.events).some((c) => !open.has(c))) throw new Error(`Game ${n}: the table was told too much`);
        for (const seat of [null, ...s.hands.keys()]) {
          const mine = new Set<string>(seat === null ? [] : [s.hands[seat], s.took[seat]?.card].filter((c) => !!c) as Card[]);
          const leaked = cardsIn(game.view(s, seat)).filter((c) => !mine.has(c) && !open.has(c));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
          const took = seat === null ? null : s.took[seat];
          if (took && s.hands[took.seat] !== took.card) throw new Error(`Game ${n}: seat ${seat} was told something untrue`);
        }
        if (game.isOver(s)) break;
        if (++turns > 5000) throw new Error(`Game ${n} never ends`);
        if (game.dealerDue(s)) step = game.dealerActs(s, rng);
        else {
          const [seat, ...more] = game.toAct(s);
          if (seat === undefined || more.length || s.lives[seat] === 0) throw new Error(`Game ${n}: stuck, or the wrong player to act`);
          for (let i = 0; i < players; i++) if (i !== seat && game.moves(s, i).length) throw new Error(`Game ${n}: seat ${i} could move out of turn`);
          step = game.play(s, seat, game.think(game.view(s, seat), n % 2 ? 'gentle' : 'sharp', rng));
        }
      }
      longest = Math.max(longest, turns);
      expect(step.state.lives.filter((l) => l > 0)).toHaveLength(1);
      expect(step.state.lives[step.state.winner!]).toBeGreaterThan(0);
    }
    console.log(`Chase the Ace: ${COUNT} games, longest ${longest} steps`);
  });
});
