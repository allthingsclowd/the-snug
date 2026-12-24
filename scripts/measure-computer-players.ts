/** How good are the computer players? `node scripts/measure-computer-players.ts [games]` */
import { gameById, seededRng, spoilFive } from '../packages/engine/src/index.ts';
import type { BotLevel } from '../packages/engine/src/index.ts';

type Player = BotLevel | 'random';
const games = Number(process.argv[2] ?? 200);

function winner(id: string, seats: Player[], seed: number): number {
  const game = gameById(id);
  const rng = seededRng(seed);
  let { state } = game.start({ players: seats.length, options: {} }, rng);
  while (!game.isOver(state)) {
    if (game.dealerDue(state)) { ({ state } = game.dealerActs(state, rng)); continue; }
    const seat = game.toAct(state)[0]!;
    const view = game.view(state, seat) as spoilFive.View;
    const kind = seats[seat]!;
    const offer = view.you!.moves[rng.below(view.you!.moves.length)]!;
    const move = kind !== 'random' ? game.think(view, kind, rng) : offer.t === 'throw' ? { t: 'throw', cards: offer.from.slice(0, offer.count) } : offer;
    ({ state } = game.play(state, seat, move));
  }
  // Read through view(), the only way game state leaves the engine.
  return (game.view(state, null) as spoilFive.View).winner!;
}

for (const id of ['twenty-five', 'forty-five', 'one-hundred-and-ten']) {
  for (const [one, others] of [['sharp', 'random'], ['gentle', 'random'], ['sharp', 'gentle']] as [Player, Player][]) {
    let won = 0;
    for (let i = 0; i < games; i++) {
      const seats: Player[] = Array(4).fill(others);
      seats[i % 4] = one;
      if (winner(id, seats, 5000 + i) === i % 4) won++;
    }
    console.log(`${id}: one ${one} against three ${others}: won ${Math.round((100 * won) / games)}% (chance is 25%)`);
  }
}
