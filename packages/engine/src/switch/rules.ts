/**
 * Switch, the British and Irish member of pagat.com's Crazy Eights family, where the ace rather than the eight changes
 * the suit. Seven cards each. An ace goes on anything and names a suit, twos make the next player pick up two and add
 * up, an eight makes the next player miss a turn, and a jack turns the play round.
 *
 * pagat has no page of its own for Switch, so where families differ: what jacks do, playing several of a rank together,
 * and finishing on one of those special cards are house rules. As pagat has it, the special effect of a winning card is
 * ignored, a jack does nothing special between two players, and you may pick up a card even if you could play. The first
 * card turned up is always an ordinary one. In a longer game the winner of a deal scores what the others are left with.
 */
import { fullDeck, isCard, isRed, rankOf, suitOf, SUITS } from '../cards.ts';
import type { Card } from '../cards.ts';
import { IllegalMove } from '../game.ts';
import type { Seat, Step } from '../game.ts';
import { shuffle } from '../rng.ts';
import type { Rng } from '../rng.ts';
import type { Config, Event, Move, MoveOffer, State, View } from './types.ts';

type Result = Step<State, Event>;

export const HAND = 7;
const TWO = 2;
const BLACK_JACK = 5;

export const isTrick = (card: Card): boolean => ['A', '2', '8', 'J'].includes(rankOf(card));
const isBlackJack = (card: Card): boolean => rankOf(card) === 'J' && !isRed(suitOf(card));

/** What a card costs its holder when someone else goes out. */
export function points(card: Card): number {
  const rank = rankOf(card);
  return rank === 'A' ? 50 : ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank);
}

const RANK_ORDER = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT_ORDER = ['S', 'H', 'C', 'D'];
/** By suit, black and red in turn, then by rank. */
export const sorted = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) =>
  SUIT_ORDER.indexOf(suitOf(a)) - SUIT_ORDER.indexOf(suitOf(b)) || RANK_ORDER.indexOf(rankOf(a)) - RANK_ORDER.indexOf(rankOf(b)));

const topOf = (s: State): Card => s.discard[s.discard.length - 1]!;
const step = (s: State, from: Seat): Seat => (from + s.direction + s.config.players) % s.config.players;

const copy = (s: State): State => ({
  ...s, hands: s.hands.map((h) => [...h]), stock: [...s.stock], discard: [...s.discard], pending: [...s.pending], scores: [...s.scores], drew: null,
});

// ---------------------------------------------------------------- dealing

export function start(config: Config, rng: Rng): Result {
  const dealer = rng.below(config.players);
  return deal({
    config, phase: 'dealt', dealNo: 0, dealer, turn: dealer, direction: 1, hands: [], stock: [], discard: [], suit: 'S', owed: null,
    drew: null, pending: [], scores: Array(config.players).fill(0), dealWinner: null, winner: null,
  }, dealer, rng);
}

function deal(from: State, dealer: Seat, rng: Rng): Result {
  const { players } = from.config;
  const pack = shuffle(fullDeck(), rng);
  const hands = Array.from({ length: players }, () => sorted(pack.splice(0, HAND)));
  // Special cards go back in, so nobody is caught out before the game has begun.
  const first = pack.findIndex((c) => !isTrick(c));
  const [card] = pack.splice(first, 1);
  const stock = shuffle(pack, rng);
  const state: State = {
    ...from, phase: 'play', dealNo: from.dealNo + 1, dealer, turn: (dealer + 1) % players, direction: 1,
    hands, stock, discard: [card!], suit: suitOf(card!), owed: null, drew: null, pending: [], dealWinner: null,
  };
  return { state, events: [{ t: 'deal', dealNo: state.dealNo, dealer, card: card! }] };
}

// ---------------------------------------------------------------- legal moves

export const toAct = (s: State): Seat[] => (s.phase === 'play' || s.phase === 'suit' || s.phase === 'drawn' ? [s.turn] : []);

/** Whether a card may go down first, whatever else follows it. */
function fits(s: State, card: Card): boolean {
  const rank = rankOf(card);
  if (s.owed) {
    if (s.owed.by === '2') return rank === '2';
    return rank === 'J';
  }
  return rank === 'A' || rank === rankOf(topOf(s)) || suitOf(card) === s.suit;
}

