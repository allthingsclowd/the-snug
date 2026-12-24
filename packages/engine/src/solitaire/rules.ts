/**
 * Solitaire, also called Klondike or Patience: seven columns, a stock, a waste pile and four suits to build up from
 * the ace. This is the usual home version: turn one card or three, go through the stock as often as you like, lift any
 * part of a face-up run, only a king (with whatever lies on it) goes in an empty column, and a card that has gone home
 * may come back down. The one legal-but-pointless move, a king swapping one empty column for another, isn't offered.
 */
import { fullDeck, isRed, RANKS, rankOf, suitOf, SUITS } from '../cards.ts';
import type { Card, Suit } from '../cards.ts';
import { IllegalMove, readOptions } from '../game.ts';
import type { BotLevel, Game, OptionDef, Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { hint, solvable } from './advice.ts';
import type { CardMove, Event, Move, State, View } from './types.ts';

const COLUMNS = 7;
const ONLY: Seat = 0;
/** Shuffles tried before settling for whatever comes. Each has about an even chance of passing. */
const TRIES = 25;
/** The most steps "finish it for me" may take. */
const FINISH_STEPS = 400;

const rank = (card: Card) => RANKS.indexOf(rankOf(card));
const suit = (card: Card) => SUITS.indexOf(suitOf(card));
const fits = (card: Card, on: Card) => rank(on) === rank(card) + 1 && isRed(suitOf(card)) !== isRed(suitOf(on));

const options: OptionDef[] = [
  {
    id: 'draw', label: 'Cards turned at a time', default: '1',
    choices: [{ value: '1', label: 'One card, the easier game' }, { value: '3', label: 'Three cards, the harder game' }],
  },
  {
    id: 'winnable', label: 'A deal that can be won', default: 'yes',
    help: 'Every deal is still shuffled. This looks for one that can be won, though you may have to find the way.',
    choices: [{ value: 'yes', label: 'Yes, please' }, { value: 'no', label: 'No, whatever comes' }],
  },
];

/** Lays out a pack: one card in the first column, two in the second and so on, only the last of each face up. */
export function layOut(pack: Card[], draw: 1 | 3, dealId: number): State {
  const columns: State['columns'] = [];
  let at = 0;
  for (let c = 0; c < COLUMNS; c++) {
    columns.push({ down: pack.slice(at, at + c), up: [pack[at + c]!] });
    at += c + 1;
  }
  return {
    draw, dealId, pack, log: [], columns, home: [0, 0, 0, 0], stock: pack.slice(at).reverse(), waste: [],
    known: false, phase: 'play', won: false,
  };
}

/** A copy that may be changed freely. The pack never changes, so it is shared. */
const copy = (s: State): State => ({
  ...s, log: [...s.log], columns: s.columns.map((c) => ({ down: [...c.down], up: [...c.up] })),
  home: [...s.home], stock: [...s.stock], waste: [...s.waste],
});

// ---------- What may be done ----------

/** The card showing on a suit's pile at the top once `n` of them are home. */
export const homeCard = (name: Suit, n: number): Card => `${RANKS[n - 1]!}${name}` as Card;

function cardMoves(s: State): CardMove[] {
  const out: CardMove[] = [];
  const toHome = (card: Card) => { if (s.home[suit(card)] === rank(card)) out.push({ t: 'move', card, to: 'home' }); };
  const toColumns = (card: Card, from: number | null, wholeColumn: boolean) => {
    s.columns.forEach((col, to) => {
      if (to === from) return;
      const on = col.up.at(-1);
      if (on === undefined ? rankOf(card) === 'K' && !wholeColumn : fits(card, on)) out.push({ t: 'move', card, to });
    });
  };
  const waste = s.waste.at(-1);
  if (waste) { toHome(waste); toColumns(waste, null, false); }
  s.columns.forEach((col, from) => {
    const last = col.up.at(-1);
    if (last) toHome(last);
    col.up.forEach((card, i) => toColumns(card, from, i === 0 && col.down.length === 0));
  });
  for (let i = 0; i < 4; i++) {
    if (s.home[i]!) toColumns(homeCard(SUITS[i]!, s.home[i]!), null, false);
  }
  return out;
}

/** The next step of finishing by itself: the lowest card that can go home, or a turn of the stock. */
function finishStep(s: State): CardMove | { t: 'turn' } | null {
  const ready = cardMoves(s).filter((m) => m.to === 'home').sort((a, b) => rank(a.card) - rank(b.card));
  if (ready[0]) return ready[0];
  return s.stock.length + s.waste.length ? { t: 'turn' } : null;
}

/** With every card in the columns face up, the rest goes home by itself. Turning three at a time it may not quite. */
function canFinish(s: State): boolean {
  if (s.columns.some((c) => c.down.length)) return false;
  // Saying so with three at a time tells something about cards still to be turned, so wait until all have been seen.
  if (s.draw === 3 && !s.known) return false;
  const trial = copy(s);
  let idle = 0;
  for (let i = 0; i < FINISH_STEPS; i++) {
    const step = finishStep(trial);
    if (!step) break;
    idle = step.t === 'turn' ? idle + 1 : 0;
    // Twice round with nothing going home: it never will.
    if (idle > 2 * (trial.stock.length + trial.waste.length) + 2) return false;
    apply(trial, step);
  }
  return isWon(trial);
}

const isWon = (s: State) => s.home.every((n) => n === 13);

export function moves(s: State, seat: Seat): Move[] {
  if (s.phase !== 'play' || seat !== ONLY) return [];
  const out: Move[] = cardMoves(s);
  if (s.stock.length + s.waste.length) out.push({ t: 'turn' });
  if (canFinish(s)) out.push({ t: 'finish' });
  if (s.log.length) out.push({ t: 'undo' });
  out.push({ t: 'give-up' });
  return out;
}

// ---------- Doing it ----------

/** Changes `s` in place. The move must be legal. */
function apply(s: State, move: CardMove | { t: 'turn' }): Event {
  if (move.t === 'turn') {
    s.log.push('.');
    let event: Event;
    if (s.stock.length === 0) {
      s.stock = s.waste.reverse();
      s.waste = [];
      event = { t: 'again', seat: ONLY };
    } else {
      const cards: Card[] = [];
      for (let i = 0; i < s.draw && s.stock.length; i++) cards.push(s.stock.pop()!);
      s.waste.push(...cards);
      event = { t: 'turn', seat: ONLY, cards };
    }
    if (!s.stock.length) s.known = true;
    return event;
  }

  const { card, to } = move;
  s.log.push(`${card}>${to}`);
  let moving = [card];
  let shown: Card | null = null;
  const from = s.columns.find((c) => c.up.includes(card));
  if (from) {
    moving = from.up.splice(from.up.indexOf(card));
    if (!from.up.length && from.down.length) {
      shown = from.down.pop()!;
      from.up.push(shown);
    }
  } else if (s.waste.at(-1) === card) s.waste.pop();
  else s.home[suit(card)]!--;
  let onto: Card | null = null;
  if (to === 'home') s.home[suit(card)]!++;
  else {
    onto = s.columns[to]!.up.at(-1) ?? null;
    s.columns[to]!.up.push(...moving);
  }
  return { t: 'move', seat: ONLY, card, more: moving.length - 1, to, onto, shown };
}

const readEntry = (entry: string): CardMove | { t: 'turn' } => {
  if (entry === '.') return { t: 'turn' };
  const [card, to] = entry.split('>') as [Card, string];
  return { t: 'move', card, to: to === 'home' ? 'home' : Number(to) };
};

/** The game as it stood one move ago: laid out afresh, with every move but the last made again. */
function undo(s: State): State {
  const back = layOut(s.pack, s.draw, s.dealId);
  for (const entry of s.log.slice(0, -1)) apply(back, readEntry(entry));
  return back;
}

function finishIfWon(s: State, events: Event[]): Step<State, Event> {
  if (isWon(s)) {
    s.phase = 'over';
    s.won = true;
    events.push({ t: 'won', seat: ONLY, moves: s.log.length });
  }
  return { state: s, events };
}

function play(state: State, seat: Seat, raw: unknown): Step<State, Event> {
  const given = (raw && typeof raw === 'object' ? raw : {}) as { t?: unknown; card?: unknown; to?: unknown };
  const move = moves(state, seat).find((m) => m.t === given.t && (m.t !== 'move' || (m.card === given.card && m.to === given.to)));
  if (!move) throw new IllegalMove('That can’t be done just now');
  switch (move.t) {
    case 'undo': return { state: undo(state), events: [{ t: 'undo', seat }] };
    case 'give-up': return { state: { ...copy(state), phase: 'over' }, events: [{ t: 'gave-up', seat }] };
    case 'finish': return { state: { ...copy(state), phase: 'finishing' }, events: [{ t: 'finish', seat }] };
    default: {
      const next = copy(state);
      return finishIfWon(next, [apply(next, move)]);
    }
  }
}

// ---------- Seeing it ----------

export function view(s: State, seat: Seat | null): View {
  const out = s.home.reduce((a, b) => a + b, 0);
  const advice = seat === ONLY && s.phase === 'play' ? hint(s) : { hint: null, stuck: null };
  return {
    turn: s.phase === 'play' ? ONLY : null,
    phase: s.phase,
    sides: [[ONLY]], scores: [out], seats: [{ seat: ONLY, side: 0, cards: 52 - out }],
    winner: s.won ? 0 : null,
    draw: s.draw, dealId: s.dealId,
    columns: s.columns.map((c) => ({ down: c.down.length, up: [...c.up] })),
    home: Object.fromEntries(SUITS.map((name, i) => [name, s.home[i]!])) as Record<Suit, number>,
    stock: s.stock.length, waste: s.waste.slice(-3), wasteCount: s.waste.length,
    moveCount: s.log.length,
    you: seat === ONLY ? { seat, moves: moves(s, seat), ...advice } : null,
  };
}

// ---------- The game ----------

/** The computer minding the game: the hint, or for a gentle player now and then something else. */
function think(v: View, level: BotLevel, rng: Rng): Move {
  const you = v.you!;
  if (you.moves.some((m) => m.t === 'finish')) return { t: 'finish' };
  if (!you.hint) return { t: 'give-up' };
  if (level === 'gentle' && rng.below(5) === 0) {
    const any = you.moves.filter((m) => m.t === 'move' || m.t === 'turn');
    if (any.length) return any[rng.below(any.length)]!;
  }
  return you.hint;
}

export const solitaire: Game<State, Move, Move, View, Event> = {
  id: 'solitaire',
  name: 'Solitaire',
  blurb: 'Sort the whole pack, ace to king. Just you and the cards.',
  players: { min: 1, max: 1, best: 1 },
  options,
  rulesVersion: 1,
  start({ players, options: given }, rng) {
    const chosen = readOptions(solitaire, given, players);
    const draw = chosen.draw === '3' ? 3 : 1;
    let pack = shuffle(fullDeck(), rng);
    if (chosen.winnable === 'yes') {
      for (let i = 0; i < TRIES && !solvable(layOut(pack, draw, 0)); i++) pack = shuffle(fullDeck(), rng);
    }
    return { state: layOut(pack, draw, rng.below(2 ** 31)), events: [{ t: 'deal', draw }] };
  },
  toAct: (s) => (s.phase === 'play' ? [ONLY] : []),
  moves,
  play,
  dealerDue: (s) => s.phase === 'finishing',
  dealerActs(s) {
    const next = copy(s);
    const step = finishStep(next);
    if (s.phase !== 'finishing' || !step) throw new Error('Nothing to finish');
    return finishIfWon(next, [apply(next, step)]);
  },
  view,
  isOver: (s) => s.phase === 'over',
  think,
};
