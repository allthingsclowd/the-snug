import { cardName, seededRng, spoilFive } from '@snug/engine';
import type { Rng } from '@snug/engine';
import { describe, expect, it } from 'vitest';
import { banter, fact, hearsBanter, LINES, MOMENTS, moments, tableTone } from '../src/index.ts';
import type { Moment, Tone } from '../src/index.ts';
import { names } from './helpers.ts';

type Event = spoilFive.Event;
type State = spoilFive.State;
type Game = typeof spoilFive.twentyFive;

describe('tableTone', () => {
  it('takes the mildest of the group and everyone seated', () => {
    expect(tableTone({ group: 'rude', people: ['rude', 'rude'], kids: false })).toBe('rude');
    expect(tableTone({ group: 'rude', people: ['rude', 'cheeky', 'rude'], kids: false })).toBe('cheeky');
    expect(tableTone({ group: 'cheeky', people: ['rude'], kids: false })).toBe('cheeky');
  });
  it('lets one cautious person clean up the whole table', () => {
    expect(tableTone({ group: 'rude', people: ['rude', 'clean', 'rude'], kids: false })).toBe('clean');
  });
  it('goes clean whenever children are in the room', () => {
    expect(tableTone({ group: 'rude', people: ['rude', 'rude'], kids: true })).toBe('clean');
  });
  it('uses the group tone when nobody is seated', () => {
    expect(tableTone({ group: 'cheeky', people: [], kids: false })).toBe('cheeky');
  });
});

describe('hearsBanter', () => {
  it('is only for friendly and chatty', () => {
    expect(['quiet', 'reminders', 'friendly', 'chatty'].map((d) => hearsBanter(d as never))).toEqual([false, false, true, true]);
  });
});

