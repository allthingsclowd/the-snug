/** Computer players for Chase the Ace: how likely is each card to be the lowest once everyone has had their go? */
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { height } from './rules.ts';
import type { Move, View } from './types.ts';

const KING = 13;

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you!;
  if (you.moves.length === 1) return you.moves[0]!;
  // A rule of thumb, and not always the same one: seven or so is worth keeping.
  if (level === 'gentle') return { t: height(you.card!) >= 5 + rng.below(5) ? 'keep' : 'swap' };
  return { t: riskOfSwapping(view) < riskOfKeeping(view) ? 'swap' : 'keep' };
}

/** The chance that a player's card is at least this high, going by what they did. */
function atLeast(view: View, seat: number, low: number): number {
  const { card, did } = view.seats[seat]!;
  const { took } = view.you!;
  if (card) return height(card) >= low ? 1 : 0;
  if (took?.seat === seat) return height(took.card) >= low ? 1 : 0;
  // People keep high cards, and only try to be rid of low ones.
  if (did === 'kept') return Math.min(1, (KING + 1 - low) / 8);
  if (did === 'blocked') return Math.max(0, (8 - low) / 7);
  const chance = (KING + 1 - low) / KING;
  // Someone still to go gets a second chance at a better card.
  return did === null ? chance + (1 - chance) * chance : chance;
}

/** Holding a card this high loses only if nobody else has a lower one. */
const risk = (view: View, low: number, seats: number[]): number => seats.reduce((p, seat) => p * atLeast(view, seat, low), 1);

const others = (view: View, but: number): number[] => view.seats.filter((s) => !s.out && s.seat !== view.you!.seat && s.seat !== but).map((s) => s.seat);

const riskOfKeeping = (view: View): number => risk(view, height(view.you!.card!), others(view, -1));

function riskOfSwapping(view: View): number {
  const { card, next, seat } = view.you!;
  const mine = height(card!);
  const pack = next === seat;
  const rest = others(view, next);
  // A king leaves you with the card you have.
  let sum = pack && view.dealerKing === 'life' ? 1 : risk(view, mine, rest);
  for (let got = 1; got < KING; got++) {
    // Whoever you swap with is left with your card, so a better one is all but safe: only the dealer can still lose yours in the pack.
    if (pack || got <= mine) sum += risk(view, got, rest);
  }
  return sum / KING;
}
