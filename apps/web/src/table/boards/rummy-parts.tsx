/** What the two rummy tables share: the sorted hand, the pack and pile, and sets and runs that shrink to fit. */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { CSSProperties, ReactNode } from 'react';
import { rankName, rankOf, rummy, suitName, suitOf } from '@snug/engine';
import type { Card } from '@snug/engine';
import { CardBack, CardButton, CardFace, spoken } from '../../ui/cards.tsx';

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

/** One row, or two that break between melds where they can. */
function rowsOf(groups: Group[]): Group[][] {
  const all = groups.reduce((n, g) => n + g.cards.length, 0);
  if (all <= 8) return [groups];
  // Where to break: as near the middle as possible, and only inside a meld when it is a very long one.
  let best = { at: Math.ceil(all / 2), cost: Infinity };
  for (let at = Math.max(1, all - 7); at <= Math.min(7, all - 1); at++) {
    let seen = 0;
    let splits = false;
    for (const g of groups) {
      if (g.meld && at > seen && at < seen + g.cards.length) splits = true;
      seen += g.cards.length;
    }
    const cost = Math.abs(at - all / 2) + (splits ? 10 : 0);
    if (cost < best.cost) best = { at, cost };
  }
  const rows: Group[][] = [[], []];
  let seen = 0;
  for (const g of groups) {
    const cut = Math.max(0, Math.min(g.cards.length, best.at - seen));
    if (cut) rows[0]!.push({ ...g, cards: g.cards.slice(0, cut) });
    if (cut < g.cards.length) rows[1]!.push({ ...g, cards: g.cards.slice(cut) });
    seen += g.cards.length;
  }
  return rows;
}

export function RummyHand({ hand, melds, drawn, selected, onTap }: {
  hand: Card[]; melds: Card[][]; drawn: Card | null; selected: Card[]; onTap: (card: Card) => void;
}) {
  const how = useSort();
  const inMeld = new Set(melds.flat());
  const loose = hand.filter((c) => !inMeld.has(c)).sort(how === 'suit' ? bySuit : byRank);
  const rows = rowsOf([...melds.map((cards) => ({ cards, meld: true })), ...(loose.length ? [{ cards: loose, meld: false }] : [])]);
  const most = Math.max(5, ...rows.map((r) => r.reduce((n, g) => n + g.cards.length, 0)));
  const gaps = Math.max(1, ...rows.map((r) => r.length));
  return (
    <div className="rk-hand" style={{ '--n': most, '--gaps': gaps } as CSSProperties}>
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
  const w = size.w ? fitWidth(groups.map((g) => ({ cards: g.cards.length, least: (g.caption?.length ?? 0) * 9 })), size.w - 6, size.h - 6, captions, most) : 0;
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
