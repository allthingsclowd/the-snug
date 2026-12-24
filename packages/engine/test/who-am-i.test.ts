import { describe, expect, it } from 'vitest';
import { IllegalMove, seededRng, whoAmI } from '../src/index.ts';
import type { BotLevel, Rng, Seat } from '../src/index.ts';

const { PEOPLE, QUESTIONS, answerTyped, cleanText, peopleIn, personNamed, readGuess, whoAmI: game } = whoAmI;
type State = whoAmI.State;
type Move = whoAmI.Move;
type Event = whoAmI.Event;

const COUNT = Number(process.env.SNUG_GAMES ?? 200);

/** A game laid out by hand, seat 0 to ask. */
function laidOut(names: string[], over: Partial<State> = {}): State {
  const { state } = game.start({ players: names.length, options: {} }, seededRng(1));
  return { ...state, names, turn: 0, first: 0, ...over };
}
/** Plays a move, then lets the dealer finish with it. */
function run(state: State, seat: Seat, move: unknown): { state: State; events: Event[] } {
  let step = game.play(state, seat, move);
  const events = [...step.events];
  while (game.dealerDue(step.state)) {
    step = game.dealerActs(step.state, seededRng(1));
    events.push(...step.events);
  }
  return { state: step.state, events };
}
const who = (text: string, list: whoAmI.ListId = 'everyone') => {
  const read = readGuess(text, list);
  return typeof read === 'object' ? read.who.name : read;
};

function randomMove(s: State, seat: Seat, rng: Rng): Move {
  const offers = game.moves(s, seat);
  const pick = <T>(from: readonly T[]) => from[rng.below(from.length)]!;
  // Giving up is one offer among many, but in play it is a last resort.
  const offer = pick(offers.length > 1 && rng.below(10) ? offers.filter((o) => o.t !== 'give-up') : offers);
  switch (offer.t) {
    case 'name': return { t: 'name', text: rng.below(3) ? pick(PEOPLE).name : pick(['Uncle Dave', 'Our cat', 'The man in the shop']) };
    case 'ask-own': return { t: 'ask-own', text: pick(['Am I taller than you?', 'Am I a man?', 'Would you like me?']) };
    case 'guess': return { t: 'guess', text: pick(peopleIn(s.list)).name };
    default: return offer;
  }
}

describe('the names', () => {
  it('has plenty in every list, each once, using only words that mean something', () => {
    expect(PEOPLE.length).toBeGreaterThanOrEqual(120);
    expect(peopleIn('kids').length).toBeGreaterThanOrEqual(30);
    expect(peopleIn('irish').length).toBeGreaterThanOrEqual(30);
    expect(new Set(PEOPLE.map((p) => p.name)).size).toBe(PEOPLE.length);
    const known = new Set<string>([...QUESTIONS.map((q) => q.id), 'kids']);
    for (const p of PEOPLE) {
      for (const w of p.is) expect(known.has(w), `${p.name}: ${w}`).toBe(true);
      expect(p.name.length).toBeLessThanOrEqual(whoAmI.NAME_MAX);
      const has = (w: string) => p.is.has(w);
      if (has('fake')) expect(has('alive') || has('old') || has('nobel'), p.name).toBe(false);
      if (has('alive')) expect(has('old'), p.name).toBe(false);
      if (has('football')) expect(has('sport'), p.name).toBe(true);
      if (has('band')) expect(has('music'), p.name).toBe(true);
      if (has('book') || has('legend') || has('powers') || has('animal')) expect(has('fake'), p.name).toBe(true);
    }
  });
  it('every question splits the list, so none is a waste of a button', () => {
    for (const q of QUESTIONS) {
      const yes = PEOPLE.filter((p) => p.is.has(q.id)).length;
      expect(yes, q.text).toBeGreaterThan(2);
      expect(yes, q.text).toBeLessThan(PEOPLE.length - 2);
    }
  });
});

