/**
 * Who Am I?, the parlour game with a name stuck to every forehead. There is no one set of rules; this is the common
 * family version: ask yes-or-no questions about yourself, a yes gives you another go, a no passes the go to the left,
 * and a guess takes the place of a question. It plays on for places until one player is left. Anyone may give up, be
 * told who they were, and drop out, so a game can always be finished.
 *
 * Who answers: the dealer answers ready-made questions about names from its own list, and judges guesses at them. All
 * else goes to the player on the asker's left. When players choose the names, every question goes to that player, and
 * so does every guess that isn't exactly the name: were only near misses sent, being sent would give the name away.
 */
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { NAME_MAX, QUESTION_MAX, cleanText, readGuess, sameName } from './names.ts';
import { QUESTIONS, peopleIn, personNamed, questionById } from './questions.ts';
import type { Answer, Event, ListId, Move, Note, Offer, Pending, State, View } from './types.ts';

/** Old answers are dropped past this many, so an endless game can't grow without limit. */
const NOTES_KEPT = 80;

export function start(setup: { players: number; picks: 'dealer' | 'players'; list: ListId }, rng: Rng): Step<State, Event> {
  const { players, picks, list } = setup;
  const first = rng.below(players);
  const names = picks === 'dealer' ? shuffle(peopleIn(list), rng).slice(0, players).map((x) => x.name) : Array<null>(players).fill(null);
  return {
    state: {
      phase: picks === 'dealer' ? 'asking' : 'naming', players, picks, list, names, turn: first, first, pending: null, just: null,
      notes: Array.from({ length: players }, () => []), asked: Array(players).fill(0), order: [], gaveUp: [], winner: null,
    },
    events: [{ t: 'start', picks, first }],
  };
}

const left = (s: State, seat: Seat): Seat => (seat + 1) % s.players;
const isDone = (s: State, seat: Seat): boolean => s.order.includes(seat) || s.gaveUp.includes(seat);

export function toAct(s: State): Seat[] {
  if (s.phase === 'naming' || s.phase === 'asking') return [s.turn];
  if (s.phase === 'answering' && s.pending!.by !== 'dealer') return [s.pending!.by];
  return [];
}

export function moves(s: State, seat: Seat): Offer[] {
  if (!toAct(s).includes(seat)) return [];
  if (s.phase === 'naming') return [{ t: 'name', on: left(s, seat) }];
  if (s.phase === 'answering') {
    const answers: Answer[] = s.pending!.kind === 'guess' ? ['yes', 'no'] : ['yes', 'no', 'not-sure'];
    return answers.map((answer) => ({ t: 'answer', answer }));
  }
  const had = new Set(s.notes[seat]!.map((n) => n.q));
  return [
    ...QUESTIONS.filter((x) => !had.has(x.id)).map((x): Offer => ({ t: 'ask', q: x.id })),
    { t: 'ask-own' }, { t: 'guess' }, { t: 'give-up' },
  ];
}

export function play(s: State, seat: Seat, raw: unknown): Step<State, Event> {
  const m = (raw && typeof raw === 'object' ? raw : {}) as { [K in keyof Move | 'q' | 'text' | 'answer']?: unknown };
  const offers = moves(s, seat);
  const offered = offers.some((o) => o.t === m.t && (o.t !== 'ask' || o.q === m.q) && (o.t !== 'answer' || o.answer === m.answer));
  if (!offered) throw new IllegalMove('That can’t be done just now');
  const typed = (max: number): string => {
    const text = cleanText(m.text, max);
    if (!text) throw new IllegalMove(`That needs some words, ${max} letters at most`);
    return text;
  };
  const wait = (pending: Omit<Pending, 'seat'>, event: Event): Step<State, Event> => ({
    state: {
      ...s, phase: 'answering', just: null, pending: { seat, ...pending },
      asked: s.asked.map((n, i) => (i === seat && pending.kind === 'question' ? n + 1 : n)),
    },
    events: [event],
  });

  switch (m.t as Move['t']) {
    case 'name': {
      // A name already in use is let through without a word: the player typing it may be wearing it.
      const on = left(s, seat);
      const name = typed(NAME_MAX);
      const names = s.names.map((n, i) => (i === on ? name : n));
      return { state: { ...s, names, turn: on, phase: on === s.first ? 'asking' : 'naming' }, events: [{ t: 'named', seat, on }] };
    }
    case 'ask': {
      const { id, text } = questionById(m.q)!;
      return wait({ kind: 'question', text, q: id, by: s.picks === 'dealer' ? 'dealer' : left(s, seat) }, { t: 'asked', seat, text });
    }
    case 'ask-own': {
      const text = typed(QUESTION_MAX);
      return wait({ kind: 'question', text, q: null, by: left(s, seat) }, { t: 'asked', seat, text });
    }
    case 'guess': {
      const text = typed(NAME_MAX);
      if (s.picks === 'dealer' && typeof readGuess(text, s.list) !== 'object') throw new IllegalMove('The dealer can’t tell who that is');
      const by = s.picks === 'dealer' || sameName(text, s.names[seat]!) ? 'dealer' : left(s, seat);
      return wait({ kind: 'guess', text, q: null, by }, { t: 'guessed', seat, text });
    }
    case 'give-up':
      return {
        state: goOn({ ...s, just: null, gaveUp: [...s.gaveUp, seat] }, seat, false),
        events: [{ t: 'gave-up', seat, name: s.names[seat]! }],
      };
    case 'answer':
      return settle(s, m.answer as Answer);
  }
}

