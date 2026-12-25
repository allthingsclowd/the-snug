/** Old Maid: tap one of the backs held out to you, then the button that takes it. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type React from 'react';
import type { Card, oldMaid } from '@snug/engine';
import { CardBack, CardFace } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { look } from '../pace.ts';
import { RankHand } from './RankHand.tsx';

type View = oldMaid.View;
type Props = BoardProps<View, oldMaid.Move>;

/**
 * The back you've tapped. The fan is on the felt and the button is below it, in two parts of the shell, so the pick is
 * kept here for both. It belongs to one go of one game, so it never carries over.
 */
let picked: { game: string; go: number; at: number } | null = null;
const listeners = new Set<() => void>();
function pick(next: typeof picked): void {
  picked = next;
  for (const l of listeners) l();
}
function usePicked({ view, data }: Props): number | null {
  const p = useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => picked);
  return p && p.game === data.id && p.go === view.goes && view.fan && p.at < view.fan.count ? p.at : null;
}

const Pair = ({ cards }: { cards: Card[] }) => <span className="maid-pair">{cards.map((c) => <CardFace key={c} card={c} />)}</span>;

/** What was just put down stays on show for a moment before the cards are held out to you. */
const LOOK = 1500;

function Middle(props: Props) {
  const { view, data, yourGo, busy, name } = props;
  const at = usePicked(props);
  const [ready, setReady] = useState<number | null>(null);
  useEffect(() => {
    if (!yourGo) return;
    const t = setTimeout(() => setReady(view.goes), look(LOOK));
    return () => clearTimeout(t);
  }, [yourGo, view.goes]);

  const showFan = yourGo && view.fan && (ready === view.goes || view.last.t === 'no-pair' || view.last.t === 'deal');
  if (showFan) {
    const { seat, count } = view.fan!;
    const rows = count > 7 ? 2 : 1;
    const across = Math.ceil(count / rows);
    return (
      <div className="maid-felt">
        <div className="maid-fan" role="group" aria-label={`${name(seat)}’s cards, face down`} style={{ '--across': across, '--rows': rows } as React.CSSProperties}>
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" className="card back" aria-pressed={at === i} disabled={busy} aria-label={`Card ${i + 1} of ${count}, face down`}
              style={{ '--lean': (i % across) - (across - 1) / 2 } as React.CSSProperties}
              onClick={() => pick(at === i ? null : { game: data.id, go: view.goes, at: i })} />
          ))}
        </div>
      </div>
    );
  }

  const e = view.last;
  const moved = view.you?.moved;
  return (
    <div className="maid-felt" key={`${view.goes}${e.t}${'seat' in e ? e.seat : ''}`}>
      {e.t === 'deal' && <><div className="maid-show one"><CardBack /></div><p className="maid-caption">Pairs go down first</p></>}
      {e.t === 'pairs' && (
        <>
          <div className="maid-show" style={{ '--across': Math.ceil(e.pairs.length / (e.pairs.length > 5 ? 2 : 1)), '--rows': e.pairs.length > 5 ? 2 : 1 } as React.CSSProperties}>
            {e.pairs.map((p) => <Pair key={p[0]} cards={p} />)}
          </div>
          <p className="maid-caption">{name(e.seat) === 'You' ? 'Your pairs' : `${name(e.seat)}’s pairs`}</p>
        </>
      )}
      {e.t === 'took' && (
        <>
          <div className="maid-show one">{moved ? <CardFace card={moved} /> : <CardBack />}</div>
          <p className="maid-caption">{name(e.from)} to {name(e.seat) === 'You' ? 'you' : name(e.seat)}{moved ? '. Only you two can see it' : ''}</p>
        </>
      )}
      {e.t === 'pair' && <><div className="maid-show one"><Pair cards={e.pair} /></div><p className="maid-caption">A pair!</p></>}
      {e.t === 'no-pair' && <><div className="maid-show one"><CardBack /></div><p className="maid-caption">{name(e.seat)} kept it</p></>}
    </div>
  );
}

function Hand(props: Props) {
  const { view, yourGo, busy, send, name } = props;
  const you = view.you!;
  const at = usePicked(props);
  const theirs = view.fan ? `${name(view.fan.seat)}’s` : '';
  return (
    <div className="maid-you">
      {you.hand.length ? <RankHand hand={you.hand} fresh={you.moved} /> : <p className="maid-safe">You’re out of cards, and safe!</p>}
      {yourGo && view.fan && (
        <div className="actions">
          {at === null
            ? <p className="prompt">Your turn. Tap one of {theirs} cards.</p>
            : <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'take', at })}>Take card {at + 1} from {name(view.fan.seat)}</button>}
        </div>
      )}
    </div>
  );
}

export const oldMaidBoard: Board<View, oldMaid.Move> = {
  Middle, Hand,
  Status: ({ view }) => <><span className="plaque kin-game">Avoid the odd queen</span>{view.pairs > 0 && <span className="chip-info">{view.pairs} {view.pairs === 1 ? 'pair' : 'pairs'} down</span>}</>,
  noScores: true,
  seatNote: (view, seat) => {
    const n = view.seats[seat]!.cards;
    return n === 0 ? 'out, safe' : `${n} ${n === 1 ? 'card' : 'cards'}`;
  },
  // Two rows of cards need more room than one.
  middleMin: (view) => ((view.fan?.count ?? 0) > 7 || (view.last.t === 'pairs' && view.last.pairs.length > 5) ? '8rem' : 'min(6rem, 14dvh)'),
};
