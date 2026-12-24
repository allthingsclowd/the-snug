import { describe, expect, it } from 'vitest';
import { fullDeck, IllegalMove, pontoon as p, seededRng } from '../src/index.ts';
import type { BotLevel, Card, Options } from '../src/index.ts';
import { cards } from './helpers.ts';

const { isPontoon, low, pays, pontoon: game, total } = p;
type State = p.State;
type Event = p.Event;
type Move = p.Move;

const stick: Move = { t: 'stick' };
const twist: Move = { t: 'twist' };
const split: Move = { t: 'split' };
const buy = (amount: number): Move => ({ t: 'buy', amount });

/** Seat 0 has the bank. `hands` are each seat's first two cards, and `then` the cards that follow. */
function table(hands: string[], then = '', options: Options = {}): State {
  let s: State | null = null;
  for (let seed = 1; !s; seed++) {
    const { state } = game.start({ players: hands.length, options }, seededRng(seed));
    if (state.bank === 0) s = state;
  }
  const dealt = hands.map(cards);
  const next = then ? cards(then) : [];
  const order = [...dealt.slice(1), dealt[0]!];
  const used = new Set<Card>([...dealt.flat(), ...next]);
  return {
    ...s,
    hands: s.hands.map((hs, i) => [{ ...hs[0]!, cards: [dealt[i]![0]!] }]),
    stock: [...order.map((h) => h[1]!), ...next, ...fullDeck().filter((c) => !used.has(c))],
  };
}

