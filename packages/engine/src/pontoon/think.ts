/**
 * Computer players for Pontoon. They count the cards nobody has shown, work out how the bank is likely to finish, and
 * pick whatever pays best on average. As the bank, they imagine the hidden cards many times over.
 */
import { fullDeck } from '../cards.ts';
import type { Card } from '../cards.ts';
import type { BotLevel } from '../game.ts';
import type { Rng } from '../rng.ts';
import { low, pays, pips, total } from './rules.ts';
import type { Standing } from './rules.ts';
import type { HandView, Move, MoveOffer, View } from './types.ts';

/** How often each card value, 1 to 10, turns up among the cards this player can't see. */
type Chances = number[];

const unseen = (view: View): Card[] => {
  const seen = new Set(view.hands.flat().flatMap((h) => h.cards));
  return fullDeck().filter((c) => !seen.has(c));
};

const chances = (cards: Card[]): Chances => {
  const out = Array<number>(11).fill(0);
  for (const c of cards) out[pips(c)]! += 1 / cards.length;
  return out;
};

const best = (n: number, ace: boolean): number => (ace && n <= 11 ? n + 10 : n);

/** How the bank finishes if it draws up to 17, as pairs of outcome and likelihood. */
function bankEnds(p: Chances): { end: Standing; chance: number }[] {
  const ends = new Map<string, { end: Standing; chance: number }>();
  const add = (done: Standing['done'], n: number, chance: number) => {
    const key = `${done}${n}`;
    const was = ends.get(key);
    if (was) was.chance += chance;
    else ends.set(key, { end: { done, total: n }, chance });
  };
  const walk = (n: number, ace: boolean, cards: number, chance: number): void => {
    if (chance < 1e-6) return;
    if (n > 21) return add('bust', 22, chance);
    if (cards === 5) return add('trick', 21, chance);
    // With a pontoon the bank would have shown it already, so those deals are left out.
    if (cards === 2 && best(n, ace) === 21) return;
    if (cards >= 2 && best(n, ace) >= 17) return add('stick', best(n, ace), chance);
    for (let v = 1; v <= 10; v++) if (p[v]) walk(n + v, ace || v === 1, cards + 1, chance * p[v]!);
  };
  walk(0, false, 0, 1);
  const all = [...ends.values()];
  const sum = all.reduce((a, e) => a + e.chance, 0);
  return all.map((e) => ({ ...e, chance: e.chance / sum }));
}

/** What each chip staked is worth on average, sticking or taking a card. */
function worth(view: View, p: Chances) {
  const ends = bankEnds(p);
  const settle = (hand: Standing) => ends.reduce((a, e) => a + e.chance * pays(e.end, hand), 0);
  const memo = new Map<string, number>();
  const stick = (n: number, ace: boolean): number => {
    const t = best(n, ace);
    return t < view.config.stickOn ? -Infinity : settle({ done: 'stick', total: t });
  };
  const draw = (n: number, ace: boolean, cards: number): number => {
    if (n >= 21 || cards >= 5) return -Infinity;
    let sum = 0;
    for (let v = 1; v <= 10; v++) if (p[v]) sum += p[v]! * value(n + v, ace || v === 1, cards + 1);
    return sum;
  };
  const value = (n: number, ace: boolean, cards: number): number => {
    if (n > 21) return -1;
    const key = `${n}${ace}${cards}`;
    let v = memo.get(key);
    if (v === undefined) {
      if (cards === 5) v = settle({ done: 'trick', total: 21 });
      else if (cards === 2 && best(n, ace) === 21) v = settle({ done: 'pontoon', total: 21 });
      else v = Math.max(stick(n, ace), draw(n, ace, cards));
      memo.set(key, v);
    }
    return v;
  };
  return { stick, draw, value };
}

