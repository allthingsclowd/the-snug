/**
 * Solitaire. Tap a card and it goes where it can; when there's a choice, the places light up. Undo makes that safe.
 * The cards are in the middle of the felt and the buttons are below it, so what is picked lives in a small store here.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { SUITS, solitaire as sol, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';
import { CardBack, CardFace, SuitIcon, spoken, suitWords, the } from '../../ui/cards.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import type { Board, BoardProps } from '../board.ts';
import { tally } from './solitaire-tally.ts';

type View = sol.View;
type Move = sol.Move;
type Place = sol.Place;
type Props = BoardProps<View, Move>;

// ---------- Taps, and what is picked ----------

type Tap = { t: 'card'; card: Card } | { t: 'place'; card: Card; to: Place } | { t: 'turn' | 'undo' | 'hint' | 'finish' };
interface Ui {
  /** Taps not yet acted on: a quick player can be ahead of the screen, and none may be lost. */
  taps: Tap[];
  /** The rest belongs to one position, and means nothing once the cards have moved. */
  at: View | null;
  picked: Card | null;
  hint: NonNullable<View['you']>['hint'];
  note: string | null;
}
const EMPTY: Ui = { taps: [], at: null, picked: null, hint: null, note: null };
let ui = EMPTY;
/** The last tap on a card. Any other button in between starts afresh. */
let last = { x: 0, y: 0, at: -Infinity };
const listeners = new Set<() => void>();
const change = (next: Partial<Ui>) => {
  ui = { ...ui, ...next };
  for (const l of listeners) l();
};
const tap = (t: Tap) => {
  if (t.t !== 'card' && t.t !== 'place') last.at = -Infinity;
  change({ taps: [...ui.taps, t] });
};
const useUi = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => ui);
/** What is picked, hinted or said, if it is still about these cards. */
const uiFor = (u: Ui, view: View): Ui => (u.at === view ? u : { ...EMPTY, taps: u.taps });

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const topOf = (view: View, to: Place): Card | undefined => (to === 'home' ? undefined : view.columns[to]!.up.at(-1));
const onto = (view: View, to: Place): string => {
  const top = topOf(view, to);
  return top ? `on ${the(top)}` : 'in the empty space';
};

/** Acts on one tap: either a move to send, or something to show. */
function act(t: Tap, view: View, now: Ui): Move | Partial<Ui> {
  const you = view.you!;
  const can = (kind: Move['t']) => you.moves.some((m) => m.t === kind);
  switch (t.t) {
    case 'turn':
      return can('turn') ? { t: 'turn' } : { note: 'There are no cards left to turn.' };
    case 'undo':
    case 'finish':
      return can(t.t) ? { t: t.t } : {};
    case 'hint': {
      const { hint } = you;
      if (can('finish')) return { note: 'You’ve done it. The rest can go home by itself.' };
      if (!hint) return {};
      if (hint.t === 'turn') return { hint, note: view.stock ? `Try turning ${view.draw === 1 ? 'a card' : 'more cards'} from the pack.` : 'Try going through the pack again.' };
      return { hint, note: hint.to === 'home' ? `Try sending ${the(hint.card)} home.` : `Try ${the(hint.card)} ${onto(view, hint.to)}.` };
    }
    case 'place':
      return you.moves.some((m) => m.t === 'move' && m.card === t.card && m.to === t.to) ? { t: 'move', card: t.card, to: t.to } : {};
    case 'card': {
      if (now.picked === t.card) return { picked: null, hint: null, note: null };
      const { worth } = sol.placesFor(view, t.card);
      if (!worth.length) return { picked: null, hint: null, note: `${cap(the(t.card))} can’t go anywhere just now.` };
      // A card that is already home comes down only when asked twice.
      const atHome = !view.waste.includes(t.card) && !view.columns.some((c) => c.up.includes(t.card));
      if (worth.length === 1 && !atHome) return { t: 'move', card: t.card, to: worth[0]! };
      return { picked: t.card, hint: null, note: worth.length === 1 ? `Bring ${the(t.card)} back down? Tap the lit place.` : `Where should ${the(t.card)} go? Tap a lit place.` };
    }
  }
}

