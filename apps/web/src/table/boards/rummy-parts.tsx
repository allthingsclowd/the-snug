/** What the two rummy tables share: the sorted hand, the pack and pile, and sets and runs that shrink to fit. */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { CSSProperties, ReactNode } from 'react';
import { rankName, rankOf, rummy, suitName, suitOf } from '@snug/engine';
import type { Card } from '@snug/engine';
import { CardBack, CardButton, CardFace, spoken } from '../../ui/cards.tsx';
import { useSideways } from '../sideways.ts';

const { bySuit, byRank, kindOf } = rummy;

// ---------- Sorting: remembered on this phone, and shared by the button and the hand ----------

type Sort = 'suit' | 'rank';
const KEY = 'snug-rummy-sort';
const listeners = new Set<() => void>();
let sort: Sort | null = null;
function readSort(): Sort {
  if (sort) return sort;
  try { sort = localStorage.getItem(KEY) === 'rank' ? 'rank' : 'suit'; } catch { sort = 'suit'; }
  return sort;
}
function flipSort(): void {
  sort = readSort() === 'suit' ? 'rank' : 'suit';
  try { localStorage.setItem(KEY, sort); } catch { /* It lasts until the page closes. */ }
  for (const l of listeners) l();
}
const useSort = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, readSort);

export function SortButton() {
  const now = useSort();
  return <button type="button" className="rk-sort" onClick={flipSort}>{now === 'suit' ? 'Sort by number' : 'Sort by suit'}</button>;
}

// ---------- Words for buttons ----------

const label = (card: Card) => { const r = rankOf(card); return /^\d+$/.test(r) ? r : rankName(r); };
const plural = (card: Card) => (rankOf(card) === '6' ? 'sixes' : `${rankName(rankOf(card))}s`);
/** "5, 6, 7 of hearts", "three kings". */
export function meldShort(cards: readonly Card[]): string {
  if (kindOf(cards) === 'set') return `${cards.length === 4 ? 'four' : 'three'} ${plural(cards[0]!)}`;
  const suit = suitName(suitOf(cards[0]!));
  return cards.length > 4 ? `${label(cards[0]!)} to ${label(cards.at(-1)!)} of ${suit}` : `${cards.map(label).join(', ')} of ${suit}`;
}
/** "the kings", "the run"; or "the run from 5 to 7" when a card would fit two of them. */
export function meldThere(cards: readonly Card[], which: boolean): string {
  if (kindOf(cards) === 'set') return `the ${plural(cards[0]!)}`;
  return which ? `the run from ${label(cards[0]!)} to ${label(cards.at(-1)!)}` : 'the run';
}
/** "10 + 4 + 2 = 16". */
export const sumWords = (cards: readonly Card[], points: number, aces: rummy.Aces = 'low'): string => {
  const each = cards.map((c) => rummy.pointsOf(c, aces)).sort((a, b) => b - a);
  return each.length > 1 ? `${each.join(' + ')} = ${points}` : String(points);
};

// ---------- Your hand ----------

interface Group { cards: Card[]; meld: boolean }

/** As few rows as hold them with no more than `most` in each, as even as can be, breaking between melds where they can. */
function rowsOf(groups: Group[], most: number): Group[][] {
  const all = groups.reduce((n, g) => n + g.cards.length, 0);
  const count = Math.ceil(all / most);
  if (count <= 1) return [groups];
  /** Places where a row would end inside a meld. */
  const inside = new Set<number>();
  let seen = 0;
  for (const g of groups) {
    if (g.meld) for (let i = 1; i < g.cards.length; i++) inside.add(seen + i);
    seen += g.cards.length;
  }
  /** The best places to break what is left into this many rows, and what that costs. */
  const breaks = (from: number, rows: number): { at: number[]; cost: number } => {
    const long = (n: number) => (n - all / count) ** 2;
    if (rows === 1) return { at: [], cost: all - from > most ? Infinity : long(all - from) };
    let best = { at: [] as number[], cost: Infinity };
    for (let at = from + 1; at <= Math.min(from + most, all - 1); at++) {
      const rest = breaks(at, rows - 1);
      const cost = long(at - from) + (inside.has(at) ? 100 : 0) + rest.cost;
      if (cost < best.cost) best = { at: [at, ...rest.at], cost };
    }
    return best;
  };
  const ends = [0, ...breaks(0, count).at, all];
  return ends.slice(1).map((end, i) => {
    let start = 0;
    return groups.flatMap((g) => {
      const cards = g.cards.slice(Math.max(0, ends[i]! - start), Math.max(0, end - start));
      start += g.cards.length;
      return cards.length ? [{ ...g, cards }] : [];
    });
  });
}

