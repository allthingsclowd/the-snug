/** Gin Rummy. */
import { useEffect, useState } from 'react';
import { cardName, rummy } from '@snug/engine';
import type { Card, gin } from '@snug/engine';
import { the } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { Piles, RummyHand, SortButton, Spread, sumWords } from './rummy-parts.tsx';
import type { SpreadGroup } from './rummy-parts.tsx';

type View = gin.View;
type Move = gin.Move;
type Props = BoardProps<View, Move>;

const laidOut = (view: View) => view.shown.length > 0;

function Status({ view, name }: Props) {
  if (view.phase === 'bonus') return <span className="plaque">That’s the game</span>;
  if (laidOut(view)) return <span className="plaque">{view.shown[0]!.points === 0 ? 'Gin!' : `${name(view.knocker!)} knocked`}</span>;
  return (
    <>
      {view.you && <span className="plaque">Deadwood {view.you.deadwood}</span>}
      <span className="chip-info rk-target">To {view.target}</span>
      {view.you && <SortButton />}
    </>
  );
}

function Shown({ hand, name }: { hand: gin.ShownHand; name: Props['name'] }) {
  const who = name(hand.seat);
  const groups: SpreadGroup[] = hand.melds.map((m) => {
    const kind = rummy.kindOf(m.cards) === 'set' ? 'Set' : 'Run';
    return { key: m.cards[0]!, cards: m.cards, marked: m.added, caption: m.added.length ? `${kind} +${m.added.length}` : kind, label: `${kind}${m.added.length ? `, ${m.added.length} laid off by the other player` : ''}` };
  });
  if (hand.dead.length) groups.push({ key: 'dead', cards: [...hand.dead].sort(rummy.byRank), caption: 'Deadwood', label: 'Deadwood', loose: true });
  return (
    <section className="rk-shown" aria-label={`${who === 'You' ? 'Your' : `${who}’s`} cards`}>
      <h3>{who}<span>{hand.dead.length ? `${sumWords(hand.dead, hand.points)} left` : 'Nothing left'}</span></h3>
      <Spread groups={groups} most={64} />
    </section>
  );
}

function Middle({ view, yourGo, busy, send, name }: Props) {
  if (view.phase === 'bonus' && view.final) {
    const f = view.final;
    const rows: [string, number[]][] = [['Points', f.points], ['Deals won', f.handBonus], ['The game', f.gameBonus], ['Total', f.totals]];
    return (
      <div className="rk-final">
        <table>
          <caption className="sr-only">Final sums</caption>
          <thead><tr><td /><th scope="col">{name(0)}</th><th scope="col">{name(1)}</th></tr></thead>
          <tbody>{rows.map(([what, n]) => <tr key={what}><th scope="row">{what}</th><td>{n[0]}</td><td>{n[1]}</td></tr>)}</tbody>
        </table>
      </div>
    );
  }
  if (laidOut(view)) {
    const d = view.phase === 'dealt' ? view.lastDeal : null;
    const low = d ? Math.min(...d.left) : 0;
    const high = d ? Math.max(...d.left) : 0;
    return (
      <div className="rk-showdown">
        {view.shown.map((h) => <Shown key={h.seat} hand={h} name={name} />)}
        {d && (
          <p className="rk-sum">
            {d.gin ? `${high} + ${d.bonus} for gin` : d.undercut ? `${high} − ${low} + ${d.bonus} for the undercut` : `${high} − ${low}`} = <strong>{d.points} to {name(d.winner) === 'You' ? 'you' : name(d.winner)}</strong>
          </p>
        )}
      </div>
    );
  }
  const can = (from: 'pack' | 'pile') => yourGo && !busy && view.you!.moves.some((m) => m.t === 'draw' && m.from === from);
  return (
    <Piles
      pack={view.pack} top={view.discards.at(-1) ?? null}
      onPack={can('pack') ? () => send({ t: 'draw', from: 'pack' }) : undefined}
      onPile={can('pile') ? () => send({ t: 'draw', from: 'pile' }) : undefined}
    />
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const [selected, setSelected] = useState<Card | null>(null);
  useEffect(() => setSelected(null), [view.dealNo, you.hand.length]);
  if (view.shown.some((h) => h.seat === you.seat)) return null;

  const offers = yourGo ? you.moves : [];
  const top = view.discards.at(-1);
  const pile = offers.some((o) => o.t === 'draw' && o.from === 'pile');
  const pack = offers.some((o) => o.t === 'draw' && o.from === 'pack');
  const pass = offers.some((o) => o.t === 'pass');
  const throwing = offers.some((o) => o.t === 'discard');
  const knocks = offers.flatMap((o) => (o.t === 'knock' ? [o] : []));
  const knock = knocks.find((k) => k.card === selected) ?? knocks[0];
  const canThrow = selected && offers.some((o) => o.t === 'discard' && o.card === selected);

  return (
    <>
      <RummyHand hand={you.hand} melds={you.melds} drawn={you.drawn} selected={selected ? [selected] : []} onTap={(c) => setSelected((s) => (s === c ? null : c))} />
      <div className="actions rk-actions">
        {(pile || pack) && (
          <div className="row">
            {pile && top && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'draw', from: 'pile' })}>Take {the(top)}</button>}
            {pack && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'draw', from: 'pack' })}>Take from the pack</button>}
            {pass && <button type="button" disabled={busy} onClick={() => send({ t: 'pass' })}>Leave it</button>}
          </div>
        )}
        {throwing && (
          <div className="row">
            {knock && (
              <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'knock', card: knock.card })}>
                <span>{knock.points === 0 ? 'Gin!' : `Knock with ${knock.points}`}<small>and throw the {cardName(knock.card)}</small></span>
              </button>
            )}
            {canThrow ? <button type="button" className={knock ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'discard', card: selected })}>Throw away {the(selected)}</button>
              : selected ? <p className="center">You’ve just taken {the(selected)}, so you can’t throw it this turn.</p>
              : <p className="center prompt">{knock ? 'Or pick a card to throw.' : 'Pick a card to throw away.'}</p>}
          </div>
        )}
      </div>
    </>
  );
}

export const ginRummyBoard: Board<View, Move> = {
  Status, Middle, Hand,
  middleMin: (view) => (view.shown.length > 1 ? '12rem' : laidOut(view) ? '6rem' : '4.5rem'),
  // When a deal is scrapped, that is the news: the last card thrown is there to see.
  said: (facts, view) => (view.phase === 'washout' ? facts.slice(-1) : facts),
  tail: (view) => (view.last?.what === 'pack' ? -0.5 : view.last ? 0.5 : 0),
  won: (view) => view.phase === 'knocked' || view.phase === 'dealt',
  dealOver: (view) => ['laid', 'washout', 'dealt', 'bonus'].includes(view.phase),
};