// ---------- The cards ----------

/** A quick second tap on the same spot is a double tap by habit, not a move for whatever card is there now. */
const QUICK = 250;
function doubled(e: MouseEvent): boolean {
  const again = e.detail > 0 && e.timeStamp - last.at < QUICK && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 20;
  last = { x: e.clientX, y: e.clientY, at: e.timeStamp };
  return again;
}

/** Cards slide from where they were to where they are, so the eye can follow. */
function useSlide(view: View) {
  const root = useRef<HTMLDivElement>(null);
  const before = useRef<{ deal: number; at: Map<string, DOMRect> } | null>(null);
  useLayoutEffect(() => {
    const at = new Map<string, DOMRect>();
    const cards = [...root.current!.querySelectorAll<HTMLElement>('[data-card]')];
    for (const el of cards) at.set(el.dataset.card!, el.getBoundingClientRect());
    const old = before.current;
    before.current = { deal: view.dealId, at };
    if (!old || old.deal !== view.dealId || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pack = root.current!.querySelector('.kl-stock')!.getBoundingClientRect();
    for (const el of cards) {
      const now = at.get(el.dataset.card!)!;
      const turned = !old.at.has(el.dataset.card!);
      if (turned && !el.closest('.kl-waste')) {
        if (el.closest('.kl-col')) el.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
        continue;
      }
      const was = turned ? pack : old.at.get(el.dataset.card!)!;
      const x = was.left - now.left;
      const y = was.top - now.top;
      if (Math.hypot(x, y) < 3) continue;
      el.classList.add('kl-moving');
      const slide = el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
      slide.onfinish = slide.oncancel = () => el.classList.remove('kl-moving');
    }
  }, [view]);
  return root;
}

function Middle({ view, yourGo, busy, send }: Props) {
  const all = useUi();
  const now = uiFor(all, view);
  const root = useSlide(view);
  /** The position a move was sent from. Nothing more is sent until the cards have changed. */
  const sent = useRef<View | null>(null);
  /** A card moved with the keyboard, which keeps the keyboard's place. */
  const follow = useRef<Card | null>(null);

  useEffect(() => () => change(EMPTY), [view.dealId]);
  useEffect(() => {
    // The taps as they are now, not as last drawn: one may have come in since, and would be lost. `all` only says when to look again.
    const [first, ...rest] = ui.taps;
    if (!first) return;
    if (view.phase !== 'play') { change({ taps: [] }); return; }
    if (!yourGo || busy || sent.current === view) return;
    const result = act(first, view, uiFor(ui, view));
    if ('t' in result) {
      sent.current = view;
      change({ ...EMPTY, taps: rest });
      send(result);
    } else change({ ...uiFor(ui, view), at: view, ...result, taps: rest });
  }, [all, view, yourGo, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!follow.current) return;
    root.current!.querySelector<HTMLElement>(`[data-card="${follow.current}"]`)?.focus({ preventScroll: true });
    follow.current = null;
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = now.picked;
  const lit = new Set<Place>(picked ? sol.placesFor(view, picked).all : now.hint?.t === 'move' ? [now.hint.to] : []);
  const hinted = now.hint?.t === 'move' ? now.hint.card : null;

  const press = (e: MouseEvent, card: Card, place: Place | null) => {
    e.stopPropagation();
    // A card just turned slides out across the pack. A quick tap on the pack is still for the pack.
    const pack = root.current!.querySelector('.kl-stock')!.getBoundingClientRect();
    if (e.detail > 0 && e.clientX >= pack.left && e.clientX <= pack.right && e.clientY >= pack.top && e.clientY <= pack.bottom) return tap({ t: 'turn' });
    if (doubled(e)) return;
    if (e.detail === 0) follow.current = picked && place !== null && lit.has(place) ? picked : card;
    if (picked && picked !== card && place !== null && lit.has(place)) tap({ t: 'place', card: picked, to: place });
    else tap({ t: 'card', card });
  };
  const put = (e: MouseEvent, to: Place) => {
    e.stopPropagation();
    if (!doubled(e) && picked) tap({ t: 'place', card: picked, to });
  };

  const face = (card: Card, place: Place | null, extra: { style?: CSSProperties; end?: boolean; label?: string; along?: boolean } = {}) => {
    const target = place !== null && lit.has(place) && extra.end;
    return (
      <button
        key={card} type="button" data-card={card} style={extra.style}
        className={`kl-card${picked === card ? ' picked' : ''}${target ? ' lit' : ''}${hinted === card ? ' hinted' : ''}${extra.along ? ' along' : ''}`}
        aria-pressed={picked === card}
        aria-label={picked && target ? `${cap(spoken(card))}: put ${the(picked)} here` : `${cap(spoken(card))}${extra.label ?? ''}`}
        onClick={(e) => press(e, card, place)}
      >
        <CardFace card={card} />
      </button>
    );
  };

  const waste = view.draw === 3 ? view.waste : view.waste.slice(-1);
  return (
    <div className="klondike" ref={root}>
      <div className="kl-top">
        <button
          type="button" className={`kl-stock${now.hint?.t === 'turn' ? ' lit' : ''}`} onClick={() => tap({ t: 'turn' })}
          aria-label={view.stock ? `The pack: turn ${view.draw === 1 ? 'a card' : 'three cards'}. ${view.stock} left` : view.wasteCount ? 'Go through the pack again' : 'The pack is empty'}
        >
          {view.stock ? <><CardBack /><span className="kl-count" aria-hidden="true">{view.stock}</span></> : (
            <span className="kl-slot">{view.wasteCount > 0 && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.2-5.1M17.5 2.5v4.8h-4.8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>
          )}
        </button>
        <div className="kl-waste" role="group" aria-label="Turned over">
          {waste.map((card, i) => {
            const style = { '--i': i } as CSSProperties;
            return i === waste.length - 1 ? face(card, null, { style }) : <span key={card} data-card={card} className="kl-card under" style={style}><CardFace card={card} /></span>;
          })}
        </div>
        {SUITS.map((suit: Suit) => {
          const n = view.home[suit];
          // Only the suit of the card in question can light up.
          const about = picked ?? hinted;
          const isLit = lit.has('home') && about !== null && suitOf(about) === suit;
          const top = n ? sol.homeCard(suit, n) : null;
          return (
            <div key={suit} className={`kl-home${isLit ? ' lit' : ''}`}>
              {n > 1 && <span className="kl-card under"><CardBack /></span>}
              {top ? face(top, isLit ? 'home' : null, { end: isLit, label: ', home' }) : isLit && picked ? (
                <button type="button" className="kl-slot" aria-label={`Send ${the(picked)} home`} onClick={(e) => put(e, 'home')}><SuitIcon suit={suit} /></button>
              ) : <span className="kl-slot" role="img" aria-label={`${suitWords(suit)}: none home yet`}><SuitIcon suit={suit} /></span>}
            </div>
          );
        })}
      </div>
      <div className="kl-cols">
        {view.columns.map((col, c) => {
          const isLit = lit.has(c);
          // The cards on top of the one in question go with it.
          const mover = col.up.findIndex((card) => card === (picked ?? hinted));
          return (
            <div
              key={c} className={`kl-col${isLit && !col.up.length ? ' lit' : ''}`} role="group"
              aria-label={`Column ${c + 1}${col.down ? `, ${col.down} face down` : ''}${col.down + col.up.length ? '' : ', empty'}`}
              style={{ '--d': col.down, '--n': Math.max(1, col.up.length - 1) } as CSSProperties}
              onClick={picked && isLit ? (e) => put(e, c) : undefined}
            >
              {!col.up.length && (isLit && picked
                ? <button type="button" className="kl-slot" aria-label={`Put ${the(picked)} here`} onClick={(e) => put(e, c)} />
                : <span className="kl-slot" />)}
              {Array.from({ length: col.down }, (_, i) => <span key={i} className="kl-card down" aria-hidden="true" style={{ '--i': i } as CSSProperties}><CardBack /></span>)}
              {col.up.map((card, i) => face(card, c, { style: { '--i': i } as CSSProperties, end: i === col.up.length - 1, along: mover >= 0 && i > mover }))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Below the felt ----------

function Hand({ view, facts, send, again }: Props) {
  const now = uiFor(useUi(), view);
  const [asking, setAsking] = useState(false);
  useEffect(() => { tally(view); }, [view]);
  const you = view.you!;
  const can = (kind: Move['t']) => you.moves.some((m) => m.t === kind);
  const stuck = you.stuck !== null;

  let said: ReactNode;
  if (view.phase === 'finishing') said = 'Home they go!';
  else if (now.note) said = now.note;
  else if (can('finish')) said = 'Every card is face up. Well done!';
  else if (stuck) said = `${you.stuck === 'sure' ? 'No more moves.' : 'I can’t see a way on.'} Undo a few, or start a new deal?`;
  else if (facts.length) {
    // The card that turned up is there to see; only a screen reader needs telling.
    const [first, more] = facts.join(' ').split(/ (?=Up came )/);
    said = <>{first}{more && <span className="sr-only"> {more}</span>}</>;
  } else said = `Tap a card to move it, or the pack to turn ${view.draw === 1 ? 'one' : 'three'}.`;

  return (
    <div className="kl-below">
      <div className="kl-say">
        <div className="bubble" aria-live="polite"><p>{said}</p></div>
        {can('finish') && <button type="button" className="primary" onClick={() => tap({ t: 'finish' })}>Finish it for me</button>}
      </div>
      <div className="kl-buttons">
        <button type="button" className={stuck ? 'primary' : undefined} disabled={!can('undo')} onClick={() => tap({ t: 'undo' })}>Undo</button>
        <button type="button" disabled={view.phase !== 'play' || stuck} onClick={() => tap({ t: 'hint' })}>Hint</button>
        {again && <button type="button" className={stuck ? 'primary' : undefined} disabled={view.phase !== 'play'} onClick={() => (view.moveCount ? setAsking(true) : again())}>New deal</button>}
      </div>
      {asking && again && (
        <Sheet title="A new deal?" onClose={() => setAsking(false)}>
          <p>This one will be put away for good.</p>
          <div className="menu">
            <button type="button" className="primary" onClick={() => { setAsking(false); again(); }}>Yes, deal again</button>
            <button type="button" onClick={() => setAsking(false)}>Keep playing this one</button>
            {can('give-up') && <button type="button" onClick={() => { setAsking(false); send({ t: 'give-up' }); }}>Give up and stop here</button>}
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Over({ view, again, leave }: Props & { leave: () => void }) {
  const [counts] = useState(() => tally(view));
  const won = view.winner !== null;
  return (
    <div className="kl-over">
      {won && (
        <div className="kl-party" aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => <span key={i} style={{ '--x': (i * 37) % 100, '--late': (i * 7) % 12, '--spin': i % 2 ? 1 : -1 } as CSSProperties}><SuitIcon suit={SUITS[i % 4]!} /></span>)}
        </div>
      )}
      <div className="kl-kings" aria-hidden="true">{SUITS.map((s) => <CardFace key={s} card={won ? `K${s}` : `A${s}`} />)}</div>
      <h2>{won ? 'You won!' : 'Not this time'}</h2>
      <p>{won ? `The whole pack is home, in ${view.moveCount} moves. Lovely work.` : `You sent ${view.scores[0]} of the 52 cards home.`}</p>
      {counts && <p>Games played on this phone: <strong>{counts.played}</strong>. Won: <strong>{counts.won}</strong>.</p>}
      <div className="menu">
        {again && <button type="button" className="primary" onClick={again}>Deal again</button>}
        <button type="button" onClick={leave}>Choose another game</button>
      </div>
    </div>
  );
}

export const solitaireBoard: Board<View, Move> = {
  Middle, Hand, Over,
  noSeats: true, noScores: true, noBubble: true,
  middleMin: () => 'min(17rem, 60dvh)',
  // The rest goes home a card at a time, briskly.
  holdMs: (view) => (view.phase === 'finishing' ? 170 : undefined),
};