/** Records an answer and moves the go on. */
function settle(s: State, answer: Answer): Step<State, Event> {
  const { seat, by, ...asked } = s.pending!;
  const note: Note = { kind: asked.kind, text: asked.text, q: asked.q, answer };
  const next: State = {
    ...s, pending: null, just: { seat, ...note },
    notes: s.notes.map((n, i) => (i === seat ? [...n, note].slice(-NOTES_KEPT) : n)),
  };
  if (note.kind === 'guess' && answer === 'yes') {
    const order = [...s.order, seat];
    return {
      state: goOn({ ...next, order }, seat, false),
      events: [{ t: 'got-it', seat, name: s.names[seat]!, place: order.length, questions: s.asked[seat]! }],
    };
  }
  return { state: goOn(next, seat, answer !== 'no'), events: [{ t: 'answered', seat, by, kind: note.kind, answer }] };
}

function goOn(s: State, seat: Seat, again: boolean): State {
  const playing = s.names.map((_, i) => i).filter((i) => !isDone(s, i));
  if (playing.length <= 1) return { ...s, phase: 'ending' };
  let turn = seat;
  if (!again) do turn = left(s, turn); while (isDone(s, turn));
  return { ...s, phase: 'asking', turn };
}

export const dealerDue = (s: State): boolean => s.phase === 'ending' || (s.phase === 'answering' && s.pending!.by === 'dealer');

export function dealerActs(s: State): Step<State, Event> {
  if (s.phase === 'ending') {
    const last = s.names.findIndex((_, i) => !isDone(s, i));
    const winner = s.order[0] ?? last;
    return {
      state: { ...s, phase: 'over', just: null, winner },
      events: [{ t: 'over', winner, last: last < 0 ? null : { seat: last, name: s.names[last]! } }],
    };
  }
  if (!dealerDue(s)) throw new IllegalMove('The dealer has nothing to do');
  const { seat, kind, q, text } = s.pending!;
  const name = s.names[seat]!;
  if (kind === 'question') return settle(s, personNamed(name) ? (personNamed(name)!.is.has(q!) ? 'yes' : 'no') : 'not-sure');
  if (s.picks === 'players') return settle(s, 'yes');
  const read = readGuess(text, s.list);
  return settle(s, typeof read === 'object' && read.who.name === name ? 'yes' : 'no');
}

/**
 * Everyone sees every name but their own. Nothing else here depends on a seat's own name until it has been guessed or
 * given up; the tests check that by changing the name and looking for any difference.
 */
export function view(s: State, seat: Seat | null): View {
  const over = s.phase === 'over';
  const me = seat !== null && Number.isInteger(seat) && seat >= 0 && seat < s.players ? seat : null;
  return {
    turn: toAct(s)[0] ?? (s.phase === 'answering' ? s.pending!.seat : null),
    phase: s.phase === 'ending' ? 'answering' : s.phase,
    picks: s.picks,
    list: s.list,
    sides: s.names.map((_, i) => [i]),
    scores: [...s.asked],
    seats: s.names.map((name, i) => ({
      seat: i, side: i, cards: 0, named: name !== null,
      name: over || isDone(s, i) || (me !== null && me !== i) ? name : null,
      place: s.order.includes(i) ? s.order.indexOf(i) + 1 : null,
      gaveUp: s.gaveUp.includes(i),
      questions: s.asked[i]!,
    })),
    pending: s.pending,
    just: s.just,
    winner: s.winner,
    you: me === null ? null : { seat: me, moves: moves(s, me), notes: s.notes[me]! },
  };
}
