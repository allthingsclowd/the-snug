/**
 * Twenty-Five, Forty-Five and One Hundred and Ten: one set of rules with a few switches.
 * docs/games/twenty-five.md, forty-five.md and one-hundred-and-ten.md say the same thing in plain words.
 */
import { fullDeck, isCard, rankOf, suitOf, SUITS } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { beats, inOrder, isTrump, playable, trumpStrength } from './ranking.ts';
import type { Bid, Config, DealSummary, Event, Move, MoveOffer, Play, State, Trick, View } from './types.ts';

export const HAND = 5;
const TRICK_POINTS = 5;
const ALL_FIVE: Bid = 60;

type Result = Step<State, Event>;

const leftOf = (config: Config, seat: Seat): Seat => (seat + 1) % config.players;
export const sideOf = (config: Config, seat: Seat): number => seat % config.sides;
export const seatsOf = (config: Config, side: number): Seat[] =>
  Array.from({ length: config.players }, (_, s) => s).filter((s) => sideOf(config, s) === side);

const copy = (s: State): State => ({
  ...s,
  hands: s.hands.map((h) => [...h]),
  bids: [...s.bids],
  trick: [...s.trick],
  tricks: [...s.tricks],
  scores: [...s.scores],
});

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const empty: State = {
    config, phase: 'dealt', dealNo: 0, dealer: rng.below(config.players), turn: 0,
    hands: [], stock: [], kitty: [], thrown: null, turnUp: null, robber: null, aceAnswered: false, trumps: null,
    bids: [], high: null, rival: null, trick: [], trickWinner: null, tricks: [],
    scores: Array(config.sides).fill(0), lastDeal: null, winner: null,
  };
  return deal(empty, empty.dealer, rng);
}

export function dealNext(state: State, rng: Rng): Result {
  if (state.phase !== 'dealt') throw new Error('The dealer has nothing to do');
  return deal(state, leftOf(state.config, state.dealer), rng);
}

function deal(from: State, dealer: Seat, rng: Rng): Result {
  const { config } = from;
  const pack = shuffle(fullDeck(), rng);
  const hands: Card[][] = Array.from({ length: config.players }, () => []);
  const kitty: Card[] = [];
  // A two and a three, or a three and a two. The kitty is dealt as if it were one more player.
  const first = rng.below(2) === 0 ? 2 : 3;
  for (const packet of [first, HAND - first]) {
    for (let i = 1; i <= config.players; i++) hands[(dealer + i) % config.players]!.push(...pack.splice(0, packet));
    if (config.auction) kitty.push(...pack.splice(0, packet));
  }
  const turnUp = config.auction ? null : pack.shift()!;
  const state: State = {
    ...from,
    phase: config.auction ? 'bid' : 'play',
    dealNo: from.dealNo + 1, dealer, turn: leftOf(config, dealer),
    hands, stock: pack, kitty, thrown: null, turnUp, robber: null, aceAnswered: false,
    trumps: turnUp ? suitOf(turnUp) : null,
    bids: Array(config.players).fill(null), high: null, rival: null, trick: [], trickWinner: null, tricks: [],
  };
  return { state, events: [{ t: 'deal', dealNo: state.dealNo, dealer, turnUp }] };
}

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (s.phase === 'dealt' || s.phase === 'over' ? [] : [s.turn]);

/** Whoever holds the ace of trumps may take the turned-up card, or the dealer if the ace itself was turned up. */
function mayRob(s: State, seat: Seat): boolean {
  if (!s.turnUp || !s.trumps || s.robber !== null || s.aceAnswered || s.tricks.length > 0) return false;
  if (s.trick.some((p) => p.seat === seat)) return false;
  return rankOf(s.turnUp) === 'A' ? seat === s.dealer : s.hands[seat]!.includes(`A${s.trumps}`);
}

const ledCard = (s: State): Card | null => (s.trickWinner !== null || s.trick.length === 0 ? null : s.trick[0]!.card);