function playOffers(s: State, seat: Seat, from: readonly Card[]): MoveOffer[] {
  const hand = s.hands[seat]!;
  return from.filter((c) => fits(s, c)).flatMap((card) => {
    const more = s.config.several ? hand.filter((c) => c !== card && rankOf(c) === rankOf(card)) : [];
    const all = more.length + 1;
    const most = all === hand.length && !s.config.trickFinish && isTrick(card) ? all - 1 : all;
    return most > 0 ? [{ t: 'play' as const, card, more, most }] : [];
  });
}

export function moves(s: State, seat: Seat): MoveOffer[] {
  if (!toAct(s).includes(seat)) return [];
  if (s.phase === 'suit') return SUITS.map((suit) => ({ t: 'suit', suit }));
  // Asked every time, whether or not the card fits, so nobody can tell from the question.
  if (s.phase === 'drawn') return [...playOffers(s, seat, s.drew ? [s.drew] : []), { t: 'keep' }];
  const plays = playOffers(s, seat, s.hands[seat]!);
  const count = Math.min(s.owed?.count ?? 1, s.stock.length);
  if (count > 0) return [...plays, { t: 'draw', count }];
  return s.owed || !plays.length ? [...plays, { t: 'pass' }] : plays;
}

/** Turns whatever a phone sent into a move we know to be legal, or refuses it. */
function legal(s: State, seat: Seat, raw: unknown): Move {
  if (typeof raw === 'object' && raw !== null) {
    const given = raw as Record<string, unknown>;
    for (const offer of moves(s, seat)) {
      if (offer.t !== given.t) continue;
      if (offer.t === 'play') {
        const { cards } = given;
        if (Array.isArray(cards) && cards.length >= 1 && cards.length <= offer.most && cards.every(isCard) && new Set(cards).size === cards.length
          && cards[0] === offer.card && cards.slice(1).every((c) => offer.more.includes(c))) return { t: 'play', cards: [...cards] };
      } else if (offer.t === 'suit') {
        if (given.suit === offer.suit) return offer;
      } else return { t: offer.t };
    }
  }
  throw new IllegalMove(`Seat ${seat} can't do that now`);
}

// ---------------------------------------------------------------- playing a move

export function play(before: State, seat: Seat, raw: unknown): Result {
  const move = legal(before, seat, raw);
  const s = copy(before);
  switch (move.t) {
    case 'play': return playCards(s, seat, move.cards);
    case 'suit':
      s.suit = move.suit;
      return finish(s, seat, [{ t: 'suit', seat, suit: move.suit }], seat);
    case 'draw': {
      const owed = s.owed !== null;
      const got = s.stock.splice(0, s.owed?.count ?? 1);
      s.hands[seat] = sorted([...s.hands[seat]!, ...got]);
      s.owed = null;
      const events: Event[] = [{ t: 'draw', seat, count: got.length, owed }];
      if (owed) return finish(s, seat, events, null);
      s.phase = 'drawn';
      s.drew = got[0]!;
      return { state: s, events };
    }
    case 'keep': return finish(s, seat, [{ t: 'keep', seat }], null);
    case 'pass':
      s.owed = null;
      return finish(s, seat, [{ t: 'pass', seat }], null);
  }
}

