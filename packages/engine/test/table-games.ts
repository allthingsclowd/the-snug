/** Plays whole games of any card-table game with a chosen kind of player in each seat, looking at every step. */
import { seededRng } from '../src/index.ts';
import type { BotLevel, Card, Game, Options, Rng, Seat } from '../src/index.ts';

export type Player = BotLevel | 'random';
export const cards = (text: string): Card[] => text.trim().split(/\s+/).filter(Boolean) as Card[];
export const cardsIn = (value: unknown): Card[] =>
  (JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g) ?? []).map((c) => c.slice(1, -1) as Card);

export interface Look<S, E> { state: S; events: E[]; before: S | null; seat: Seat | null; move: unknown }

export function playOut<S, E>(game: Game<S, any, any, any, E>, seats: Player[], seed: number, options: Options = {}, look?: (l: Look<S, E>) => void,
  limit = 20_000): S {
  const rng: Rng = seededRng(seed);
  let { state, events } = game.start({ players: seats.length, options }, rng);
  look?.({ state, events, before: null, seat: null, move: null });
  for (let turns = 0; !game.isOver(state); turns++) {
    if (turns > limit) throw new Error(`Seed ${seed} never ends`);
    const before = state;
    let seat: Seat | null = null;
    let move: unknown = null;
    if (game.dealerDue(state)) ({ state, events } = game.dealerActs(state, rng));
    else {
      const toAct = game.toAct(state);
      if (toAct.length !== 1) throw new Error(`Seed ${seed}: ${toAct.length} players to act`);
      seat = toAct[0]!;
      const offers = game.moves(state, seat);
      if (!offers.length) throw new Error(`Seed ${seed}: stuck with no legal move`);
      seats.forEach((_, s) => { if (s !== seat && game.moves(state, s).length) throw new Error(`Seed ${seed}: seat ${s} could move out of turn`); });
      const kind = seats[seat]!;
      move = kind === 'random' ? offers[rng.below(offers.length)] : game.think(game.view(state, seat), kind, rng);
      ({ state, events } = game.play(state, seat, move));
    }
    look?.({ state, events, before, seat, move });
  }
  return state;
}