export function moves(s: State, seat: Seat): MoveOffer[] {
  if (!toAct(s).includes(seat)) return [];
  const hand = s.hands[seat]!;
  switch (s.phase) {
    case 'bid': return bidMoves(s, seat);
    case 'kitty': return [{ t: 'throw', from: [...hand], count: hand.length - HAND }];
    case 'trumps': return SUITS.map((suit) => ({ t: 'trumps', suit }));
    default: {
      const plays: MoveOffer[] = playable(hand, ledCard(s), s.trumps!).map((card) => ({ t: 'play', card }));
      if (!mayRob(s, seat)) return plays;
      const robs: MoveOffer[] = hand.map((discard) => ({ t: 'rob', discard }));
      // Not robbing is silent unless the house rule says you must own up, so then it has to be answered first.
      return s.config.sayAce ? [...robs, { t: 'keep' }] : [...robs, ...plays];
    }
  }
}

function bidMoves(s: State, seat: Seat): MoveOffer[] {
  const { bids, dealerMustBid } = s.config.auction!;
  const higher = bids.filter((b) => !s.high || b > s.high.amount);
  const out: MoveOffer[] = higher.map((amount) => ({ t: 'bid', amount }));
  if (seat === s.dealer && s.high) out.unshift({ t: 'take', amount: s.high.amount });
  if (!(dealerMustBid && seat === s.dealer && !s.high)) out.push({ t: 'pass' });
  return out;
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  const given = raw as Partial<Record<string, unknown>> | null;
  if (typeof given === 'object' && given !== null) {
    for (const offer of moves(s, seat)) {
      if (offer.t !== given.t) continue;
      if (offer.t === 'throw') {
        const cards = given.cards;
        if (Array.isArray(cards) && cards.length === offer.count && new Set(cards).size === cards.length
          && cards.every((c) => isCard(c) && offer.from.includes(c))) return { t: 'throw', cards: [...cards] };
      } else if (Object.entries(offer).every(([k, v]) => given[k] === v)) return offer;
    }
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s = copy(before);
  switch (move.t) {
    case 'play': return playCard(s, seat, move.card);
    case 'rob': {
      s.hands[seat] = [...s.hands[seat]!.filter((c) => c !== move.discard), s.turnUp!];
      s.robber = seat;
      s.thrown = { seat, cards: [move.discard] };
      return { state: s, events: [{ t: 'rob', seat, card: s.turnUp! }] };
    }
    case 'keep': {
      s.aceAnswered = true;
      return { state: s, events: [{ t: 'kept', seat, card: s.turnUp! }] };
    }
    case 'bid':
    case 'take':
    case 'pass': return bidding(s, seat, move);
    case 'throw': {
      s.hands[seat] = s.hands[seat]!.filter((c) => !move.cards.includes(c));
      s.thrown = { seat, cards: move.cards };
      const events: Event[] = [{ t: 'threw', seat, count: move.cards.length }];
      if (s.trumps) return beginPlay(s, events);
      s.phase = 'trumps';
      return { state: s, events };
    }
    case 'trumps': {
      s.trumps = move.suit;
      const events: Event[] = [{ t: 'trumps', seat, suit: move.suit }];
      return s.config.auction!.trumpsFirst ? takeKitty(s, events) : beginPlay(s, events);
    }
  }
}

function bidding(s: State, seat: Seat, move: Extract<Move, { t: 'bid' | 'take' | 'pass' }>): Result {
  const topBid = Math.max(...s.config.auction!.bids);
  if (move.t === 'pass') {
    s.bids[seat] = 'pass';
    const events: Event[] = [{ t: 'pass', seat }];
    if (seat === s.rival) return wonBid(s, events);
    if (seat === s.dealer) {
      if (s.high) return wonBid(s, events);
      // The summary of the deal before stays on show: nothing was played in this one.
      s.phase = 'dealt';
      return { state: s, events: [...events, { t: 'all-passed' }] };
    }
    s.turn = leftOf(s.config, seat);
    return { state: s, events };
  }

  const outbid = s.high?.seat ?? null;
  s.high = { seat, amount: move.amount };
  s.bids[seat] = move.amount;
  const events: Event[] = [{ t: 'bid', seat, amount: move.amount, took: move.t === 'take' }];
  if (move.t === 'take') {
    // Only a player whose bid the dealer has matched gets another go, and only if there is anything higher to say.
    s.rival = outbid;
    if (move.amount === topBid) return wonBid(s, events);
    s.turn = outbid!;
  } else if (seat === s.dealer) {
    return wonBid(s, events);
  } else {
    // After 60 nobody but the dealer has anything to say.
    s.turn = seat === s.rival || move.amount === topBid ? s.dealer : leftOf(s.config, seat);
  }
  return { state: s, events };
}

function wonBid(s: State, events: Event[]): Result {
  const { seat, amount } = s.high!;
  s.turn = seat;
  events.push({ t: 'won-bid', seat, amount });
  if (s.config.auction!.trumpsFirst) {
    s.phase = 'trumps';
    return { state: s, events };
  }
  return takeKitty(s, events);
}

function takeKitty(s: State, events: Event[]): Result {
  s.hands[s.turn] = [...s.hands[s.turn]!, ...s.kitty];
  s.kitty = [];
  s.phase = 'kitty';
  return { state: s, events };
}

function beginPlay(s: State, events: Event[]): Result {
  const { players, auction } = s.config;
  const bidder = s.high!.seat;
  s.phase = 'play';
  s.turn = auction!.lead === 'dealer' ? leftOf(s.config, s.dealer)
    : auction!.lead === 'bidder' ? leftOf(s.config, bidder)
    : (bidder + players - 1) % players;
  return { state: s, events };
}

function playCard(s: State, seat: Seat, card: Card): Result {
  if (s.trickWinner !== null) {
    s.trick = [];
    s.trickWinner = null;
  }
  const lead = s.trick.length === 0;
  s.hands[seat] = s.hands[seat]!.filter((c) => c !== card);
  s.trick.push({ seat, card });
  const events: Event[] = [{ t: 'play', seat, card, lead }];
  if (s.trick.length < s.config.players) {
    s.turn = leftOf(s.config, seat);
    return { state: s, events };
  }

  const won = winningPlay(s.trick, s.trumps!);
  s.trickWinner = won.seat;
  s.turn = won.seat;
  s.tricks.push({ plays: s.trick, winner: won.seat });
  events.push({ t: 'trick', seat: won.seat, card: won.card, no: s.tricks.length });
  return settle(s, events);
}

export function winningPlay(plays: readonly Play[], trumps: State['trumps'] & string): Play {
  return plays.reduce((best, p) => (beats(p.card, best.card, trumps) ? p : best));
}

// ---------------------------------------------------------------- scoring

/** The best trump played so far, and which trick it was in. */
function bestTrump(s: State): { play: Play; trick: number } | null {
  let best: { play: Play; trick: number } | null = null;
  s.tricks.forEach((t, trick) => {
    for (const play of t.plays) {
      if (!isTrump(play.card, s.trumps!)) continue;
      if (!best || trumpStrength(play.card, s.trumps!) > trumpStrength(best.play.card, s.trumps!)) best = { play, trick };
    }
  });
  return best;
}

/** The first side to reach the target, counting tricks in the order they were won. */
function firstHome(s: State, gains: (trick: Trick, no: number) => number): number | null {
  const totals = [...s.scores];
  for (const [no, trick] of s.tricks.entries()) {
    const side = sideOf(s.config, trick.winner);
    totals[side]! += gains(trick, no);
    if (totals[side]! >= s.config.target) return side;
  }
  return null;
}

/**
 * Who has won a turn-up game, going only by what is face up?
 * The best-trump points count from the moment that card was played, but nobody can be sure which card it was until
 * every better trump has been seen. If the answer is the same either way, there is no need to play on.
 */
function provenWinner(s: State, best: ReturnType<typeof bestTrump>): number | null {
  const { bonus } = s.config;
  const withBonus = firstHome(s, (_, no) => TRICK_POINTS + (best?.trick === no ? bonus : 0));
  if (!bonus || !best || s.tricks.length === HAND) return withBonus;
  const seen = new Set<Card>(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  if (s.turnUp && s.robber === null) seen.add(s.turnUp);
  const rivals = fullDeck().some((c) => isTrump(c, s.trumps!) && !seen.has(c)
    && trumpStrength(c, s.trumps!) > trumpStrength(best.play.card, s.trumps!));
  if (!rivals) return withBonus;
  const without = firstHome(s, () => TRICK_POINTS);
  return withBonus === without ? withBonus : null;
}

function settle(s: State, events: Event[]): Result {
  const { config } = s;
  const done = s.tricks.length === HAND;
  const best = bestTrump(s);
  if (!done && (config.auction || provenWinner(s, best) === null)) return { state: s, events };

  const taken = Array<number>(config.sides).fill(0);
  const tricks = Array<number>(config.players).fill(0);
  for (const t of s.tricks) {
    taken[sideOf(config, t.winner)]!++;
    tricks[t.winner]!++;
  }
  const jink = taken.findIndex((n) => n === HAND);
  const points = taken.map((n) => n * TRICK_POINTS);
  // If the deal stopped early with the best trump still in doubt, the game was won without those points.
  const counted = best && config.bonus && (done || provenBest(s, best)) ? best : null;
  if (counted) points[sideOf(config, counted.play.seat)]! += config.bonus;

  let winner: number | null;
  let bid: DealSummary['bid'] = null;
  if (config.auction) {
    const { seat, amount } = s.high!;
    const side = sideOf(config, seat);
    const made = amount === ALL_FIVE ? jink === side : points[side]! >= amount;
    bid = { seat, amount, made };
    const worth = !made ? -amount : amount === ALL_FIVE ? ALL_FIVE
      : config.auction.capAtBid ? Math.min(points[side]!, amount) : points[side]!;
    winner = auctionWinner(s, { side, made, worth, best: counted?.trick ?? null });
    points[side] = worth;
  } else {
    winner = provenWinner(s, best);
    if (config.jinkWins && jink >= 0) winner = jink;
  }
  s.scores = s.scores.map((n, side) => n + points[side]!);
  const summary: DealSummary = {
    dealNo: s.dealNo, tricks, points, scores: [...s.scores], best: counted?.play ?? null, bonus: config.bonus, bid,
    jink: jink >= 0 ? jink : null,
  };
  s.lastDeal = summary;
  s.winner = winner;
  s.phase = winner === null ? 'dealt' : 'over';
  events.push({ t: 'dealt-out', summary });
  if (winner !== null) {
    const how = s.scores[winner]! >= config.target ? 'points' : 'jink';
    events.push({ t: 'over', side: winner, seats: seatsOf(config, winner), how });
  }
  return { state: s, events };
}

function provenBest(s: State, best: { play: Play }): boolean {
  const seen = new Set<Card>(s.tricks.flatMap((t) => t.plays.map((p) => p.card)));
  if (s.turnUp && s.robber === null) seen.add(s.turnUp);
  return !fullDeck().some((c) => isTrump(c, s.trumps!) && !seen.has(c)
    && trumpStrength(c, s.trumps!) > trumpStrength(best.play.card, s.trumps!));
}

/** In 110 the hand is played out, then points are counted in the order they were won. A failed bid counts for nothing. */
function auctionWinner(s: State, b: { side: number; made: boolean; worth: number; best: number | null }): number | null {
  const { config } = s;
  if (config.auction!.onlyBidderWins) return b.made && s.scores[b.side]! + b.worth >= config.target ? b.side : null;
  let left = b.made ? b.worth : 0;
  return firstHome(s, (trick, no) => {
    const gain = TRICK_POINTS + (b.best === no ? config.bonus : 0);
    if (sideOf(config, trick.winner) !== b.side) return gain;
    // The last of the bidder's five tricks brings in the rest of a made 60.
    const counts = no === HAND - 1 && s.high!.amount === ALL_FIVE ? left : Math.min(gain, left);
    left -= counts;
    return counts;
  });
}

// ---------------------------------------------------------------- what each player may see

export function view(s: State, seat: Seat | null): View {
  const { config } = s;
  const tricks = Array<number>(config.players).fill(0);
  for (const t of s.tricks) tricks[t.winner]!++;
  return {
    phase: s.phase, dealNo: s.dealNo, dealer: s.dealer, turn: toAct(s)[0] ?? null,
    target: config.target, bonus: config.bonus, auction: config.auction !== null,
    sides: Array.from({ length: config.sides }, (_, side) => seatsOf(config, side)),
    scores: [...s.scores],
    seats: s.hands.map((h, i) => ({ seat: i, side: sideOf(config, i), cards: h.length, tricks: tricks[i]!, bid: s.bids[i] ?? null })),
    trumps: s.trumps, turnUp: s.turnUp, robber: s.robber, high: s.high,
    trick: [...s.trick], trickWinner: s.trickWinner, tricks: [...s.tricks],
    lastDeal: s.lastDeal, winner: s.winner,
    you: seat === null ? null : {
      seat,
      hand: inOrder(s.hands[seat]!, s.trumps),
      moves: moves(s, seat),
      thrown: s.thrown?.seat === seat ? [...s.thrown.cards] : [],
    },
    config,
  };
}
