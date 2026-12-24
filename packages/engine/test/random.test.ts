/** Whole games played with random legal moves, checking after every step that nothing impossible has happened. */
import { describe, expect, it } from 'vitest';
import { fullDeck, GAMES, seededRng, spoilFive } from '../src/index.ts';
import type { Card, Options, Rng } from '../src/index.ts';

type State = spoilFive.State;
type Offer = spoilFive.MoveOffer;

/** `npm run test:long` plays 10,000 of each. */
const COUNT = Number(process.env.SNUG_GAMES ?? 400);

function randomMove(all: Offer[], rng: Rng, dealNo: number): spoilFive.Move {
  // Bidding at random mostly fails, so the scores only sink. After twenty wild deals, bid as low as possible or pass.
  const amounts = all.flatMap((m) => (m.t === 'bid' || m.t === 'take' ? [m.amount] : []));
  const lowest = Math.min(...amounts);
  const offers = dealNo <= 20 ? all : all.filter((m) => !('amount' in m) || m.amount === lowest);
  const offer = offers[rng.below(offers.length)]!;
  if (offer.t !== 'throw') return offer;
  const from = [...offer.from];
  return { t: 'throw', cards: Array.from({ length: offer.count }, () => from.splice(rng.below(from.length), 1)[0]!) };
}

/** Every card exactly once, wherever it is. */
function wholePack(s: State): boolean {
  const played = s.tricks.flatMap((t) => t.plays.map((p) => p.card));
  if (s.trickWinner === null) played.push(...s.trick.map((p) => p.card));
  const all: Card[] = [...s.hands.flat(), ...s.stock, ...s.kitty, ...(s.thrown?.cards ?? []), ...played];
  if (s.turnUp && s.robber === null) all.push(s.turnUp);
  return all.length === 52 && new Set(all).size === 52;
}

/** The cards this seat has no way of knowing. */
function hiddenFrom(s: State, seat: number | null): Set<Card> {
  const known = new Set<Card>([...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...s.trick.map((p) => p.card)]);
  if (s.turnUp) known.add(s.turnUp);
  if (seat !== null) for (const c of s.hands[seat]!) known.add(c);
  if (seat !== null && s.thrown?.seat === seat) for (const c of s.thrown.cards) known.add(c);
  return new Set(fullDeck().filter((c) => !known.has(c)));
}
const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g)?.map((c) => c.slice(1, -1)) ?? [];

/** The three trick games. Every other game has its own test. */
const TRICK_GAMES = GAMES.filter((g) => ['twenty-five', 'forty-five', 'one-hundred-and-ten'].includes(g.id));

describe.each(TRICK_GAMES.map((g) => [g.name, g] as const))('%s', (_, game) => {
  it(`finishes ${COUNT} random games with the pack whole, the sums right and nothing given away`, () => {
    let steps = 0;
    let stopped = 0;
    for (let n = 0; n < COUNT; n++) {
      const rng = seededRng(n * 7919 + 13);
      const players = game.players.min + rng.below(game.players.max - game.players.min + 1);
      const options: Options = Object.fromEntries(game.options.map((o) => [o.id, o.choices[rng.below(o.choices.length)]!.value]));
      let { state, events } = game.start({ players, options }, rng) as { state: State; events: spoilFive.Event[] };
      let turns = 0;
      while (!game.isOver(state)) {
        if (++turns > 20_000) throw new Error(`Game ${n} never ends`);
        // Players who throw away and name trumps at random seldom make a bid, so some games of 110 would go on for ever.
        // think.test.ts checks that computer players, who try to win, finish every kind of game.
        if (state.config.auction && state.dealNo > 60) break;
        if (!wholePack(state)) throw new Error(`Game ${n}: a card has gone missing or been copied`);
        const before = [...state.scores];
        if (game.dealerDue(state)) {
          ({ state, events } = game.dealerActs(state, rng) as { state: State; events: spoilFive.Event[] });
        } else {
          const seats = game.toAct(state);
          if (seats.length !== 1) throw new Error(`Game ${n}: ${seats.length} players to act`);
          const offers = game.moves(state, seats[0]!) as Offer[];
          if (offers.length === 0) throw new Error(`Game ${n}: stuck with no legal move`);
          for (let s = 0; s < players; s++) {
            if (s !== seats[0] && game.moves(state, s).length) throw new Error(`Game ${n}: seat ${s} could move out of turn`);
          }
          ({ state, events } = game.play(state, seats[0]!, randomMove(offers, rng, state.dealNo)) as { state: State; events: spoilFive.Event[] });
        }
        steps++;
        // Looking at every seat's view at every step is slow, so check a sample of games all the way through.
        if (n % 10 === 0) {
          for (const seat of [null, ...Array.from({ length: players }, (_, i) => i)]) {
            const hidden = hiddenFrom(state, seat);
            // The last deal's best trump was seen by all, and belongs to a pack that has since been shuffled.
            const { lastDeal: _seen, ...view } = game.view(state, seat) as spoilFive.View;
            const leaked = cardsIn(view).filter((c) => hidden.has(c as Card));
            if (leaked.length) throw new Error(`Game ${n}: seat ${seat} was shown ${leaked}`);
          }
          const { lastDeal: _d, ...rest } = { lastDeal: null, events: events.filter((e) => e.t !== 'dealt-out') };
          const told = cardsIn(rest).filter((c) => hiddenFrom(state, null).has(c as Card));
          if (told.length) throw new Error(`Game ${n}: the table was told about ${told}`);
        }
        const done = events.find((e) => e.t === 'dealt-out');
        if (done) {
          const { summary } = done;
          expect(summary.scores).toEqual(before.map((b, i) => b + summary.points[i]!));
          expect(summary.scores).toEqual(state.scores);
          if (!state.config.auction && state.tricks.length === 5) {
            const bonus = summary.best ? state.config.bonus : 0;
            expect(summary.points.reduce((a, b) => a + b, 0)).toBe(25 + bonus);
          }
        }
      }
      if (game.isOver(state)) expect(state.winner).not.toBeNull();
      else stopped++;
      expect(JSON.parse(JSON.stringify(state)), 'state survives being saved').toEqual(state);
    }
    console.log(`${game.name}: ${COUNT} games, ${steps} steps, ${stopped} stopped after 60 deals`);
    // Enough games must reach their end for the ending to be well tested.
    expect(COUNT - stopped).toBeGreaterThan(COUNT / 5);
    // 10,000 games of 110 take about four minutes, so the time allowed grows with the count.
  }, Math.max(60_000, COUNT * 60));
});
