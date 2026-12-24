/**
 * No-limit Texas Hold'em, after https://www.pagat.com/poker/variants/texasholdem.html and pagat's pages on betting and
 * hand ranking (read December 2026). Chosen between versions: a short all-in reopens the betting only when the short
 * raises add up to a full one; everyone still in at the end shows; odd chips go to the first winner left of the dealer.
 * Ours: the dealer button simply moves to the next player still in, and the blinds rise by the number of deals.
 */
import { fullDeck } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { bestFive, handName, score } from './hands.ts';
import type { Config, Event, Move, MoveOffer, Pot, State, Street, View } from './types.ts';

type Result = Step<State, Event>;

const LADDER: readonly [number, number][] = [
  [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [250, 500], [500, 1000],
];

/** The blinds for a deal. Past the end of the list they double each time, so no game goes on for ever. */
export function blindsFor(config: Config, dealNo: number): [number, number] {
  const at = Math.floor((dealNo - 1) / config.every);
  const [small, big] = LADDER[Math.min(at, LADDER.length - 1)]!;
  const twice = 2 ** Math.min(20, Math.max(0, at - LADDER.length + 1));
  return [small * twice, big * twice];
}

const copy = (s: State): State => ({
  ...s,
  chips: [...s.chips], bets: [...s.bets], put: [...s.put], holes: s.holes.map((h) => [...h]), board: [...s.board],
  stock: [...s.stock], folded: [...s.folded], out: [...s.out], acted: [...s.acted], toShow: [...s.toShow],
  shown: [...s.shown], pots: s.pots && [...s.pots],
});

const seatsOf = (s: State): Seat[] => s.chips.map((_, i) => i);
/** Still in this deal. */
const isLive = (s: State, seat: Seat): boolean => !s.out[seat] && !s.folded[seat];
const live = (s: State): Seat[] => seatsOf(s).filter((i) => isLive(s, i));
/** Still in, with chips left to bet. */
const able = (s: State): Seat[] => live(s).filter((i) => s.chips[i]! > 0);
/** Everyone, starting on the left of `seat` and ending with `seat`. */
const around = (s: State, seat: Seat): Seat[] => seatsOf(s).map((i) => (seat + 1 + i) % s.config.players);

function pay(s: State, seat: Seat, amount: number): void {
  s.chips[seat]! -= amount;
  s.bets[seat]! += amount;
  s.put[seat]! += amount;
}

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const none = () => Array<number>(config.players).fill(0);
  const empty: State = {
    config, phase: 'dealt', street: 'preflop', due: 'deal', dealNo: 0, button: rng.below(config.players), smallSeat: -1, bigSeat: -1,
    blinds: blindsFor(config, 1), turn: 0, chips: none().map(() => config.chips), bets: none(), put: none(), holes: none().map(() => []),
    board: [], stock: [], folded: none().map(() => false), out: none().map(() => false), level: 0, step: 0,
    acted: none().map(() => null), aggressor: null, open: false, toShow: [], shown: [], pots: null, paid: null, winner: null,
  };
  return deal(empty, rng);
}

