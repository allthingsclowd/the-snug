/**
 * Looks ahead in Solitaire. Used twice: to check that a fresh deal can be won, and to tell a player truthfully
 * whether anything useful is left. Cards are numbers here (suit * 13 + rank) so that it is quick; -1 is a card
 * nobody has seen, which can never be moved because the search ends as soon as one is turned up.
 */
import { RANKS, SUITS, rankOf, suitOf } from '../cards.ts';
import type { Card } from '../cards.ts';

export const HOME = 7;
export const UNSEEN = -1;

export interface Position {
  draw: 1 | 3;
  down: number[][];
  up: number[][];
  home: number[];
  /** Stock and waste together, in the order they are turned. The first `turned` of them are in the waste. */
  talon: number[];
  turned: number;
}
/** One card moved, after turning the stock `turns` times. */
export interface SearchStep { card: number; to: number; turns: number }

export const toNumber = (card: Card): number => SUITS.indexOf(suitOf(card)) * 13 + RANKS.indexOf(rankOf(card));
export const toCard = (n: number): Card => `${RANKS[n % 13]!}${SUITS[Math.floor(n / 13)]!}` as Card;
const red = (card: number) => card >= 13 && card < 39;
/** May `card` be laid on `on` in a column? */
const fits = (card: number, on: number) => on % 13 === (card % 13) + 1 && red(card) !== red(on);

/** No card still in play could ever need this one to land on, so putting it home costs nothing. */
export function safeHome(card: number, home: number[]): boolean {
  const rank = card % 13;
  if (rank < 2) return true;
  const other = red(card) ? [0, 3] : [1, 2];
  return other.every((suit) => home[suit]! >= rank);
}

/** The next place in the stock after one turn. */
const turnOnce = (p: Position, turned: number) => (turned >= p.talon.length ? 0 : Math.min(turned + p.draw, p.talon.length));

/** Every card that turning the stock can bring into play, soonest first. */
function reachable(p: Position): { at: number; turns: number }[] {
  const out: { at: number; turns: number }[] = [];
  const seen = new Set<number>();
  let turned = p.turned;
  for (let turns = 0; turns <= 2 * p.talon.length + 2 && !seen.has(turned); turns++) {
    seen.add(turned);
    if (turned > 0) out.push({ at: turned - 1, turns });
    turned = turnOnce(p, turned);
  }
  return out;
}

/** `every` lists all legal moves; without it, only those worth trying when looking for a win. */
function steps(p: Position, every: boolean): SearchStep[] {
  const out: SearchStep[] = [];
  const isNext = (card: number) => p.home[Math.floor(card / 13)] === card % 13;

  for (let c = 0; c < 7; c++) {
    const top = p.up[c]!.at(-1);
    if (top !== undefined && isNext(top)) {
      const step = { card: top, to: HOME, turns: 0 };
      if (safeHome(top, p.home)) return [step];
      out.push(step);
    }
  }
  for (let c = 0; c < 7; c++) {
    const up = p.up[c]!;
    for (let i = 0; i < up.length; i++) {
      const card = up[i]!;
      // Part of a run is worth moving only to let the card under it go home.
      if (i > 0 && !every && !isNext(up[i - 1]!)) continue;
      let emptyTried = false;
      for (let d = 0; d < 7; d++) {
        if (d === c) continue;
        const on = p.up[d]!.at(-1);
        if (on === undefined) {
          if (card % 13 !== 12 || emptyTried || (i === 0 && !p.down[c]!.length)) continue;
          emptyTried = true;
          out.push({ card, to: d, turns: 0 });
        } else if (fits(card, on)) out.push({ card, to: d, turns: 0 });
      }
    }
  }
  for (const { at, turns } of reachable(p)) {
    const card = p.talon[at]!;
    if (card === UNSEEN) continue;
    if (isNext(card)) out.push({ card, to: HOME, turns });
    let emptyTried = false;
    for (let d = 0; d < 7; d++) {
      const on = p.up[d]!.at(-1);
      if (on === undefined) {
        if (card % 13 !== 12 || emptyTried) continue;
        emptyTried = true;
        out.push({ card, to: d, turns });
      } else if (fits(card, on)) out.push({ card, to: d, turns });
    }
  }
  if (every) {
    for (let suit = 0; suit < 4; suit++) {
      if (p.home[suit]! < 2) continue;
      const card = suit * 13 + p.home[suit]! - 1;
      for (let d = 0; d < 7; d++) {
        const on = p.up[d]!.at(-1);
        if (on !== undefined && fits(card, on)) out.push({ card, to: d, turns: 0 });
      }
    }
  }
  return out;
}