export function think(view: View, level: BotLevel, rng: Rng): Move {
  const you = view.you;
  if (!you || you.moves.length === 0) throw new Error('No move to choose');
  const offers = you.moves;
  const offered = <T extends MoveOffer['t']>(t: T) => offers.find((o) => o.t === t) as Extract<MoveOffer, { t: T }> | undefined;
  const hand = view.hands[you.seat]![view.at]!;
  const cards = hand.cards as Card[];
  const hidden = unseen(view);

  const stake = offered('stake') as { min: number; max: number } | undefined;
  if (stake) {
    if (level === 'gentle') return { t: 'stake', amount: stake.min + 1 + rng.below(4) };
    // Now and then a sharp player stakes at random, so the stake doesn't give the card away.
    if (rng.below(6) === 0) return { t: 'stake', amount: stake.min + rng.below(stake.max - stake.min + 1) };
    const good = worth(view, chances(hidden)).draw(low(cards), pips(cards[0]!) === 1, 1);
    return { t: 'stake', amount: good > 0 ? stake.max : good > -0.12 ? 3 : stake.min };
  }
  if (offers.length === 1 && offers[0]!.t === 'stick') return { t: 'stick' };
  if (view.phase === 'bank') return { t: bankTwists(view, cards, hidden, level, rng) ? 'twist' : 'stick' };

  const { stick, draw, value } = worth(view, chances(hidden));
  const n = low(cards);
  const ace = cards.some((c) => pips(c) === 1);
  const now = offered('stick') ? stick(n, ace) : -Infinity;
  const more = offered('twist') ? draw(n, ace, cards.length) : -Infinity;
  const buy = offered('buy') as { min: number; max: number } | undefined;

  // A gentle player goes by feel: stick on seventeen, and buy a card only on a small total.
  if (level === 'gentle' && rng.below(3) > 0) {
    if (offered('stick') && total(cards) >= 17) return { t: 'stick' };
    return buy && n <= 11 && rng.below(2) === 0 ? { t: 'buy', amount: buy.min } : { t: 'twist' };
  }

  const options: { move: Move; gain: number }[] = [];
  if (offered('stick')) options.push({ move: { t: 'stick' }, gain: hand.stake * now });
  if (offered('twist')) options.push({ move: { t: 'twist' }, gain: hand.stake * more });
  if (buy) options.push({ move: { t: 'buy', amount: buy.max }, gain: (hand.stake + buy.max) * more });
  if (offered('split')) {
    const p = chances(hidden);
    const one = pips(cards[0]!);
    let each = 0;
    for (let v = 1; v <= 10; v++) if (p[v]) each += p[v]! * value(one + v, one === 1 || v === 1, 2);
    options.push({ move: { t: 'split' }, gain: 2 * hand.first * each });
  }
  return options.reduce((a, b) => (b.gain > a.gain ? b : a)).move;
}

/** Should the bank take another card? */
function bankTwists(view: View, cards: Card[], hidden: Card[], level: BotLevel, rng: Rng): boolean {
  if (level === 'gentle') return total(cards) < 17;
  const live = view.hands.flatMap((hs, seat) => (seat === view.bank ? [] : hs.filter((h) => h.done !== 'bust')));
  const stay: Standing = { done: 'stick', total: total(cards) };
  let gain = 0;
  for (let i = 0; i < 300; i++) {
    const pool = [...hidden];
    const take = () => pool.splice(rng.below(pool.length), 1)[0]!;
    const theirs = live.map((h) => ({ stake: h.stake, end: imagine(view, h, pool, rng) }));
    const mine = [...cards, take()];
    while (low(mine) <= 21 && mine.length < 5 && total(mine) < 16) mine.push(take());
    const end: Standing = { done: low(mine) > 21 ? 'bust' : mine.length === 5 ? 'trick' : 'stick', total: total(mine) };
    for (const h of theirs) gain += h.stake * (pays(stay, h.end) - pays(end, h.end));
  }
  return gain > 0;
}

/** A likely finish for a hand whose face-down cards the bank can't see. */
function imagine(view: View, hand: HandView, pool: Card[], rng: Rng): Standing {
  if (hand.done === 'pontoon' || hand.done === 'trick') return { done: hand.done, total: 21 };
  const known = hand.cards.filter((c) => c !== null);
  const need = hand.cards.length - known.length;
  for (let tries = 0; ; tries++) {
    const guess = Array.from({ length: need }, () => pool[rng.below(pool.length)]!);
    const all = [...known, ...guess];
    const t = total(all);
    const fits = new Set(guess).size === need && low(all) <= 21 && t >= view.config.stickOn && !(all.length === 2 && t === 21);
    if (fits) {
      for (const c of guess) pool.splice(pool.indexOf(c), 1);
      return { done: 'stick', total: t };
    }
    if (tries > 60) return { done: 'stick', total: 18 };
  }
}