function playCards(s: State, seat: Seat, cards: Card[]): Result {
  const top = cards[cards.length - 1]!;
  const rank = rankOf(top);
  s.hands[seat] = s.hands[seat]!.filter((c) => !cards.includes(c));
  s.discard.push(...cards);
  s.suit = suitOf(top);

  if (!s.hands[seat]!.length) {
    s.owed = null;
    s.phase = 'settle';
    s.pending = [{ t: s.config.target === null ? 'end' : 'score' }];
    s.dealWinner = seat;
    return { state: s, events: [{ t: 'play', seat, cards, owed: 0, cancelled: false }, { t: 'went-out', seat }] };
  }

  let cancelled = false;
  if (rank === '2') s.owed = { by: '2', count: (s.owed?.count ?? 0) + TWO * cards.length };
  if (rank === 'J' && s.config.jacks === 'black') {
    // Played in order: a red jack cancels what is owed so far, and a black one after it asks afresh.
    const was = s.owed?.count ?? 0;
    const count = cards.reduce((n, c) => (isBlackJack(c) ? n + BLACK_JACK : 0), was);
    s.owed = count ? { by: 'J', count } : null;
    cancelled = was > 0 && !count;
  }
  const events: Event[] = [{ t: 'play', seat, cards, owed: s.owed?.count ?? 0, cancelled }];
  if (rank === 'A') {
    s.phase = 'suit';
    return { state: s, events };
  }

  if (rank === 'J' && s.config.jacks === 'turn' && cards.length % 2 === 1 && s.config.players > 2) {
    s.direction = s.direction === 1 ? -1 : 1;
    s.pending.push({ t: 'turn-round' });
  }
  let from = seat;
  if (rank === '8') {
    for (let i = 0; i < cards.length; i++) {
      const missing = step(s, from);
      if (missing === seat) break;
      s.pending.push({ t: 'miss', seat: missing });
      from = missing;
    }
  }
  return finish(s, seat, events, seat, step(s, from));
}

/** The go is over. Works out who is next, and what the table has to see first. `down` is whoever may be on one card. */
function finish(s: State, seat: Seat, events: Event[], down: Seat | null, next: Seat = step(s, seat)): Result {
  s.turn = next;
  if (down !== null && s.hands[down]!.length === 1) s.pending.unshift({ t: 'last-card', seat: down });
  if (s.stock.length < (s.owed?.count ?? 1) && s.discard.length > 1) s.pending.push({ t: 'reshuffle' });
  s.phase = s.pending.length ? 'settle' : 'play';
  return { state: s, events };
}

export function dealerActs(before: State, rng: Rng): Result {
  if (before.phase === 'dealt') return deal(before, (before.dealer + 1) % before.config.players, rng);
  const s = copy(before);
  const next = s.pending.shift();
  if (before.phase !== 'settle' || !next) throw new Error('The dealer has nothing to do');
  s.phase = s.pending.length ? 'settle' : 'play';
  switch (next.t) {
    case 'last-card': return { state: s, events: [next] };
    case 'turn-round': return { state: s, events: [{ t: 'turn-round', next: s.turn }] };
    case 'miss': return { state: s, events: [{ t: 'miss', seat: next.seat, next: s.turn }] };
    case 'reshuffle':
      // Whatever is left of the stock stays on top.
      s.stock.push(...shuffle(s.discard.splice(0, s.discard.length - 1), rng));
      return { state: s, events: [next] };
    case 'score': {
      const seat = s.dealWinner!;
      const won = s.hands.flat().reduce((sum, c) => sum + points(c), 0);
      s.scores[seat] = s.scores[seat]! + won;
      const done = s.scores[seat]! >= s.config.target!;
      if (done) s.pending = [{ t: 'end' }];
      s.phase = done ? 'settle' : 'dealt';
      return { state: s, events: [{ t: 'dealt-out', seat, points: won, scores: [...s.scores] }] };
    }
    case 'end':
      s.phase = 'over';
      s.winner = s.dealWinner;
      return { state: s, events: [{ t: 'over', seat: s.dealWinner! }] };
  }
}

// ---------------------------------------------------------------- what a seat may see

export function view(s: State, seat: Seat | null): View {
  const top = topOf(s);
  return {
    phase: s.phase, config: s.config, dealNo: s.dealNo, dealer: s.dealer,
    turn: toAct(s)[0] ?? null, next: step(s, s.turn), direction: s.direction,
    sides: s.hands.map((_, i) => [i]), scores: [...s.scores],
    seats: s.hands.map((h, i) => ({ seat: i, side: i, cards: h.length })),
    stock: s.stock.length, top, under: s.discard.slice(-4, -1), discard: s.discard.length,
    suit: s.suit, rank: rankOf(top), owed: s.owed, dealWinner: s.dealWinner, winner: s.winner,
    you: seat === null ? null : { seat, hand: [...s.hands[seat]!], drew: toAct(s).includes(seat) ? s.drew : null, moves: moves(s, seat) },
  };
}