describe('reading a guess', () => {
  it('knows everyone by their full name and by every other name, in every list', () => {
    for (const list of ['everyone', 'kids', 'irish'] as const) {
      for (const p of PEOPLE) for (const n of [p.name, ...p.also]) expect(who(n, list), n).toBe(p.name);
    }
  });
  it.each([
    ['yeats', 'W. B. Yeats'], ['WB  YEATS', 'W. B. Yeats'], ["dolores o'riordan", 'Dolores O’Riordan'], ["O' Riordan", 'Dolores O’Riordan'],
    ['beyonce', 'Beyoncé'], ['pele', 'Pelé'], ['spiderman', 'Spider-Man'], ['spider man', 'Spider-Man'], ['Shakespear', 'William Shakespeare'],
    ['Shakspeare', 'William Shakespeare'], ['Einstien', 'Albert Einstein'], ['Cilian Murphy', 'Cillian Murphy'], ['Am I Bono?', 'Bono'], ['hermione', 'Hermione Granger'],
    ['Holmes', 'Sherlock Holmes'], ['cu chulainn', 'Cú Chulainn'], ['dara o briain', 'Dara Ó Briain'], ['Beatles', 'unknown'], ['Paddy next door', 'unknown'],
    ['Williams', 'unclear'], ['Potter', 'unclear'], ['Harry', 'unclear'], ['Paul', 'unclear'], ['Robbie Williams', 'Robbie Williams'], ['Robin Williams', 'Robin Williams'],
  ])('%s is %s', (typed, name) => { expect(who(typed)).toBe(name); });
  it('a surname is enough when only one person in the list has it', () => {
    expect(who('Beckham')).toBe('David Beckham');
    expect(who('Keane', 'irish')).toBe('Roy Keane');
  });
});

describe('typed words', () => {
  it('are made safe to show', () => {
    expect(cleanText('  Am I\n\t tall?\u0000\u202e\u200b ', 80)).toBe('Am I tall?');
    expect(cleanText('<b>hi</b>', 80)).toBe('<b>hi</b>');
    for (const bad of ['', '   ', '?!', '\u0007', 'x'.repeat(81), 7, null, undefined, {}, ['a']]) expect(cleanText(bad, 80)).toBeNull();
  });
  it('are answered from the list only when they plainly ask something it knows', () => {
    const bono = personNamed('Bono')!;
    expect(answerTyped('Am I a man?', bono)).toBe('yes');
    expect(answerTyped('am i a WOMAN', bono)).toBe('no');
    expect(answerTyped('Am I a musician?', bono)).toBe('yes');
    expect(answerTyped('Am I dead?', bono)).toBe('no');
    expect(answerTyped('Am I from the UK?', bono)).toBe('no');
    expect(answerTyped('Am I not Irish?', bono)).toBeNull();
    expect(answerTyped('Am I taller than you?', bono)).toBeNull();
    expect(answerTyped('Am I dead?', personNamed('Shrek')!)).toBe('not-sure');
  });
});