describe('fact', () => {
  const play: Event = { t: 'play', seat: 1, card: 'JH', lead: false };
  it('speaks to each viewer in the second person about themselves', () => {
    expect(fact(play, 1, names)).toBe('You played the jack of hearts.');
    expect(fact(play, 0, names)).toBe('Pat played the jack of hearts.');
    expect(fact(play, null, names)).toBe('Pat played the jack of hearts.');
    const trick: Event = { t: 'trick', seat: 2, card: '5S', no: 1 };
    expect(fact(trick, 2, names)).toBe('You won the trick with the five of spades.');
    expect(fact(trick, 3, names)).toBe('Dave won the trick with the five of spades.');
    const kept: Event = { t: 'kept', seat: 3, card: '9C' };
    expect(fact(kept, 3, names)).toBe('You have the ace of trumps, and left the nine of clubs turned up.');
    expect(fact(kept, 0, names)).toBe('Aoife has the ace of trumps, and left the nine of clubs turned up.');
  });
  it('doesn’t say the dealer has the ace when the ace is the card turned up', () => {
    const kept: Event = { t: 'kept', seat: 3, card: 'AC' };
    expect(fact(kept, 3, names)).toBe('You left the ace of clubs turned up.');
    expect(fact(kept, 0, names)).toBe('Aoife left the ace of clubs turned up.');
  });
  it('says who dealt and what trumps are', () => {
    expect(fact({ t: 'deal', dealNo: 2, dealer: 0, turnUp: '5H' }, 0, names)).toBe('Deal 2: you dealt. The five of hearts is turned up, so hearts are trumps.');
    expect(fact({ t: 'deal', dealNo: 1, dealer: 0, turnUp: null }, 1, names)).toBe('Deal 1: Mary dealt.');
  });
  it('gives only a count for thrown-away cards', () => {
    expect(fact({ t: 'threw', seat: 1, count: 3 }, 1, names)).toBe('You threw away three cards.');
    expect(fact({ t: 'threw', seat: 1, count: 1 }, 0, names)).toBe('Pat threw away one card.');
  });
  it('names partners together when a side wins', () => {
    const over: Event = { t: 'over', side: 0, seats: [0, 2], how: 'points' };
    expect(fact(over, 2, names)).toBe('You and Mary won the game!');
    expect(fact(over, 1, names)).toBe('Mary and Dave won the game.');
  });
  it('sums up a deal with the bid and the scores', () => {
    const summary: spoilFive.DealSummary = {
      dealNo: 3, tricks: [1, 0, 4, 0], points: [-20, 0], scores: [40, 95], best: null, bonus: 5,
      bid: { seat: 0, amount: 20, made: false }, jink: null,
    };
    expect(fact({ t: 'dealt-out', summary }, 1, names))
      .toBe("End of deal 3. Mary's bid of 20 failed, so 20 comes off. Scores: Mary and Dave 40, You and Aoife 95.");
    expect(fact({ t: 'dealt-out', summary }, 0, names)).toMatch(/^End of deal 3\. Your bid of 20 failed/);
  });

  /** Plays whole games with computer players, checking every line every viewer would read. */
  function playThrough(game: Game, players: number, options: Record<string, string>, rng: Rng, check: (events: Event[], state: State) => void) {
    let { state, events } = game.start({ players, options }, rng);
    check(events, state);
    for (let steps = 0; !game.isOver(state) && steps < 2000; steps++) {
      const step = game.dealerDue(state)
        ? game.dealerActs(state, rng)
        : game.play(state, game.toAct(state)[0]!, game.think(game.view(state, game.toAct(state)[0]!), 'gentle', rng));
      state = step.state;
      events = step.events;
      check(events, state);
    }
  }

  it.each([
    ['Twenty-Five', spoilFive.twentyFive, 4, {}],
    ['Twenty-Five, must say the ace', spoilFive.twentyFive, 3, { ace: 'say' }],
    ['One Hundred and Ten', spoilFive.oneHundredAndTen, 4, {}],
  ] as const)('never names a thrown-away card in %s', (_, game, players, options) => {
    const rng = seededRng(25);
    let thrownSeen = 0;
    for (let g = 0; g < 30; g++) {
      playThrough(game as Game, players, options, rng, (events, state) => {
        if (!state.thrown) return;
        thrownSeen++;
        const secret = state.thrown.cards.map(cardName);
        for (const e of events) {
          for (const viewer of [null, 0, 1, 2, 3].slice(0, players + 1)) {
            const line = fact(e, viewer, names) ?? '';
            for (const name of secret) expect(line, `${e.t} for ${viewer}`).not.toContain(name);
          }
        }
      });
    }
    expect(thrownSeen).toBeGreaterThan(0);
  });

  it('has a line for every kind of event', () => {
    const rng = seededRng(7);
    const kinds = new Set<string>();
    for (let g = 0; g < 20; g++) {
      playThrough(spoilFive.oneHundredAndTen as Game, 4, {}, rng, (events) => {
        for (const e of events) {
          const line = fact(e, 0, names);
          expect(line, e.t).toBeTruthy();
          kinds.add(e.t);
        }
      });
    }
    expect(kinds.has('bid') && kinds.has('threw') && kinds.has('dealt-out')).toBe(true);
  });
});

