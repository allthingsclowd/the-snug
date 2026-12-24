import { describe, expect, it } from 'vitest';
import { GAMES, gameById, seededRng, spoilFive } from '../src/index.ts';
import type { BotLevel, Game, Options } from '../src/index.ts';
import { laidOut, turnUpConfig } from './helpers.ts';

type State = spoilFive.State;
type Player = BotLevel | 'random';

/** Plays one game with a different kind of player in each seat, and says which side won. */
function match(game: Game, seats: Player[], seed: number, options: Options = {}): number {
  const rng = seededRng(seed);
  let { state } = game.start({ players: seats.length, options }, rng);
  let turns = 0;
  while (!game.isOver(state)) {
    if (++turns > 20_000) throw new Error('This game never ends');
    if (game.dealerDue(state)) { ({ state } = game.dealerActs(state, rng)); continue; }
    const seat = game.toAct(state)[0]!;
    const view = game.view(state, seat) as spoilFive.View;
    const kind = seats[seat]!;
    let move: unknown;
    if (kind === 'random') {
      const offer = view.you!.moves[rng.below(view.you!.moves.length)]!;
      move = offer.t === 'throw' ? { t: 'throw', cards: offer.from.slice(0, offer.count) } : offer;
    } else move = game.think(view, kind, rng);
    ({ state } = game.play(state, seat, move));
  }
  return (state as State).winner!;
}

/** The three trick games. Every other game has its own test. */
const TRICK_GAMES = GAMES.filter((g) => ['twenty-five', 'forty-five', 'one-hundred-and-ten'].includes(g.id));

describe('computer players', () => {
  it.each(TRICK_GAMES.map((g) => [g.name, g.id] as const))('%s: a sharp player beats three random ones far more often than chance', (_, id) => {
    const game = gameById(id);
    let wins = 0;
    const games = 60;
    for (let i = 0; i < games; i++) {
      const seats: Player[] = ['random', 'random', 'random', 'random'];
      seats[i % 4] = 'sharp';
      if (match(game, seats, 1000 + i) === i % 4) wins++;
    }
    console.log(`${id}: sharp won ${wins} of ${games} against three random players`);
    expect(wins / games).toBeGreaterThan(0.3);
  });

  it.each([2, 3, 5, 9])('finish a game of every kind with %i at the table', (players) => {
    for (const game of TRICK_GAMES) expect(match(game, Array(players).fill('gentle'), players)).toBeGreaterThanOrEqual(0);
  });

  it.each([2, 4, 6])('finish One Hundred and Ten under its strictest house rules with %i at the table', (players) => {
    const strict = { out: 'bidder', cap: 'bid', lowest: '15', naming: 'before' };
    for (let seed = 0; seed < 5; seed++) {
      expect(match(gameById('one-hundred-and-ten'), Array(players).fill('gentle'), seed, strict)).toBeGreaterThanOrEqual(0);
    }
  });

  it('rob with their weakest card', () => {
    const s = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', 'AS QS 2D QD 6H', '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: '2S' });
    const move = gameById('twenty-five').think(gameById('twenty-five').view(s, 1), 'sharp', seededRng(3));
    expect(move).toEqual({ t: 'rob', discard: '2D' });
  });

  it('decide from their own view, so two deals that look alike to them get the same answer', () => {
    const mine = '7S QS 2D QD 6H';
    const a = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', mine, '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: '2S' });
    const b = laidOut(turnUpConfig(3), ['4S 9D 3C 9C KC', mine, 'JS 7D AD 6C 9H'], { trumps: 'S', turnUp: '2S' });
    const game = gameById('twenty-five');
    for (let seed = 0; seed < 20; seed++) {
      expect(game.think(game.view(a, 1), 'sharp', seededRng(seed))).toEqual(game.think(game.view(b, 1), 'sharp', seededRng(seed)));
    }
  });
});