describe('the rules', () => {
  const table = () => laidOut(['Bono', 'Adele', 'Shrek']);

  it('a yes gives another go, a no passes it to the left', () => {
    const yes = run(table(), 0, { t: 'ask', q: 'ie' });
    expect(yes.events).toEqual([{ t: 'asked', seat: 0, text: 'Am I Irish?' }, { t: 'answered', seat: 0, by: 'dealer', kind: 'question', answer: 'yes' }]);
    expect(game.toAct(yes.state)).toEqual([0]);
    expect(game.moves(yes.state, 0)).not.toContainEqual({ t: 'ask', q: 'ie' });
    expect(() => game.play(yes.state, 0, { t: 'ask', q: 'ie' })).toThrow(IllegalMove);
    const no = run(yes.state, 0, { t: 'ask', q: 'sport' });
    expect(game.toAct(no.state)).toEqual([1]);
    expect(game.view(no.state, 0).you!.notes.map((n) => [n.q, n.answer])).toEqual([['ie', 'yes'], ['sport', 'no']]);
  });

  it('a typed question goes to the player on the left, and "not sure" keeps the go', () => {
    const s = game.play(table(), 0, { t: 'ask-own', text: 'Am I tall?' }).state;
    expect(game.dealerDue(s)).toBe(false);
    expect(game.toAct(s)).toEqual([1]);
    expect(game.moves(s, 0)).toEqual([]);
    expect(game.toAct(run(s, 1, { t: 'answer', answer: 'not-sure' }).state)).toEqual([0]);
    expect(game.toAct(run(s, 1, { t: 'answer', answer: 'yes' }).state)).toEqual([0]);
    expect(game.toAct(run(s, 1, { t: 'answer', answer: 'no' }).state)).toEqual([1]);
  });

  it('the first to guess wins, the rest play on for places, and it ends with one left', () => {
    let { state, events } = run(table(), 0, { t: 'guess', text: 'bono' });
    expect(events.at(-1)).toEqual({ t: 'got-it', seat: 0, name: 'Bono', place: 1, questions: 0 });
    expect(game.isOver(state)).toBe(false);
    expect(game.view(state, 0).seats[0]).toMatchObject({ name: 'Bono', place: 1 });
    ({ state } = run(state, 1, { t: 'guess', text: 'Hozier' }));
    expect(game.toAct(state)).toEqual([2]);
    ({ state } = run(state, 2, { t: 'ask', q: 'alive' }));
    // Seat 0 is finished, so the go skips it.
    expect(game.toAct(state)).toEqual([1]);
    ({ state, events } = run(state, 1, { t: 'guess', text: 'Adelle' }));
    expect(events.at(-1)).toEqual({ t: 'over', winner: 0, last: { seat: 2, name: 'Shrek' } });
    expect(game.isOver(state)).toBe(true);
    expect(game.view(state, null).winner).toBe(0);
  });

  it('someone finished can still answer for the player on their right', () => {
    const { state } = run(laidOut(['Bono', 'Adele', 'Shrek'], { turn: 1 }), 1, { t: 'guess', text: 'Adele' });
    const s = game.play({ ...state, turn: 0 }, 0, { t: 'ask-own', text: 'Am I tall?' }).state;
    expect(game.toAct(s)).toEqual([1]);
  });

  it('giving up tells you who you were; the last one still going wins if nobody guessed', () => {
    const a = run(table(), 0, { t: 'give-up' });
    expect(a.events).toEqual([{ t: 'gave-up', seat: 0, name: 'Bono' }]);
    const b = run(a.state, 1, { t: 'give-up' });
    expect(b.events.at(-1)).toEqual({ t: 'over', winner: 2, last: { seat: 2, name: 'Shrek' } });
  });

  it('a guess nobody could judge is refused before it costs a go', () => {
    expect(() => game.play(table(), 0, { t: 'guess', text: 'Williams' })).toThrow(IllegalMove);
    expect(() => game.play(table(), 0, { t: 'guess', text: 'the postman' })).toThrow(IllegalMove);
  });

  it('refuses garbled moves, and moves out of turn', () => {
    const bad = [null, 7, 'ask', [], {}, { t: 'ask' }, { t: 'ask', q: 'kids' }, { t: 'ask', q: ['ie'] }, { t: 'ask', q: '__proto__' }, { t: 'guess' }, { t: 'guess', text: 5 },
      { t: 'ask-own', text: 'x'.repeat(81) }, { t: 'ask-own', text: '\u0000' }, { t: 'name', text: 'Bono' }, { t: 'answer', answer: 'yes' }, { t: 'toString' }];
    for (const m of bad) expect(() => game.play(table(), 0, m), JSON.stringify(m)).toThrow(IllegalMove);
    expect(() => game.play(table(), 1, { t: 'ask', q: 'ie' })).toThrow(IllegalMove);
    const waiting = game.play(table(), 0, { t: 'ask-own', text: 'Am I tall?' }).state;
    for (const m of [{ t: 'answer' }, { t: 'answer', answer: 'maybe' }, { t: 'ask', q: 'ie' }]) expect(() => game.play(waiting, 1, m)).toThrow(IllegalMove);
  });

  describe('when each player names the person on their left', () => {
    const named = () => {
      let { state } = game.start({ players: 3, options: { picks: 'players' } }, seededRng(2));
      const { first } = state;
      for (let i = 0; i < 3; i++) {
        const seat = game.toAct(state)[0]!;
        expect(seat).toBe((first + i) % 3);
        state = game.play(state, seat, { t: 'name', text: ['Uncle Dave', 'Bono', 'Our Cat'][i] }).state;
        // They know what they typed; its owner doesn't.
        expect(game.view(state, seat).seats[(seat + 1) % 3]!.name).toBeTruthy();
        expect(game.view(state, (seat + 1) % 3).seats[(seat + 1) % 3]).toMatchObject({ name: null, named: true });
      }
      return { state, first };
    };

    it('they take turns to type, then the first of them asks', () => {
      const { state, first } = named();
      expect(state.phase).toBe('asking');
      expect(game.toAct(state)).toEqual([first]);
    });
    it('a player answers even the ready-made questions, whether or not the name is a famous one', () => {
      const { state, first } = named();
      for (let i = 0; i < 3; i++) {
        const seat = (first + i) % 3;
        expect(game.toAct(game.play({ ...state, turn: seat }, seat, { t: 'ask', q: 'ie' }).state)).toEqual([(seat + 1) % 3]);
      }
    });
    it('an exact guess is right at once; any other goes to a player, so being asked says nothing', () => {
      const { state, first } = named();
      const seat = first;
      const name = state.names[seat]!;
      expect(run(state, seat, { t: 'guess', text: ` ${name.toUpperCase()}! ` }).events.at(-1)).toMatchObject({ t: 'got-it' });
      for (const text of [`${name}y`, 'Someone else entirely']) {
        const s = game.play(state, seat, { t: 'guess', text }).state;
        expect(game.toAct(s)).toEqual([(seat + 1) % 3]);
        expect(game.moves(s, (seat + 1) % 3)).toEqual([{ t: 'answer', answer: 'yes' }, { t: 'answer', answer: 'no' }]);
      }
    });
    it('typing a name that is already on you is let through, or you would learn it', () => {
      let { state } = game.start({ players: 2, options: { picks: 'players' } }, seededRng(2));
      const a = game.toAct(state)[0]!;
      state = game.play(state, a, { t: 'name', text: 'Bono' }).state;
      expect(() => game.play(state, 1 - a, { t: 'name', text: 'Bono' })).not.toThrow();
    });
  });
});

