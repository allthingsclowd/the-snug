/** Sets and runs, and the best way to arrange a hand into them. Shared by Rummy and Gin Rummy. */
import { RANKS, SUITS, rankOf, suitOf } from '../cards.ts';
import type { Card } from '../cards.ts';

/** `low`: an ace goes only below a two and counts one. `both`: it may sit above a king too, and counts fifteen. */
export type Aces = 'low' | 'both';
export type MeldKind = 'set' | 'run';

/** An ace is 1 and a king 13. */
export const rankNo = (card: Card): number => RANKS.indexOf(rankOf(card)) + 1;
export const pointsOf = (card: Card, aces: Aces = 'low'): number => {
  const n = rankNo(card);
  return n === 1 ? (aces === 'both' ? 15 : 1) : Math.min(n, 10);
};
export const sumOf = (cards: readonly Card[], aces: Aces = 'low'): number => cards.reduce((n, c) => n + pointsOf(c, aces), 0);

export const bySuit = (a: Card, b: Card): number => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || rankNo(a) - rankNo(b);
export const byRank = (a: Card, b: Card): number => rankNo(a) - rankNo(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b));

export const kindOf = (meld: readonly Card[]): MeldKind => (rankOf(meld[0]!) === rankOf(meld[1]!) ? 'set' : 'run');

/** Every set and run that can be made from these cards, each in order, low card first. */
export function meldsIn(cards: readonly Card[], aces: Aces = 'low'): Card[][] {
  const out: Card[][] = [];
  for (const rank of RANKS) {
    const same = cards.filter((c) => rankOf(c) === rank).sort(bySuit);
    if (same.length === 4) out.push(same, ...same.map((c) => same.filter((d) => d !== c)));
    else if (same.length === 3) out.push(same);
  }
  for (const suit of SUITS) {
    const at: (Card | undefined)[] = [];
    for (const c of cards) {
      if (suitOf(c) !== suit) continue;
      at[rankNo(c)] = c;
      if (rankNo(c) === 1 && aces === 'both') at[14] = c;
    }
    for (let from = 1; from <= 12; from++) {
      const run: Card[] = [];
      for (let n = from; n <= 14 && at[n] && run.length < 13; n++) {
        run.push(at[n]!);
        if (run.length >= 3) out.push([...run]);
      }
    }
  }
  return out;
}

export interface Arrangement { melds: Card[][]; dead: Card[]; points: number }

/** The arrangement that leaves the fewest points outside sets and runs. */
export function arrange(cards: readonly Card[], aces: Aces = 'low'): Arrangement {
  const melds = meldsIn(cards, aces).map((m) => ({
    cards: m,
    mask: m.reduce((bits, c) => bits | (1 << cards.indexOf(c)), 0),
    // One long run looks better than two short ones, so each extra meld costs a hair.
    worth: sumOf(m, aces) * 100 - 1,
  }));
  let best = { worth: 0, picked: [] as Card[][] };
  const search = (from: number, used: number, worth: number, picked: Card[][]) => {
    if (worth > best.worth) best = { worth, picked: [...picked] };
    for (let i = from; i < melds.length; i++) {
      const m = melds[i]!;
      if (used & m.mask) continue;
      picked.push(m.cards);
      search(i + 1, used | m.mask, worth + m.worth, picked);
      picked.pop();
    }
  };
  search(0, 0, 0, []);
  const melded = new Set(best.picked.flat());
  const dead = cards.filter((c) => !melded.has(c)).sort(bySuit);
  return { melds: best.picked, dead, points: sumOf(dead, aces) };
}

/** The meld with this card added, or null if it doesn't fit. */
export function extend(meld: readonly Card[], card: Card, aces: Aces = 'low'): Card[] | null {
  if (kindOf(meld) === 'set') {
    return rankOf(card) === rankOf(meld[0]!) && !meld.includes(card) ? [...meld, card].sort(bySuit) : null;
  }
  if (suitOf(card) !== suitOf(meld[0]!) || meld.includes(card)) return null;
  const n = rankNo(card);
  const first = rankNo(meld[0]!);
  const last = rankNo(meld.at(-1)!);
  if (n === first - 1) return [card, ...meld];
  // An ace at the top end of a run is the end of it.
  if (last !== 1 && (n === last + 1 || (n === 1 && last === 13 && aces === 'both'))) return [...meld, card];
  return null;
}

export interface LaidOff { melds: Card[][]; dead: Card[]; points: number; onto: { card: Card; meld: number }[]; table: Card[][] }

/** Puts whatever fits onto the other player's melds. A card that fits a run goes there first, as more may follow it. */
function layOff(dead: readonly Card[], table: readonly (readonly Card[])[]): Pick<LaidOff, 'dead' | 'onto' | 'table'> {
  const left = [...dead];
  const grown = table.map((m) => [...m]);
  const onto: LaidOff['onto'] = [];
  const order = grown.map((_, i) => i).sort((a, b) => Number(kindOf(grown[a]!) === 'set') - Number(kindOf(grown[b]!) === 'set'));
  for (let again = true; again;) {
    again = false;
    for (const card of [...left]) {
      for (const i of order) {
        const bigger = extend(grown[i]!, card);
        if (!bigger) continue;
        grown[i] = bigger;
        onto.push({ card, meld: i });
        left.splice(left.indexOf(card), 1);
        again = true;
        break;
      }
    }
  }
  return { dead: left.sort(bySuit), onto, table: grown };
}

/** The best a hand can do against melds already on the table: its own melds, then laying off, even if that breaks one up. */
export function bestDefence(hand: readonly Card[], table: readonly (readonly Card[])[]): LaidOff {
  const melds = meldsIn(hand);
  let best: LaidOff | null = null;
  const search = (from: number, picked: Card[][]) => {
    const melded = new Set(picked.flat());
    const rest = layOff(hand.filter((c) => !melded.has(c)), table);
    const points = sumOf(rest.dead);
    // On a tie, keep your own melds whole and lay off less.
    if (!best || points < best.points || (points === best.points && rest.onto.length < best.onto.length)
      || (points === best.points && rest.onto.length === best.onto.length && picked.length < best.melds.length)) best = { ...rest, points, melds: [...picked] };
    for (let i = from; i < melds.length; i++) {
      if (melds[i]!.some((c) => melded.has(c))) continue;
      picked.push(melds[i]!);
      search(i + 1, picked);
      picked.pop();
    }
  };
  search(0, []);
  return best!;
}