function deal(from: State, rng: Rng): Result {
  const s = copy(from);
  s.out = s.chips.map((n) => n === 0);
  s.folded = s.chips.map(() => false);
  s.dealNo++;
  const { players } = s.config;
  const inGame = around(s, s.button).filter((i) => !s.out[i]);
  // The button moves left to the next player still in. It is drawn at random for the first deal.
  s.button = from.dealNo === 0 ? s.button : inGame[0]!;
  let after = around(s, s.button).filter((i) => !s.out[i]);
  if (after.length === 2) {
    // With two left the dealer posts the small blind, and nobody posts the big one twice running.
    if (from.dealNo > 0 && after[0] === from.bigSeat) {
      s.button = from.bigSeat;
      after = around(s, s.button).filter((i) => !s.out[i]);
    }
    after = [after[1]!, after[0]!];
  }
  const [small, big] = after as [Seat, Seat];
  const pack = shuffle(fullDeck(), rng);
  s.holes = Array.from({ length: players }, () => []);
  for (let round = 0; round < 2; round++) for (const seat of around(s, s.button)) if (!s.out[seat]) s.holes[seat]!.push(pack.shift()!);
  s.stock = pack;
  s.blinds = blindsFor(s.config, s.dealNo);
  Object.assign(s, {
    phase: 'bet', street: 'preflop', due: null, smallSeat: small, bigSeat: big, board: [], level: s.blinds[1], step: s.blinds[1],
    aggressor: null, open: false, toShow: [], shown: [], pots: null, paid: null,
  } satisfies Partial<State>);
  s.bets = s.chips.map(() => 0);
  s.put = s.chips.map(() => 0);
  s.acted = s.chips.map(() => null);
  pay(s, small, Math.min(s.blinds[0], s.chips[small]!));
  pay(s, big, Math.min(s.blinds[1], s.chips[big]!));
  const events: Event[] = [{
    t: 'deal', dealNo: s.dealNo, button: s.button, small: { seat: small, amount: s.bets[small]! }, big: { seat: big, amount: s.bets[big]! },
    blinds: s.blinds, up: from.dealNo > 0 && s.blinds[1] > from.blinds[1],
  }];
  moveOn(s, big, events);
  return { state: s, events };
}

// ---------------------------------------------------------------- betting

/**
 * What a player must match. Against players who are all in for less, that is only as much as the best of them has in:
 * the rest would come straight back.
 */
function mustMatch(s: State, seat: Seat): number {
  if (able(s).some((i) => i !== seat)) return s.level;
  return Math.min(s.level, Math.max(...live(s).filter((i) => i !== seat).map((i) => s.bets[i]!)));
}
const owes = (s: State, seat: Seat): number => Math.min(s.chips[seat]!, Math.max(0, mustMatch(s, seat) - s.bets[seat]!));

const needsToAct = (s: State, seat: Seat): boolean => {
  if (!isLive(s, seat) || s.chips[seat] === 0) return false;
  if (owes(s, seat) > 0) return true;
  // Nothing to match: a player who hasn't spoken may still bet, if there is anybody left to bet against.
  return s.acted[seat] === null && able(s).length > 1;
};

export const toAct = (s: State): Seat[] => (s.due !== null || s.phase !== 'bet' ? [] : [s.turn]);

