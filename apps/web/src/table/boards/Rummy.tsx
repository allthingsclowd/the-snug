/** Rummy. */
import { useEffect, useState } from 'react';
import type { Card, rummy } from '@snug/engine';
import { the } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { Piles, RummyHand, SortButton, Spread, meldShort, meldThere, sumWords } from './rummy-parts.tsx';

type View = rummy.View;
type Move = rummy.Move;
type Props = BoardProps<View, Move>;

function Status({ view, name }: Props) {
  if (view.shown) return <span className="plaque">{view.out === null ? 'No more cards' : view.out === view.you?.seat ? 'You went out!' : `${name(view.out)} went out`}</span>;
  return (
    <>
      <span className="chip-info">First to {view.target}</span>
      {view.you && <SortButton />}
    </>
  );
}

function Middle({ view, yourGo, busy, send, name }: Props) {
  if (view.shown) {
    const points = view.phase === 'dealt' ? view.lastDeal?.points : undefined;
    return (
      <div className="rk-count">
        {view.shown.map((h) => (
          <section key={h.seat} className={points?.[h.seat] ? 'won' : undefined} aria-label={`${h.seat === view.you?.seat ? 'Your' : `${name(h.seat)}’s`} cards`}>
            <h3>{name(h.seat)}</h3>
            {h.cards.length ? <Spread most={58} groups={[{ key: 'left', cards: h.cards, label: `Left over, ${sumWords(h.cards, h.points, view.config.aces)}` }]} /> : <p>No cards left</p>}
            <strong>{points?.[h.seat] ? `+${points[h.seat]}` : h.points}<span className="sr-only"> points</span></strong>
          </section>
        ))}
      </div>
    );
  }
  const can = (from: 'pack' | 'pile') => yourGo && !busy && view.you!.moves.some((m) => m.t === 'draw' && m.from === from);
  const piles = (
    <Piles
      about={!view.last || view.last.what === 'table' ? null : view.last.what === 'pack' ? 'pack' : 'pile'}
      pack={view.pack} top={view.discards.at(-1) ?? null} side={view.melds.length > 0}
      onPack={can('pack') ? () => send({ t: 'draw', from: 'pack' }) : undefined}
      onPile={can('pile') ? () => send({ t: 'draw', from: 'pile' }) : undefined}
    />
  );
  if (!view.melds.length) return piles;
  const fresh = view.last?.what === 'table' ? view.last.cards : [];
  return (
    <div className="rk-tabletop">
      {piles}
      <Spread most={64} groups={view.melds.map((m) => ({
        key: m.id, cards: m.cards, marked: fresh, label: `${m.kind === 'set' ? 'Set' : 'Run'} put down by ${m.by === view.you?.seat ? 'you' : name(m.by)}`,
      }))} />
    </div>
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const [selected, setSelected] = useState<Card[]>([]);
  // Any card coming or going clears the picks.
  useEffect(() => setSelected([]), [view.dealNo, you.hand.length]);
  if (view.shown) return null;

  const offers = yourGo ? you.moves : [];
  const top = view.discards.at(-1);
  const drawing = offers.some((o) => o.t === 'draw');
  const melds = offers.flatMap((o) => (o.t === 'meld' ? [o] : []));
  const layoffs = offers.flatMap((o) => (o.t === 'layoff' ? [o] : []));
  const throwing = offers.some((o) => o.t === 'discard');
  const there = (o: { card: Card; meld: number }) => {
    const runs = layoffs.filter((x) => x.card === o.card && view.melds[x.meld]!.kind === 'run');
    return meldThere(view.melds[o.meld]!.cards, runs.length > 1);
  };
  const one = selected.length === 1 ? selected[0]! : null;

  // Ready-made: the melds the hand is sorted into, then loose cards that fit something on the table. Two at most.
  const same = (a: Card[], b: Card[]) => a.length === b.length && a.every((c) => b.includes(c));
  const kept = new Set(you.melds.flat());
  const ready: { key: string; words: string; move: Move }[] = [
    ...you.melds.flatMap((m) => melds.filter((o) => same(o.cards, m))).map((o) => ({ key: o.cards.join(), words: `Lay down ${meldShort(o.cards)}`, move: o as Move })),
    ...layoffs.filter((o, i) => !kept.has(o.card) && layoffs.findIndex((x) => x.card === o.card) === i).map((o) => ({ key: `${o.card}${o.meld}`, words: `Add ${the(o.card)} to ${there(o)}`, move: o as Move })),
  ].slice(0, 2);

  const chosenMeld = melds.find((o) => same(o.cards, selected));
  const chosenAdds = one ? layoffs.filter((o) => o.card === one).slice(0, 2) : [];
  const canThrow = one && offers.some((o) => o.t === 'discard' && o.card === one);

  return (
    <>
      <RummyHand hand={you.hand} melds={you.melds} drawn={you.drawn} selected={selected} onTap={(c) => setSelected((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))} />
      <div className="actions rk-actions">
        {drawing && (
          <div className="row">
            {top && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'draw', from: 'pile' })}>Take {the(top)}</button>}
            <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'draw', from: 'pack' })}>Take from the pack</button>
          </div>
        )}
        {throwing && !selected.length && (
          <>
            {ready.length > 0 && <div className="row">{ready.map((r) => <button key={r.key} type="button" className="primary" disabled={busy} onClick={() => send(r.move)}>{r.words}</button>)}</div>}
            <p className={`center ${ready.length ? 'rk-or' : 'prompt'}`}>{ready.length ? 'Or pick a card to throw away.' : 'Pick a card to throw away.'}</p>
          </>
        )}
        {throwing && one && (
          <div className="row">
            {chosenAdds.map((o) => <button key={o.meld} type="button" className="primary" disabled={busy} onClick={() => send(o)}>Add {the(one)} to {there(o)}</button>)}
            {canThrow
              ? <button type="button" className={chosenAdds.length ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'discard', card: one })}>Throw away {the(one)}</button>
              : <p className="center">You’ve just taken {the(one)}, so you can’t throw it this turn.</p>}
          </div>
        )}
        {throwing && selected.length > 1 && (chosenMeld
          ? <button type="button" className="primary" disabled={busy} onClick={() => send(chosenMeld)}>Lay down {meldShort(chosenMeld.cards)}</button>
          : <p className="center">{selected.length === 2 ? 'Pick three or more for a set or a run.' : 'Those cards don’t make a set or a run you can lay down.'}</p>)}
      </div>
    </>
  );
}

export const rummyBoard: Board<View, Move> = {
  Status, Middle, Hand,
  seatNote: (view, seat) => { const n = view.seats[seat]?.cards ?? 0; return `${n} ${n === 1 ? 'card' : 'cards'}`; },
  middleMin: (view) => (view.shown ? '10rem' : view.melds.length ? '4.75rem' : '4.5rem'),
  won: (view) => view.phase === 'out' || view.phase === 'dealt',
  dealOver: (view) => view.phase === 'shown' || view.phase === 'dealt',
};