/**
 * Nobody may learn their own name. So swap each hidden name for nonsense and look again: whatever that seat, or someone
 * watching, is shown must come out exactly the same.
 */
function checkSecret(s: State): void {
  if (s.phase === 'over') return;
  const hidden = (seat: Seat) => !s.order.includes(seat) && !s.gaveUp.includes(seat) && s.names[seat] !== null;
  for (let seat = 0; seat < s.players; seat++) {
    if (!hidden(seat)) continue;
    const other = { ...s, names: s.names.map((n, i) => (i === seat ? 'Zebedee Quux' : n)) };
    const seen = JSON.stringify(game.view(s, seat));
    if (seen !== JSON.stringify(game.view(other, seat))) throw new Error(`Seat ${seat} could work out their name`);
    if (JSON.stringify(game.moves(s, seat)) !== JSON.stringify(game.moves(other, seat))) throw new Error('The moves give it away');
    if (game.view(s, seat).seats[seat]!.name !== null) throw new Error('Shown their own name');
  }
  const blank = { ...s, names: s.names.map((n, i) => (hidden(i) ? 'Zebedee Quux' : n)) };
  if (JSON.stringify(game.view(s, null)) !== JSON.stringify(game.view(blank, null))) throw new Error('A watcher was shown a name');
}

describe('whole games', () => {
  it(`plays ${COUNT} random games: always someone to move, nothing given away, and an end`, () => {
    let steps = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n * 7919 + 13);
      const players = 2 + rng.below(7);
      const options = Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));
      let { state, events } = game.start({ players, options }, rng);
      for (let turns = 0; !game.isOver(state); turns++) {
        if (turns > 5000) throw new Error(`Game ${n} never ends`);
        // Every step of some games, and a sample of steps of the rest: looking from every seat is slow.
        if (n % 8 === 0 || turns % 12 === 0) checkSecret(state);
        const before = state;
        if (game.dealerDue(state)) {
          if (game.toAct(state).length) throw new Error(`Game ${n}: a player and the dealer both have the go`);
          ({ state, events } = game.dealerActs(state, rng));
        } else {
          const seats = game.toAct(state);
          if (seats.length !== 1) throw new Error(`Game ${n}: ${seats.length} players to act`);
          for (let s = 0; s < players; s++) if (game.moves(state, s).length > 0 !== (s === seats[0])) throw new Error(`Game ${n}: seat ${s} is stuck, or out of turn`);
          ({ state, events } = game.play(state, seats[0]!, randomMove(state, seats[0]!, rng)));
        }
        steps++;
        // An event may only name someone who has just guessed, given up, or been told at the end.
        for (const e of events) {
          if (e.t === 'got-it' || e.t === 'gave-up') expect(game.view(state, e.seat).seats[e.seat]!.name).toBe(e.name);
          else if (e.t === 'over') expect(game.isOver(state)).toBe(true);
          else if ('name' in e) throw new Error(`Game ${n}: ${e.t} gave a name away`);
        }
        if (!before.names.every((x, i) => x === null || x === state.names[i])) throw new Error(`Game ${n}: a name changed`);
        if (n % 10 === 0) expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      }
      expect(state.winner).not.toBeNull();
      expect(state.order.length + state.gaveUp.length).toBeGreaterThanOrEqual(players - 1);
      expect(new Set(state.names.filter(Boolean)).size).toBe(options.picks === 'dealer' ? players : new Set(state.names).size);
    }
    console.log(`Who Am I?: ${COUNT} games, ${steps} steps`);
  }, Math.max(60_000, COUNT * 300));

  it('never grows without limit', () => {
    let state = laidOut(['Bono', 'Adele']);
    for (let i = 0; i < 300; i++) {
      state = game.play(state, 0, { t: 'ask-own', text: `Am I number ${i}?` }).state;
      state = game.play(state, 1, { t: 'answer', answer: 'not-sure' }).state;
    }
    expect(state.notes[0]!.length).toBeLessThanOrEqual(80);
  });
});