function run(state: State, ...script: [number, Move][]): { state: State; events: Event[] } {
  const events: Event[] = [];
  let s = state;
  const deal = () => {
    while (game.dealerDue(s) && s.phase !== 'dealt') {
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
/** Everyone but the bank stakes this much. */
const staked = (s: State, ...amounts: number[]) => run(s, ...amounts.map((amount, i): [number, Move] => [i + 1, { t: 'stake', amount }]));
const kinds = (s: State) => game.moves(s, game.toAct(s)[0]!).map((o) => o.t);

describe('counting', () => {
  it.each([
    ['AS KD', 21, 11], ['AS AD', 12, 2], ['AS 5D 5C', 21, 11], ['AS 9D 5C', 15, 15], ['KS QD 2C', 22, 22], ['10S 9D', 19, 19], ['AS AD AC AH 7S', 21, 11],
  ])('%s makes %i, or %i with every ace as one', (text, t, l) => {
    expect([total(cards(text)), low(cards(text))]).toEqual([t, l]);
  });
  it('a pontoon is an ace and a ten or picture, in two cards', () => {
    expect(['AS KD', '10H AC', 'JS AD'].map((t) => isPontoon(cards(t)))).toEqual([true, true, true]);
    expect(['AS 5D 5C', 'KD QS', 'AS 9D'].map((t) => isPontoon(cards(t)))).toEqual([false, false, false]);
  });
});

describe('who beats the bank', () => {
  const s = (done: p.Finish, n = 21) => ({ done, total: n });
  it.each([
    ['higher wins the stake', s('stick', 18), s('stick', 19), 1],
    ['the bank wins ties', s('stick', 19), s('stick', 19), -1],
    ['lower loses', s('stick', 20), s('stick', 19), -1],
    ['a pontoon is paid double', s('stick', 21), s('pontoon'), 2],
    ['a five card trick is paid double, even against 21', s('stick', 21), s('trick', 16), 2],
    ['a bust bank pays everybody', s('bust', 22), s('stick', 15), 1],
    ['and pays double as usual', s('bust', 22), s('trick', 20), 2],
    ['a bank’s pontoon takes double, even from a pontoon', s('pontoon'), s('pontoon'), -2],
    ['a bank’s five card trick takes double, even from another', s('trick', 18), s('trick', 21), -2],
    ['but pays a pontoon double', s('trick', 18), s('pontoon'), 2],
    ['bust loses whatever the bank does', s('bust', 25), s('bust', 23), -1],
  ])('%s', (_, bank, hand, gain) => expect(pays(bank, hand)).toBe(gain));
});

describe('a turn', () => {
  it('takes stakes from the bank’s left before the second card', () => {
    const s = table(['10S 8D', '9S 9D', '5S 6D']);
    expect(game.toAct(s)).toEqual([1]);
    expect(game.moves(s, 1)).toEqual([{ t: 'stake', min: 1, max: 10 }]);
    const r = game.play(s, 1, { t: 'stake', amount: 4 });
    expect(game.toAct(r.state)).toEqual([2]);
    const all = game.play(r.state, 2, { t: 'stake', amount: 10 }).state;
    expect(game.toAct(all)).toEqual([]);
    expect(game.dealerDue(all)).toBe(true);
  });

  it('refuses anything garbled', () => {
    const s = table(['10S 8D', '9S 9D', '5S 6D']);
    const stake = (amount: unknown) => ({ t: 'stake', amount });
    for (const m of [null, 3, 'stick', {}, stake(0), stake(11), stake(2.5), stake('5'), stake(NaN), stake([5]), stick, twist, { t: 'constructor' }]) {
      expect(() => game.play(s, 1, m), JSON.stringify(m)).toThrow(IllegalMove);
    }
    expect(() => game.play(s, 0, stake(5))).toThrow(IllegalMove);
  });

  it('may only stick on 15 or more, or 16 if the house says so', () => {
    expect(kinds(staked(table(['10S 8D', '10H 5D']), 5).state)).toEqual(['stick', 'twist', 'buy']);
    expect(kinds(staked(table(['10S 8D', '10H 4D']), 5).state)).toEqual(['twist', 'buy']);
    expect(kinds(staked(table(['10S 8D', '10H 5D'], '', { stick: '16' }), 5).state)).toEqual(['twist', 'buy']);
  });

  it('limits what a card may cost: up to twice the stake, then never more than the last', () => {
    let s = staked(table(['10S 8D', '2H 3D'], '2S 2C 3S'), 4).state;
    expect(game.moves(s, 1)).toContainEqual({ t: 'buy', min: 4, max: 8 });
    expect(() => game.play(s, 1, buy(9))).toThrow(IllegalMove);
    s = run(s, [1, buy(6)]).state;
    expect(game.moves(s, 1)).toContainEqual({ t: 'buy', min: 4, max: 6 });
    expect(s.hands[1]![0]).toMatchObject({ stake: 10, up: [false, false, false] });
    // After a twist, no more buying.
    s = run(s, [1, twist]).state;
    expect(kinds(s)).toEqual(['twist']);
    expect(s.hands[1]![0]!.up).toEqual([false, false, false, true]);
  });

  it('goes bust over 21, face up, and the bank takes the stake at once', () => {
    const r = run(staked(table(['10S 8D', '10H 6D', '10D 9D'], 'KS'), 5, 5).state, [1, twist]);
    expect(r.events).toContainEqual({ t: 'bust', seat: 1, total: 26, stake: 5, bank: false });
    expect(r.state.scores).toEqual([105, 95, 100]);
    expect(game.view(r.state, 2).hands[1]![0]!.cards).toEqual(['10H', '6D', 'KS']);
    expect(game.toAct(r.state)).toEqual([2]);
  });

  it('five cards without going over is a five card trick, paid double', () => {
    const r = run(staked(table(['10S KD', '2H 3D'], '2S 2C 3S'), 5).state, [1, twist], [1, twist], [1, twist], [0, stick]);
    expect(r.events).toContainEqual({ t: 'five', seat: 1 });
    expect(r.state.scores).toEqual([90, 110]);
  });

  it('a soft 21 may go on for the five card trick', () => {
    const s = run(staked(table(['10S KD', 'AH 3D'], '2S 5C KC'), 5).state, [1, twist], [1, twist]).state;
    expect(total(s.hands[1]![0]!.cards)).toBe(21);
    expect(kinds(s)).toContain('twist');
    expect(run(s, [1, twist]).state.hands[1]![0]!.done).toBe('trick');
  });
});

describe('splitting', () => {
  it('makes two hands, each with the first stake, played in turn', () => {
    let s = staked(table(['10S 8D', '8H 8C'], '10C 3C 9C'), 5).state;
    expect(kinds(s)).toEqual(['stick', 'twist', 'buy', 'split']);
    s = run(s, [1, split]).state;
    expect(s.hands[1]!.map((h) => [h.cards.join(' '), h.stake])).toEqual([['8H 10C', 5], ['8C 3C', 5]]);
    const r = run(s, [1, stick], [1, buy(10)], [1, stick], [0, stick]);
    // 18 loses to the bank's 18; 20 wins fifteen.
    expect(r.state.scores).toEqual([90, 110]);
  });
  it('is only for cards of the same rank: a queen and a jack won’t do', () => {
    expect(kinds(staked(table(['10S 8D', 'QH JC']), 5).state)).not.toContain('split');
    expect(kinds(staked(table(['10S 8D', 'QH QC']), 5).state)).toContain('split');
  });
  it('stops at four hands', () => {
    const s = staked(table(['10S 9D', '8H 8C'], '8S 8D 2C 3C 4C 5C'), 1).state;
    const three = run(s, [1, split], [1, split]).state;
    expect(three.hands[1]!.length).toBe(3);
    // A fourth hand, and then no more, even with another pair.
    const again: State = { ...three, hands: three.hands.map((hs, i) => (i === 1 ? [{ ...hs[0]!, cards: cards('7S 7D') }, ...hs.slice(1)] : hs)), stock: cards('7H 7C 2S 3S 4S') };
    const four = run(again, [1, split]).state;
    expect(four.hands[1]!.length).toBe(4);
    expect(four.hands[1]![0]!.cards).toEqual(['7S', '7H']);
    expect(kinds(four)).not.toContain('split');
  });
  it('a pontoon on a split hand is paid double but doesn’t win the bank', () => {
    const r = run(staked(table(['10S 9D', 'AH AC'], 'KS 9C'), 5).state, [1, split], [1, stick], [0, stick]);
    expect(r.state.hands[1]!.map((h) => h.done)).toEqual(['pontoon', 'stick']);
    // Ten for the pontoon and five for the twenty.
    expect(r.state.scores).toEqual([85, 115]);
    expect(r.state.nextBank).toBe(0);
  });
});

describe('the bank', () => {
  it('shows a pontoon at once and collects double from everyone', () => {
    const r = staked(table(['AS KD', '10H 6D', 'AH QD']), 5, 3);
    expect(r.state.phase).toBe('dealt');
    expect(r.state.scores).toEqual([116, 90, 94]);
    expect(r.state.nextBank).toBe(0);
  });
  it('plays last, face up, and may stop on anything', () => {
    const s = run(staked(table(['4S 5D', '10H 6D']), 5).state, [1, stick]).state;
    expect(s.phase).toBe('bank');
    expect(kinds(s)).toEqual(['stick', 'twist']);
    expect(game.view(s, 1).hands[0]![0]!.cards).toEqual(['4S', '5D']);
    expect(game.view(s, 0).hands[1]![0]!.cards).toEqual([null, null]);
  });
  it('need not play when everyone has gone bust', () => {
    const r = run(staked(table(['4S 5D', '10H 6D'], 'KC'), 5).state, [1, twist]);
    expect(r.state.phase).toBe('dealt');
    expect(r.events.some((e) => e.t === 'reveal')).toBe(false);
    expect(r.state.scores).toEqual([105, 95]);
  });
  it('passes to whoever has a pontoon, the nearest on its left first', () => {
    const r = run(staked(table(['10S 9D', '10H 9H', 'AH QD', 'AC JD']), 5, 5, 5).state, [1, stick], [0, stick]);
    expect(r.state.nextBank).toBe(2);
    const next = game.dealerActs(r.state, seededRng(9));
    expect(next.state.bank).toBe(2);
    expect(next.events[0]).toMatchObject({ newBank: true, bank: 2 });
    expect(game.toAct(next.state)).toEqual([3]);
  });
  it('or simply moves left, if the house says so', () => {
    const r = run(staked(table(['10S 9D', '10H 9H', '10D 8D'], '', { bank: 'left' }), 5, 5).state, [1, stick], [2, stick], [0, stick]);
    expect(r.state.nextBank).toBe(1);
  });
});

describe('the end', () => {
  const lastRound = (scores: number[]): State => ({ ...table(['10S 9D', '10H 8H', '10D 8D']), round: 10, scores, before: scores });
  it('comes after the last round, and most chips wins', () => {
    const r = run(lastRound([100, 130, 70]), [1, { t: 'stake', amount: 5 }], [2, { t: 'stake', amount: 5 }], [1, stick], [2, stick], [0, stick]);
    expect(r.state.scores).toEqual([110, 125, 65]);
    const end = game.dealerActs(r.state, seededRng(1));
    expect(game.isOver(end.state)).toBe(true);
    expect(end.events).toEqual([{ t: 'over', side: 1, seats: [1] }]);
  });
  it('waits for one more round if two are level at the top', () => {
    const r = run(lastRound([110, 125, 65]), [1, { t: 'stake', amount: 5 }], [2, { t: 'stake', amount: 5 }], [1, stick], [2, stick], [0, stick]);
    expect(r.state.scores.slice(0, 2)).toEqual([120, 120]);
    expect(game.dealerActs(r.state, seededRng(1)).events[0]).toMatchObject({ t: 'deal', round: 11, extra: true });
  });
  it('scores may go below nothing, and the player plays on', () => {
    const s = { ...table(['10S 9D', '10H 8H']), scores: [198, 2], before: [198, 2] };
    const r = run(s, [1, { t: 'stake', amount: 10 }], [1, stick], [0, stick]);
    expect(r.state.scores).toEqual([208, -8]);
    expect(game.toAct(game.dealerActs(r.state, seededRng(1)).state)).toEqual([1]);
  });
});

// ---------------------------------------------------------------- whole games

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];
const COUNT = Number(process.env.SNUG_GAMES ?? 200);

describe('whole random games', () => {
  it(`${COUNT} of them keep every card and chip, give nothing away, and end`, () => {
    let steps = 0;
    let splits = 0;
    let most = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n * 7919 + 3);
      const players = 2 + (n % 6);
      const options: Options = Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));
      let { state, events } = game.start({ players, options }, rng);
      // Half the games split whenever they can, to try the pack.
      const keen = n % 2 === 0;
      for (let turns = 0; !game.isOver(state); turns++) {
        if (turns > 20_000) throw new Error(`Game ${n} never ends`);
        if (game.dealerDue(state)) ({ state, events } = game.dealerActs(state, rng));
        else {
          const [seat, ...more] = game.toAct(state);
          expect(more).toEqual([]);
          const list = game.moves(state, seat!);
          expect(list.length).toBeGreaterThan(0);
          for (let i = 0; i < players; i++) if (i !== seat && game.moves(state, i).length) throw new Error('out of turn');
          const o = (keen && list.find((x) => x.t === 'split')) || list[rng.below(list.length)]!;
          if (o.t === 'split') splits++;
          const move = 'min' in o ? { t: o.t, amount: o.min + rng.below(o.max - o.min + 1) } : { t: o.t };
          ({ state, events } = game.play(state, seat!, move));
        }
        steps++;
        most = Math.max(most, state.hands.flat().length);
        const pack = [...state.hands.flat().flatMap((h) => h.cards), ...state.stock];
        if (pack.length !== 52 || new Set(pack).size !== 52 || pack.some((c) => !c)) throw new Error(`Game ${n}: the pack isn't whole`);
        if (state.scores.reduce((a, b) => a + b, 0) !== players * p.START_CHIPS) throw new Error(`Game ${n}: chips ${state.scores}`);
        // Only cards lying face up are public.
        const open = new Set<string>(state.hands.flat().flatMap((h) => h.cards.filter((_, i) => h.up[i])));
        for (let seat = -1; seat < players; seat++) {
          const mine = seat < 0 ? [] : state.hands[seat]!.flatMap((h) => h.cards);
          const leaked = cardsIn(game.view(state, seat < 0 ? null : seat)).filter((c) => !open.has(c) && !mine.includes(c as Card));
          if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
        }
        if (cardsIn(events).some((c) => !open.has(c))) throw new Error(`Game ${n}: the table was told about a hidden card`);
        if (steps % 25 === 0) expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      }
      expect(state.scores[state.winner!]).toBe(Math.max(...state.scores));
    }
    console.log(`Pontoon: ${COUNT} games, ${steps} steps, ${splits} splits, at most ${most} hands in a round`);
    expect(most).toBeLessThanOrEqual(10);
  }, Math.max(60_000, COUNT * 100));
});