describe('moments', () => {
  const p = (seat: number, card: string, lead = false): Event => ({ t: 'play', seat, card: card as never, lead });
  it('spots the five beating the jack', () => {
    const events: Event[] = [p(0, 'JS', true), p(1, '5S'), p(2, '2D'), { t: 'trick', seat: 1, card: '5S', no: 1 }];
    expect(moments(events, 'S')).toEqual(['five-beats-jack']);
    expect(moments(events, 'H')).toEqual([]);
  });
  it('spots a tiny trump winning', () => {
    const events: Event[] = [p(0, 'KD', true), p(1, '2H'), { t: 'trick', seat: 1, card: '2H', no: 1 }];
    expect(moments(events, 'H')).toEqual(['tiny-trump-wins']);
    expect(moments([p(0, 'KD', true), p(1, '10C'), { t: 'trick', seat: 1, card: '10C', no: 1 }], 'C')).toEqual(['tiny-trump-wins']);
    expect(moments([p(0, 'KD', true), p(1, '9H'), { t: 'trick', seat: 1, card: '9H', no: 1 }], 'H')).toEqual([]);
  });
  it('follows trumps named in the same batch', () => {
    const events: Event[] = [{ t: 'trumps', seat: 0, suit: 'D' }, p(0, 'KC', true), p(1, '3D'), { t: 'trick', seat: 1, card: '3D', no: 1 }];
    expect(moments(events, null)).toEqual(['tiny-trump-wins']);
  });
  it('spots everyone passing, a failed bid, all five tricks and a close win', () => {
    expect(moments([{ t: 'pass', seat: 1 }, { t: 'all-passed' }], null)).toEqual(['everyone-passed']);
    const summary: spoilFive.DealSummary = {
      dealNo: 4, tricks: [5, 0, 0], points: [25, 0, -20], scores: [110, 105, 40], best: null, bonus: 5,
      bid: { seat: 2, amount: 20, made: false }, jink: 0,
    };
    const events: Event[] = [{ t: 'dealt-out', summary }, { t: 'over', side: 0, seats: [0], how: 'points' }];
    expect(moments(events, 'S')).toEqual(['all-five-tricks', 'bid-failed', 'close-finish', 'game-won']);
    const easy = { ...summary, scores: [120, 60, 40] };
    expect(moments([{ t: 'dealt-out', summary: easy }, { t: 'over', side: 0, seats: [0], how: 'points' }], 'S')).not.toContain('close-finish');
  });
});

const SWEARS = ['feck', 'feckin', 'fuck', 'shit', 'shite', 'arse', 'ass', 'bloody', 'bollocks', 'damn', 'hell', 'jaysus', 'christ', 'god',
  'git', 'eejit', 'crap', 'bugger', 'sod', 'piss'];
const swears = (line: string) => SWEARS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(line.replace(/[’']/g, "'")));
const RANK_WORDS = /\b(two|three|four|six|seven|eight|nine|ten|queen|king|ace) of\b/i;

describe('banter', () => {
  const tones: Tone[] = ['clean', 'cheeky', 'rude'];
  it('has at least four lines for every moment and tone', () => {
    for (const tone of tones) for (const m of MOMENTS) expect(LINES[tone][m].length, `${tone} ${m}`).toBeGreaterThanOrEqual(4);
  });
  it('returns a line of the tone asked for', () => {
    const rng = seededRng(1);
    for (const tone of tones) {
      for (const m of MOMENTS) {
        for (let i = 0; i < 20; i++) {
          const line = banter(m, tone, rng);
          if (line !== null) expect(LINES[tone][m]).toContain(line);
        }
      }
    }
  });
  it('always speaks up for a won game and all five tricks, and about half the time otherwise', () => {
    const rng = seededRng(2);
    for (let i = 0; i < 50; i++) {
      expect(banter('game-won', 'clean', rng)).not.toBeNull();
      expect(banter('all-five-tricks', 'cheeky', rng)).not.toBeNull();
    }
    const said = Array.from({ length: 400 }, () => banter('bid-failed', 'clean', rng)).filter((l) => l !== null).length;
    expect(said).toBeGreaterThan(140);
    expect(said).toBeLessThan(260);
  });
  it('keeps clean and cheeky lines free of swearing', () => {
    for (const tone of ['clean', 'cheeky'] as const) {
      for (const m of MOMENTS) for (const line of LINES[tone][m]) expect(swears(line), `${tone}: ${line}`).toEqual([]);
    }
  });
  it('makes rude lines actually a bit rude', () => {
    const all = MOMENTS.flatMap((m) => LINES.rude[m]);
    expect(all.filter((l) => swears(l).length > 0).length).toBeGreaterThan(all.length / 3);
  });
  it('never names a card nobody has seen', () => {
    // Only the five and the jack of trumps are mentioned, and only when both are face up on the table.
    for (const tone of tones) {
      for (const m of MOMENTS) for (const line of LINES[tone][m]) expect(line, line).not.toMatch(RANK_WORDS);
    }
    const mentionsJack = (m: Moment) => MOMENTS.includes(m) && tones.some((t) => LINES[t][m].some((l) => /\bjack\b/i.test(l)));
    expect(MOMENTS.filter(mentionsJack)).toEqual(['five-beats-jack']);
  });
});
