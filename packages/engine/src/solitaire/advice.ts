/** Hints, and saying truthfully when there is nothing left to do. Both use only cards the player has seen. */
import { RANKS, SUITS, isRed, rankOf, suitOf } from '../cards.ts';
import type { Card } from '../cards.ts';
import { HOME, UNSEEN, safeHome, search, toCard, toNumber } from './search.ts';
import type { Position } from './search.ts';
import type { CardMove, Place, State, View } from './types.ts';

/** Positions looked at before giving up on a deal, and before saying "probably nothing". */
const SOLVE_LIMIT = 400;
const HINT_LIMIT = 3000;

/** True when a way to win was found. False means only that none was found quickly. */
export function solvable(s: State): boolean {
  return search(position(s, true), 'win', SOLVE_LIMIT).path !== null;
}

/** The state as numbers. Unless `all`, face-down cards are blanked out, so nothing worked out from this can give one away. */
function position(s: State, all: boolean): Position {
  return {
    draw: s.draw,
    down: s.columns.map((c) => c.down.map((card) => (all ? toNumber(card) : UNSEEN))),
    up: s.columns.map((c) => c.up.map(toNumber)),
    home: [...s.home],
    talon: [...s.waste, ...[...s.stock].reverse()].map((card) => (all || s.known ? toNumber(card) : UNSEEN)),
    turned: s.waste.length,
  };
}

/** Where a card may go, and the places worth offering when it is tapped. One worthwhile place means no need to ask. */
export function placesFor(view: Pick<View, 'home' | 'columns' | 'you'>, card: Card): { all: Place[]; worth: Place[] } {
  const all = (view.you?.moves ?? []).flatMap((m) => (m.t === 'move' && m.card === card ? [m.to] : []));
  if (all.includes('home') && safeHome(toNumber(card), SUITS.map((s) => view.home[s]))) return { all, worth: ['home'] };
  // One empty column is as good as another.
  const empty = all.filter((to) => to !== 'home' && view.columns[to]!.up.length === 0);
  return { all, worth: all.filter((to) => !empty.includes(to) || to === empty[0]) };
}

type Advice = Pick<NonNullable<View['you']>, 'hint' | 'stuck'>;

export function hint(s: State): Advice {
  const best = progress(s);
  if (best) return { hint: best, stuck: null };
  // Cards still to be seen: use what is there, then turn more, before anything cleverer.
  if (!s.known) return { hint: useful(s) ?? { t: 'turn' }, stuck: null };
  // Everything but the face-down cards is known, so look ahead for the shortest way to turn one up.
  const { path, exhausted } = search(position(s, false), 'next', HINT_LIMIT);
  if (!path) {
    const last = useful(s);
    return { hint: last, stuck: last ? null : exhausted ? 'sure' : 'likely' };
  }
  const first = path[0]!;
  if (first.turns > 0) return { hint: { t: 'turn' }, stuck: null };
  return { hint: { t: 'move', card: toCard(first.card), to: first.to === HOME ? 'home' : first.to }, stuck: null };
}

const rank = (card: Card) => RANKS.indexOf(rankOf(card));
const move = (card: Card, to: CardMove['to']): CardMove => ({ t: 'move', card, to });
const goesHome = (s: State, card: Card | undefined): card is Card => card !== undefined && s.home[SUITS.indexOf(suitOf(card))] === rank(card);
/** The first column this card may go on. */
function landing(s: State, card: Card, from: number | null): number | null {
  const to = s.columns.findIndex((c, i) => {
    if (i === from) return false;
    const on = c.up.at(-1);
    return on === undefined ? rankOf(card) === 'K' : rank(on) === rank(card) + 1 && isRed(suitOf(on)) !== isRed(suitOf(card));
  });
  return to < 0 ? null : to;
}

// Every move below uses up the stock, turns up a card or sends one home, so following hints never goes round in circles.

/** Always worth doing: a card home that nothing could need again, or a hidden card turned up. */
function progress(s: State): CardMove | null {
  const waste = s.waste.at(-1);
  const tops = s.columns.map((c) => c.up.at(-1));

  for (const card of [...tops, waste]) if (goesHome(s, card) && safeHome(toNumber(card), s.home)) return move(card, 'home');

  // Turn up a hidden card, from the column with most of them.
  const deepest = s.columns.map((c, i) => ({ c, i })).filter(({ c }) => c.down.length).sort((a, b) => b.c.down.length - a.c.down.length);
  for (const { c, i } of deepest) {
    if (c.up.length === 1 && goesHome(s, c.up[0])) return move(c.up[0], 'home');
    const to = landing(s, c.up[0]!, i);
    if (to !== null) return move(c.up[0]!, to);
  }

  return null;
}

/** Worth doing while there is nothing better. */
function useful(s: State): CardMove | null {
  const waste = s.waste.at(-1);
  if (waste) {
    const to = landing(s, waste, null);
    if (to !== null) return move(waste, to);
  }
  for (const card of [waste, ...s.columns.map((c) => c.up.at(-1))]) if (goesHome(s, card)) return move(card, 'home');

  // Shift part of a run so that the card under it can go home.
  for (let i = 0; i < s.columns.length; i++) {
    const { up } = s.columns[i]!;
    for (let k = 1; k < up.length; k++) {
      if (!goesHome(s, up[k - 1])) continue;
      const to = landing(s, up[k]!, i);
      if (to !== null) return move(up[k]!, to);
    }
  }
  return null;
}