// ---------------------------------------------------------------- computers

function match(seats: (BotLevel | 'random')[], seed: number): { state: State; slowest: number } {
  const rng = seededRng(seed);
  // The bank moves every round, so nobody wins just by having it.
  let { state } = game.start({ players: seats.length, options: { bank: 'left', rounds: '20' } }, rng);
  let slowest = 0;
  while (!game.isOver(state)) {
    if (game.dealerDue(state)) { ({ state } = game.dealerActs(state, rng)); continue; }
    const seat = game.toAct(state)[0]!;
    const kind = seats[seat]!;
    const view = game.view(state, seat);
    let move: Move;
    if (kind === 'random') {
      const o = view.you!.moves[rng.below(view.you!.moves.length)]!;
      move = 'min' in o ? { t: o.t, amount: o.min + rng.below(o.max - o.min + 1) } : { t: o.t };
    } else {
      const from = performance.now();
      move = game.think(view, kind, rng);
      slowest = Math.max(slowest, performance.now() - from);
    }
    ({ state } = game.play(state, seat, move));
  }
  return { state, slowest };
}

describe('computer players', () => {
  it('sharp ones beat three random ones far more often than chance', () => {
    let wins = 0;
    let slowest = 0;
    for (let i = 0; i < 80; i++) {
      const seats: (BotLevel | 'random')[] = ['random', 'random', 'random', 'random'];
      seats[i % 4] = 'sharp';
      const m = match(seats, 100 + i);
      slowest = Math.max(slowest, m.slowest);
      if (m.state.winner === i % 4) wins++;
    }
    console.log(`Pontoon: sharp won ${wins} of 80 against three random players; slowest move ${slowest.toFixed(1)} ms`);
    expect(wins / 80).toBeGreaterThan(0.45);
  });
  it('sharp ones do better than gentle ones over many games', () => {
    let sharp = 0;
    for (let i = 0; i < 60; i++) {
      const { state } = match(['sharp', 'gentle'], 700 + i);
      sharp += state.scores[0]! - 100;
    }
    console.log(`Pontoon: sharp is ${(sharp / 60).toFixed(1)} chips up on a gentle player after 20 rounds`);
    expect(sharp).toBeGreaterThan(0);
  });
  it('decide from their own view: other people’s cards make no difference', () => {
    const at = (others: string) => staked(table(['10S 9D', '10H 5C', others]), 5, 5).state;
    const a = at('KD 6S');
    const b = at('2D 7S');
    for (let seed = 0; seed < 20; seed++) expect(game.think(game.view(a, 1), 'sharp', seededRng(seed))).toEqual(game.think(game.view(b, 1), 'sharp', seededRng(seed)));
  });
});