export function moves(s: State, seat: Seat): MoveOffer[] {
  if (!toAct(s).includes(seat)) return [];
  const owe = owes(s, seat);
  const out: MoveOffer[] = owe > 0 ? [{ t: 'fold' }, { t: 'call', amount: owe, allIn: owe === s.chips[seat] }] : [{ t: 'check' }];
  const all = s.bets[seat]! + s.chips[seat]!;
  // Having acted, you may raise again only if the raises since come to a full one.
  const since = s.acted[seat] ?? null;
  const reopened = since === null || s.level - since >= s.step;
  if (all > s.level && reopened && able(s).length > 1) {
    out.push({ t: 'raise', min: Math.min(all, s.level + s.step), max: all, bet: s.level === 0 });
  }
  return out;
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  const given = raw as Partial<Record<string, unknown>> | null;
  if (typeof given === 'object' && given !== null) {
    const offer = moves(s, seat).find((o) => o.t === given.t);
    if (offer?.t === 'raise') {
      const { to } = given;
      if (typeof to === 'number' && Number.isInteger(to) && to >= offer.min && to <= offer.max) return { t: 'raise', to };
    } else if (offer) return { t: offer.t };
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s = copy(before);
  const events: Event[] = [];
  switch (move.t) {
    case 'fold':
      s.folded[seat] = true;
      events.push({ t: 'fold', seat });
      break;
    case 'check':
      events.push({ t: 'check', seat });
      break;
    case 'call': {
      const amount = owes(s, seat);
      pay(s, seat, amount);
      events.push({ t: 'call', seat, amount, allIn: s.chips[seat] === 0 });
      break;
    }
    case 'raise': {
      const bet = s.level === 0;
      pay(s, seat, move.to - s.bets[seat]!);
      // An all-in for less than a full raise lifts what must be matched, but not the size of the next raise.
      s.step = Math.max(s.step, move.to - s.level);
      s.level = move.to;
      s.aggressor = seat;
      events.push({ t: 'raise', seat, to: move.to, bet, allIn: s.chips[seat] === 0 });
      break;
    }
  }
  s.acted[seat] = s.level;
  moveOn(s, seat, events);
  return { state: s, events };
}

/** Finds who acts next, or closes the betting round. */
function moveOn(s: State, from: Seat, events: Event[]): void {
  if (live(s).length > 1) {
    const next = around(s, from).find((i) => needsToAct(s, i));
    if (next !== undefined) {
      s.turn = next;
      return;
    }
  }
  // Nobody can win or lose chips that nobody matched.
  const [first, second] = [...seatsOf(s)].sort((a, b) => s.put[b]! - s.put[a]!) as [Seat, Seat];
  const extra = s.put[first]! - s.put[second]!;
  if (extra > 0) {
    s.chips[first]! += extra;
    s.bets[first]! -= extra;
    s.put[first]! -= extra;
    events.push({ t: 'back', seat: first, amount: extra });
  }
  if (live(s).length === 1) {
    s.pots = potsOf(s, s.put);
    s.due = 'pay';
  } else if (s.street === 'river') {
    s.due = 'show';
    const order = around(s, s.button).filter((i) => isLive(s, i));
    const lead = s.aggressor !== null ? order.indexOf(s.aggressor) : 0;
    s.toShow = [...order.slice(lead), ...order.slice(0, lead)];
  } else s.due = able(s).length <= 1 && !s.open ? 'open' : 'street';
}

/**
 * The main pot, then any side pots. Each reaches up to what the next player still in has put in, and only those who put
 * that much in can win it. Chips from players who folded stay where they fell.
 */
export function potsOf(s: Pick<State, 'folded' | 'out'>, put: readonly number[]): Pot[] {
  const alive = put.map((_, i) => i).filter((i) => !s.folded[i] && !s.out[i]);
  const levels = [...new Set(alive.map((i) => put[i]!))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let below = 0;
  for (const [n, level] of levels.entries()) {
    const upTo = n === levels.length - 1 ? Infinity : level;
    const amount = put.reduce((sum, p) => sum + Math.max(0, Math.min(p, upTo) - below), 0);
    if (amount > 0) pots.push({ amount, seats: alive.filter((i) => put[i]! >= level) });
    below = level;
  }
  return pots;
}

// ---------------------------------------------------------------- the dealer

export const dealerDue = (s: State): boolean => s.due !== null;

const NEXT: Record<Street, [Street, number]> = { preflop: ['flop', 3], flop: ['turn', 1], turn: ['river', 1], river: ['river', 0] };

export function dealerActs(before: State, rng: Rng): Result {
  const s = copy(before);
  switch (before.due) {
    case 'street': {
      const [street, count] = NEXT[s.street];
      const cards = s.stock.splice(0, count);
      s.street = street;
      s.board.push(...cards);
      s.bets = s.bets.map(() => 0);
      s.acted = s.acted.map(() => null);
      s.level = 0;
      s.step = s.blinds[1];
      s.aggressor = null;
      s.due = null;
      const events: Event[] = [{ t: 'street', street, cards }];
      moveOn(s, s.button, events);
      return { state: s, events };
    }
    case 'open': {
      s.open = true;
      s.due = 'street';
      return { state: s, events: [{ t: 'open', hands: around(s, s.button).filter((i) => isLive(s, i)).map((seat) => ({ seat, cards: [...s.holes[seat]!] })) }] };
    }
    case 'show': {
      const seat = s.toShow.shift()!;
      const cards = [...s.holes[seat]!, ...s.board];
      const points = score(cards);
      const name = handName(points);
      s.shown.push({ seat, score: points, name, best: bestFive(cards) });
      if (!s.toShow.length) {
        s.pots = potsOf(s, s.put);
        s.due = 'pay';
      }
      return { state: s, events: [{ t: 'show', seat, cards: [...s.holes[seat]!], name }] };
    }
    case 'pay': return payPot(s);
    case 'deal': return deal(s, rng);
    case 'over': {
      const side = s.chips.findIndex((n) => n > 0);
      s.phase = 'over';
      s.due = null;
      s.winner = side;
      return { state: s, events: [{ t: 'over', side, seats: [side] }] };
    }
    default: throw new Error('The dealer has nothing to do');
  }
}

/** Side pots are settled first, and the main pot last. */
function payPot(s: State): Result {
  const pot = s.pots!.pop()!;
  const hands = s.shown.filter((h) => pot.seats.includes(h.seat));
  const top = Math.max(...hands.map((h) => h.score));
  const won = hands.length ? hands.filter((h) => h.score === top).map((h) => h.seat) : pot.seats;
  const each = Math.floor(pot.amount / won.length);
  let odd = pot.amount - each * won.length;
  const winners = around(s, s.button).filter((i) => won.includes(i)).map((seat) => ({ seat, amount: each + (odd-- > 0 ? 1 : 0) }));
  for (const w of winners) s.chips[w.seat]! += w.amount;
  const name = hands.length ? handName(top) : null;
  s.paid = { amount: pot.amount, side: s.pots!.length > 0, winners, name };
  const events: Event[] = [{ t: 'pot', ...s.paid }];
  if (!s.pots!.length) {
    s.phase = 'dealt';
    for (const seat of seatsOf(s)) if (!s.out[seat] && s.chips[seat] === 0) events.push({ t: 'out', seat });
    s.due = s.chips.filter((n) => n > 0).length === 1 ? 'over' : 'deal';
  }
  return { state: s, events };
}

// ---------------------------------------------------------------- what each player may see

export function view(s: State, seat: Seat | null): View {
  const { config } = s;
  const inPot = s.put.reduce((a, b) => a + b, 0);
  const left = s.pots ? s.pots.reduce((a, p) => a + p.amount, 0) : inPot;
  const settled = s.put.map((p, i) => p - s.bets[i]!);
  const someAllIn = live(s).some((i) => s.chips[i] === 0);
  return {
    phase: s.phase, street: s.street, dealNo: s.dealNo, button: s.button, smallSeat: s.smallSeat, bigSeat: s.bigSeat,
    blinds: s.blinds, blindsIn: config.every - ((s.dealNo - 1) % config.every),
    turn: toAct(s)[0] ?? null,
    sides: s.chips.map((_, i) => [i]),
    scores: [...s.chips],
    seats: s.chips.map((n, i) => ({
      seat: i, side: i, cards: isLive(s, i) ? 2 : 0, folded: s.folded[i]!,
      out: s.out[i]! || (n === 0 && s.phase !== 'bet'), allIn: isLive(s, i) && n === 0 && s.phase === 'bet', bet: s.bets[i]!,
    })),
    pot: left,
    pots: s.pots ? [...s.pots] : someAllIn && s.phase === 'bet' ? potsOf(s, settled) : [],
    level: s.level, board: [...s.board],
    faceUp: s.holes.map((h, i) => (isLive(s, i) && (s.open || s.shown.some((x) => x.seat === i)) ? [...h] : null)),
    shown: [...s.shown], paid: s.paid, winner: s.winner,
    you: seat === null ? null : { seat, hand: [...s.holes[seat]!], moves: moves(s, seat), owe: toAct(s).includes(seat) ? owes(s, seat) : 0 },
    config,
  };
}
