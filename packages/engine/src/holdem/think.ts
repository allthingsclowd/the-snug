/**
 * Computer players for Texas Hold'em. They deal the cards they can't see many times over, count how often their own hand
 * comes out on top, and weigh that against what staying in costs. Sharp ones bet their good hands and bluff a little.
 */
import type { BotLevel, Seat } from '../game.ts';
import type { Rng } from '../rng.ts';
import { code, scoreCodes } from './hands.ts';
import type { Move, MoveOffer, View } from './types.ts';

const DEALS: Record<BotLevel, number> = { gentle: 80, sharp: 260 };

/** A quick feel for two cards, for guessing what somebody who has raised might hold. */
function feel(a: number, b: number): number {
  const [hi, lo] = a >> 2 > b >> 2 ? [a >> 2, b >> 2] : [b >> 2, a >> 2];
  if (hi === lo) return 14 + hi * 2;
  return hi + lo / 2 + ((a & 3) === (b & 3) ? 2 : 0) - Math.min(4, hi - lo - 1) / 2;
}

/** The share of the pot this hand would win on average, from the cards `view.you` can see. */
export function chance(view: View, deals: number, rng: Rng): number {
  const you = view.you!;
  const mine = you.hand.map(code);
  const board = view.board.map(code);
  const known = new Set([...mine, ...board, ...view.faceUp.flatMap((h) => h ?? []).map(code)]);
  const loose = Array.from({ length: 52 }, (_, i) => i).filter((c) => !known.has(c));
  const others = view.seats.filter((s) => s.seat !== you.seat && s.cards > 0);
  /** Putting in more than the blind usually means better cards. */
  const keen = (seat: Seat) => view.seats[seat]!.bet > view.blinds[1];
  let share = 0;
  for (let d = 0; d < deals; d++) {
    // Only as much of the pack is shuffled as this deal needs.
    let used = 0;
    const take = (): number => {
      const j = used + rng.below(loose.length - used);
      const c = loose[j]!;
      loose[j] = loose[used]!;
      loose[used++] = c;
      return c;
    };
    const table = [...board];
    while (table.length < 5) table.push(take());
    const me = scoreCodes([...mine, ...table]);
    let level = 1;
    let beaten = false;
    for (const o of others) {
      const up = view.faceUp[o.seat]?.map(code);
      let pair = up ?? [take(), take()];
      if (!up && keen(o.seat)) {
        const again = [take(), take()];
        if (feel(again[0]!, again[1]!) > feel(pair[0]!, pair[1]!)) pair = again;
      }
      const theirs = scoreCodes([...pair, ...table]);
      if (theirs > me) { beaten = true; break; }
      if (theirs === me) level++;
    }
    if (!beaten) share += 1 / level;
  }
  return share / deals;
}

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you;
  if (!you || you.moves.length === 0) throw new Error('No move to choose');
  const raise = you.moves.find((m) => m.t === 'raise') as Extract<MoveOffer, { t: 'raise' }> | undefined;
  const free = you.moves.some((m) => m.t === 'check');
  const stay: Move = free ? { t: 'check' } : { t: 'call' };
  const { owe } = you;
  const others = view.seats.filter((s) => s.seat !== you.seat && s.cards > 0).length;
  const big = view.blinds[1];
  const stack = view.scores[you.seat]!;
  const roll = rng.below(100);

  let win = chance(view, DEALS[level], rng);
  // A gentle player misjudges a hand now and then.
  if (level === 'gentle') win = Math.max(0, Math.min(1, win + (rng.below(21) - 10) / 100));
  /** What an average hand would win here. */
  const fair = 1 / (others + 1);
  const price = owe / (view.pot + owe);

  /** Raise to a share of the pot, rounded to half a big blind so it looks like a person's bet. */
  const raiseBy = (part: number): Move => {
    const half = Math.max(1, big / 2);
    const to = view.level + Math.max(big, Math.round((part * (view.pot + owe)) / half) * half);
    const at = Math.min(raise!.max, Math.max(raise!.min, Math.round(to)));
    // Leaving yourself with next to nothing is the same as going all in.
    return { t: 'raise', to: raise!.max - at < big ? raise!.max : at };
  };

  if (level === 'gentle') {
    if (raise && win > fair + (1 - fair) * 0.55 && roll < 55) return raiseBy(0.4);
    if (free) return stay;
    return win + 0.03 >= price && (win > fair * 0.7 || owe <= big) ? stay : { t: 'fold' };
  }

  // Short of chips before the shared cards: all in with something decent, or wait for the next one.
  if (view.street === 'preflop' && stack + view.seats[you.seat]!.bet <= big * 8 && raise) {
    if (win > fair * 1.35 || (win > 0.5 && others <= 2)) return { t: 'raise', to: raise.max };
  }
  if (raise) {
    const strong = fair + (1 - fair) * 0.45;
    const good = fair + (1 - fair) * 0.24;
    if (win > strong && roll < 85) return raiseBy(roll < 40 ? 1 : 0.66);
    if (win > good && owe <= big && roll < 65) return raiseBy(0.5);
    // A bluff, now and then, when it is cheap and there are few to fool.
    if (free && others <= 2 && view.street !== 'preflop' && roll < 9) return raiseBy(0.5);
  }
  if (free) return stay;
  // A big bet usually means a better hand than the average, so ask for more than the bare price.
  const caution = owe > stack / 3 ? 0.06 : owe > big * 2 ? 0.03 : 0;
  return win > price + caution ? stay : { t: 'fold' };
}