describe('computer players', () => {
  function match(kinds: (BotLevel | 'random')[], seed: number, options = {}): { winner: Seat; asked: number[]; steps: number } {
    const rng = seededRng(seed);
    let { state } = game.start({ players: kinds.length, options }, rng);
    let steps = 0;
    while (!game.isOver(state)) {
      if (++steps > 5000) throw new Error('This game never ends');
      if (game.dealerDue(state)) { ({ state } = game.dealerActs(state, rng)); continue; }
      const seat = game.toAct(state)[0]!;
      const kind = kinds[seat]!;
      ({ state } = game.play(state, seat, kind === 'random' ? randomMove(state, seat, rng) : game.think(game.view(state, seat), kind, rng)));
    }
    return { winner: state.winner!, asked: state.asked, steps };
  }

  it('sharp beats random, and beats gentle', () => {
    let random = 0;
    let gentle = 0;
    for (let i = 0; i < 80; i++) {
      const seats = Array<BotLevel | 'random'>(4).fill('random');
      seats[i % 4] = 'sharp';
      if (match(seats, i).winner === i % 4) random++;
      const mild = Array<BotLevel | 'random'>(4).fill('gentle');
      mild[i % 4] = 'sharp';
      if (match(mild, i).winner === i % 4) gentle++;
    }
    console.log(`who-am-i: sharp won ${random} of 80 against three random players, ${gentle} of 80 against three gentle ones`);
    expect(random).toBeGreaterThan(40);
    expect(gentle).toBeGreaterThan(28);
  });

  it('finish every kind of game, even with names nobody has heard of', () => {
    for (const picks of ['dealer', 'players']) {
      for (const list of ['everyone', 'kids', 'irish']) {
        for (const n of [2, 5, 8]) for (const kind of ['gentle', 'sharp'] as const) match(Array(n).fill(kind), n, { picks, list });
      }
    }
    for (let i = 0; i < 20; i++) match(['random', 'sharp', 'random', 'gentle'], i, { picks: 'players' });
  });

  it('answer typed questions only when they can judge', () => {
    const ask = (text: string, names = ['Bono', 'Adele']) => {
      const s = game.play(laidOut(names), 0, { t: 'ask-own', text }).state;
      return game.think(game.view(s, 1), 'gentle', seededRng(1));
    };
    expect(ask('Am I a man?')).toEqual({ t: 'answer', answer: 'yes' });
    expect(ask('Am I a footballer?')).toEqual({ t: 'answer', answer: 'no' });
    expect(ask('Am I Bono?')).toEqual({ t: 'answer', answer: 'yes' });
    expect(ask('Am I Hozier?')).toEqual({ t: 'answer', answer: 'no' });
    expect(ask('Do I wear sunglasses?')).toEqual({ t: 'answer', answer: 'not-sure' });
    expect(ask('Am I a man?', ['Uncle Dave', 'Adele'])).toEqual({ t: 'answer', answer: 'not-sure' });
  });

  it('judge a near miss at a typed name', () => {
    const judge = (text: string, name: string) => {
      const s = game.play(laidOut([name, 'Adele'], { picks: 'players' }), 0, { t: 'guess', text }).state;
      return game.think(game.view(s, 1), 'sharp', seededRng(1));
    };
    expect(judge('JFK', 'John F Kennedy')).toEqual({ t: 'answer', answer: 'yes' });
    expect(judge('Uncle Dav', 'Uncle Dave')).toEqual({ t: 'answer', answer: 'yes' });
    expect(judge('Bono', 'Uncle Dave')).toEqual({ t: 'answer', answer: 'no' });
  });

  it('think quickly, and never play a move that is refused', () => {
    const t = performance.now();
    let steps = 0;
    for (let i = 0; i < 20; i++) steps += match(Array(8).fill('sharp'), i).steps;
    expect((performance.now() - t) / steps).toBeLessThan(50);
  });
});