function after(p: Position, step: SearchStep): Position {
  const next: Position = { draw: p.draw, down: p.down.slice(), up: p.up.slice(), home: p.home.slice(), talon: p.talon, turned: p.turned };
  const { card, to } = step;
  let moving = [card];
  const from = p.up.findIndex((up) => up.includes(card));
  if (from >= 0) {
    const up = p.up[from]!;
    const i = up.indexOf(card);
    moving = up.slice(i);
    next.up[from] = up.slice(0, i);
    if (i === 0 && p.down[from]!.length) {
      next.up[from] = [p.down[from]!.at(-1)!];
      next.down[from] = p.down[from]!.slice(0, -1);
    }
  } else {
    const at = p.talon.indexOf(card);
    if (at >= 0) {
      next.talon = p.talon.filter((c) => c !== card);
      next.turned = at;
    } else next.home[Math.floor(card / 13)]!--;
  }
  if (to === HOME) next.home[Math.floor(card / 13)]!++;
  else next.up[to] = [...next.up[to]!, ...moving];
  return next;
}

const count = (piles: number[][]) => piles.reduce((n, pile) => n + pile.length, 0);

/** Which positions are the same for our purposes. */
function key(p: Position): string {
  let s = '';
  for (let c = 0; c < 7; c++) s += `${p.down[c]!.length}${String.fromCharCode(...p.up[c]!.map((n) => n + 65))}|`;
  // Turning one at a time brings up every card from anywhere, so where the stock stands makes no odds.
  if (p.draw === 3 && p.turned % 3 !== 0 && p.turned < p.talon.length) s += p.turned;
  return s + p.home.join();
}

/**
 * `win` hunts for a way to put every card home, most promising position first.
 * `next` hunts for the shortest way to turn up another face-down card (or, with none left, to win).
 * `path` is null when none was found, and `exhausted` says that there truly is none.
 */
export function search(start: Position, goal: 'win' | 'next', limit: number): { path: SearchStep[] | null; exhausted: boolean; looked: number } {
  interface Node { p: Position; from: Node | null; step: SearchStep | null }
  const hidden = count(start.down);
  const win = goal === 'win' || hidden === 0;
  const every = goal === 'next';
  const homeOf = (p: Position) => p.home.reduce((a, b) => a + b, 0);
  const done = (p: Position) => (win ? homeOf(p) === 52 : count(p.down) < hidden);
  // Lower is better. Turning up hidden cards matters most, then using up the stock.
  const score = (p: Position) => (goal === 'next' && !win ? 0 : 5 * count(p.down) + 2 * p.talon.length + 52 - homeOf(p));

  const queues: Node[][] = [];
  const heads: number[] = [];
  let lowest = 0;
  const push = (n: Node) => {
    const s = score(n.p);
    (queues[s] ??= []).push(n);
    if (s < lowest) lowest = s;
  };
  const pop = (): Node | null => {
    for (; lowest < queues.length; lowest++) {
      const q = queues[lowest];
      if (!q) continue;
      if (every) {
        const head = heads[lowest] ?? 0;
        if (head < q.length) { heads[lowest] = head + 1; return q[head]!; }
      } else if (q.length) return q.pop()!;
    }
    return null;
  };

  const seen = new Set([key(start)]);
  push({ p: start, from: null, step: null });
  let looked = 0;
  for (let node = pop(); node; node = pop()) {
    if (++looked > limit) return { path: null, exhausted: false, looked };
    // Backwards, because the last in is the first out when hunting for a win.
    const list = steps(node.p, every);
    if (!every) list.reverse();
    for (const step of list) {
      const p = after(node.p, step);
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const next: Node = { p, from: node, step };
      if (done(p)) {
        const path: SearchStep[] = [];
        for (let n: Node | null = next; n?.step; n = n.from) path.unshift(n.step);
        return { path, exhausted: false, looked };
      }
      push(next);
    }
  }
  return { path: null, exhausted: true, looked };
}