export function RummyHand({ hand, melds, drawn, selected, onTap }: {
  hand: Card[]; melds: Card[][]; drawn: Card | null; selected: Card[]; onTap: (card: Card) => void;
}) {
  const how = useSort();
  const sideways = useSideways();
  const inMeld = new Set(melds.flat());
  const loose = hand.filter((c) => !inMeld.has(c)).sort(how === 'suit' ? bySuit : byRank);
  const rows = rowsOf(
    [...melds.map((cards) => ({ cards, meld: true })), ...(loose.length ? [{ cards: loose, meld: false }] : [])],
    sideways ? 4 : hand.length > 8 ? 7 : 8,
  );
  const most = Math.max(sideways ? 3 : 5, ...rows.map((r) => r.reduce((n, g) => n + g.cards.length, 0)));
  const gaps = Math.max(1, ...rows.map((r) => r.length));
  return (
    <div className="rk-hand" style={{ '--n': most, '--gaps': gaps, '--rows': rows.length } as CSSProperties}>
      {rows.map((row, i) => (
        <div className="rk-row" key={i}>
          {row.map((g) => {
            const kind = g.meld ? (g.cards.length > 1 && kindOf(g.cards) === 'set' ? 'Set' : 'Run') : null;
            return (
              <div key={g.cards[0]} className={`rk-group${g.meld ? ' meld' : ''}`} role="group" aria-label={kind ? `A ${kind.toLowerCase()} in your hand` : 'Your other cards'}>
                {kind && <span className={`rk-tab${g.cards[0] === drawn ? ' right' : ''}`} aria-hidden="true">{kind}</span>}
                {g.cards.map((card) => (
                  <span key={card} className="rk-slot">
                    {card === drawn && <span className="rk-tab new">New<span className="sr-only">: </span></span>}
                    <CardButton card={card} selected={selected.includes(card)} onClick={() => onTap(card)} />
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ---------- The pack and the pile ----------

export function Piles({ pack, top, side, about, onPack, onPile }: {
  pack: number; top: Card | null; side?: boolean; onPack?: (() => void) | undefined; onPile?: (() => void) | undefined;
  /** Which of the two the bubble talks about. */
  about?: 'pack' | 'pile' | null | undefined;
}) {
  const [aboutPack, aboutPile] = [about === 'pack' || undefined, about === 'pile' || undefined];
  const face = top ? <CardFace key={top} card={top} /> : <span className="card rk-empty" />;
  return (
    <div className={`rk-piles${side ? ' side' : ''}`}>
      {onPack
        ? <button type="button" className="rk-pile go" data-about={aboutPack} aria-label={`Take from the pack, ${pack} left`} onClick={onPack}><CardBack /><span className="rk-cap">{side ? pack : `Pack: ${pack}`}</span></button>
        : <div className="rk-pile" data-about={aboutPack}>{pack ? <CardBack /> : <span className="card rk-empty" />}<span className="rk-cap"><span className={side ? 'sr-only' : undefined}>Pack: </span>{pack}</span></div>}
      {onPile && top
        ? <button type="button" className="rk-pile go" data-about={aboutPile} aria-label={`Take the ${spoken(top)} from the pile`} onClick={onPile}>{face}{!side && <span className="rk-cap">Pile</span>}</button>
        : <div className="rk-pile" data-about={aboutPile}>{face}{!side && <span className="rk-cap">Pile</span>}</div>}
    </div>
  );
}

// ---------- Sets and runs that shrink to the space there is ----------

export interface SpreadGroup {
  key: string | number;
  cards: Card[];
  /** For screen readers: "Run put down by Mary". */
  label: string;
  /** A word or two above the cards. */
  caption?: string;
  /** Cards to point out, such as the ones just added: what the bubble talks about. */
  marked?: Card[];
  loose?: boolean;
}

const GAP = 10;
const LINE = 6;
const CAPTION = 20;
/** With more room across than a phone held upright has, sets and runs may be bigger. */
const WIDE = 480;
/** Enough of each covered card to read its number and suit. */
const stepOf = (w: number) => Math.max(18, Math.round(w * 0.5));
const heightOf = (w: number) => Math.round(w * (w < 40 ? 1.25 : 1.42));
const widthOf = (w: number, n: number) => w + (n - 1) * stepOf(w);

/** The biggest card width at which every group fits, wrapping onto as many lines as it takes. */
export function fitWidth(sizes: { cards: number; least: number }[], width: number, height: number, caption: boolean, most: number): number {
  for (let w = most; w > 24; w--) {
    let lines = 1;
    let x = 0;
    for (const { cards, least } of sizes) {
      const need = Math.max(least, widthOf(w, cards));
      if (need > width) { lines = Infinity; break; }
      if (x && x + GAP + need > width) { lines++; x = need; } else x += (x ? GAP : 0) + need;
    }
    if (lines * (heightOf(w) + (caption ? CAPTION : 0)) + (lines - 1) * LINE <= height) return w;
  }
  return 24;
}

export function Spread({ groups, most = 76, children }: { groups: SpreadGroup[]; most?: number; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    // At once, so the cards never spend a frame at the size that suited the last step.
    const watch = new ResizeObserver(() => flushSync(read));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const captions = groups.some((g) => g.caption);
  // Six spare pixels each way leave room for the gold edge round a marked card.
  const w = size.w ? fitWidth(groups.map((g) => ({ cards: g.cards.length, least: (g.caption?.length ?? 0) * 9 })), size.w - 6, size.h - 6, captions, size.w > WIDE ? most * 1.5 : most) : 0;
  return (
    <div className="rk-spread" ref={box}>
      {w > 0 && (
        <div className="rk-spread-in" style={{ '--rk': `${w}px`, '--step': `${stepOf(w)}px`, '--high': `${heightOf(w)}px`, gap: `${LINE}px ${GAP}px` } as CSSProperties}>
          {groups.map((g) => (
            <div key={g.key} className={`rk-meld${g.loose ? ' loose' : ''}`} role="group" aria-label={g.label}>
              {captions && <span className="rk-cap">{g.caption ?? ''}</span>}
              <div className="rk-fan">{g.cards.map((c) => <span key={c} className={g.marked?.includes(c) ? 'marked' : undefined} data-about={g.marked?.includes(c) || undefined}><CardFace card={c} /></span>)}</div>
            </div>
          ))}
          {children}
        </div>
      )}
    </div>
  );
}
