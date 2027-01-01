/** Bastard Brag: everyone and their lives on the felt. Below, the middle's three cards over your own, so all you touch is in one place. */
import { useEffect, useState } from 'react';
import type React from 'react';
import { brag, rankOf } from '@snug/engine';
import type { Card } from '@snug/engine';
import { TalkMark } from '../../talk/Talk.tsx';
import { CardButton, CardFace, the } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { Lives } from './Lives.tsx';

type View = brag.View;
type Props = BoardProps<View, brag.Move>;

const DID = { swapped: 'swapped one', all: 'swapped all', knocked: 'knocked!', kept: 'stayed' } as const;

/** A hand in as few letters as will do, for under a player's name: "pair of 7s". */
function short(cards: Card[]): string {
  const ranks = cards.map(rankOf);
  switch (brag.kindOf(cards)) {
    case 'three': return `three ${ranks[0]}s`;
    // Both, and short enough for a phone.
    case 'running-flush': return 'run + flush';
    case 'run': return 'run';
    case 'flush': return 'flush';
    case 'pair': return `pair of ${ranks.find((r, i) => ranks.indexOf(r) !== i)}s`;
    case 'high': return brag.handName(cards);
  }
}

/** Every hand is on show. */
const open = (view: View): boolean => view.phase === 'dealt' || view.phase === 'over';

function Middle({ view, data, name }: Props) {
  const n = view.seats.length;
  const rows = n > 4 ? 2 : 1;
  const over = view.phase === 'over';
  return (
    <ul className={`ace-round brag-round${rows > 1 && !open(view) ? ' brief' : ''}`} aria-label="Players" style={{ '--across': Math.ceil(n / rows), '--rows': rows } as React.CSSProperties}>
      {view.seats.map((s) => {
        const turn = view.turn === s.seat;
        const lost = view.lost.includes(s.seat) && !over;
        const doing = turn ? 'to go' : data.seats[s.seat]?.minded ? 'minded' : s.did ? DID[s.did] : s.seat === view.dealer && !s.out ? 'dealer' : '';
        const note = lost && s.lives === 0 ? 'out!' : s.out ? 'out' : s.hand ? short(s.hand) : doing;
        return (
          <li key={s.seat} className={[turn && 'turn', lost && 'lost', s.out && 'out', data.seats[s.seat]?.minded && 'minded'].filter(Boolean).join(' ') || undefined} aria-current={turn ? 'true' : undefined}>
            {s.hand && <span className="brag-fan">{s.hand.map((c) => <CardFace key={c} card={c} />)}</span>}
            <span className="who" title={data.seats[s.seat]?.name}>{name(s.seat)}</span>
            <span className="brag-line"><TalkMark memberId={data.seats[s.seat]?.memberId} /><Lives left={s.lives} most={view.most} /></span>
            <span className="brag-note">{note || '\u00a0'}{lost && <span className="sr-only">, the worst hand</span>}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const { hand, moves } = view.you!;
  const [give, setGive] = useState<Card | null>(null);
  const [take, setTake] = useState<Card | null>(null);
  useEffect(() => { setGive(null); setTake(null); }, [hand.join(), view.middle.join(), yourGo]);
  if (!hand.length) return <p className="center prompt">You’re out. Watch how it ends!</p>;
  const end = moves.find((m) => m.t === 'knock' || m.t === 'keep');
  const row = (id: string, label: string, cards: Card[], picked: Card | null, pick: (c: Card | null) => void) => (
    <>
      <p id={id}>{label}</p>
      <div className="hand shed-hand" role="group" aria-labelledby={id}>
        {cards.map((c) => <CardButton key={c} card={c} selected={yourGo && picked === c} onClick={() => yourGo && pick(picked === c ? null : c)} />)}
      </div>
    </>
  );
  const ask = give ? 'Now pick one from the middle.' : take ? 'Now pick one of yours.' : `You have ${brag.handName(hand)}.${yourGo ? ' To swap one, pick a card from each row.' : ''}`;
  return (
    <div className={view.seats.length > 4 ? 'brag-you many' : 'brag-you'}>
      {/* Once every hand is on show yours is there too, and the table needs the room. */}
      {!open(view) && (
        <div className="shed-swap">
          {row('brag-middle', 'Middle', view.middle, take, setTake)}
          {row('brag-yours', 'Yours', hand, give, setGive)}
        </div>
      )}
      <div className="actions">
        {yourGo && give && take
          ? <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'swap', give, take })}>Swap {the(give)} for {the(take)}</button>
          : <p className="prompt">{ask}</p>}
        {yourGo && (
          <div className="brag-row">
            <button type="button" disabled={busy} onClick={() => send({ t: 'all' })}>Swap all three</button>
            {!end && <p>No knocking on your first go</p>}
            {end && <button type="button" disabled={busy} onClick={() => send(end)}>{end.t === 'knock' ? 'Knock' : 'Stay as you are'}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function Status({ view, name }: Props) {
  const last = view.phase === 'choose' && view.knocked !== null;
  return <><span className="plaque">{last ? `${name(view.knocked!)} knocked: last go` : 'Worst hand loses a life'}</span><span className="chip-info">Round {view.round}</span></>;
}

export const bastardBragBoard: Board<View, brag.Move> = {
  Middle, Hand, Status,
  ownPlayers: true,
  needsWords: true,
  dealOver: (view) => view.phase === 'dealt',
  ending: (view) => `It took ${view.round} ${view.round === 1 ? 'round' : 'rounds'}.`,
  middleMin: (view) => {
    const many = view.seats.length > 4;
    if (view.phase === 'over') return many ? '12.5rem' : '7.5rem';
    if (open(view)) return many ? 'min(17rem, 44dvh)' : '9rem';
    return many ? '8.2rem' : view.seats.length === 4 ? '5.6rem' : '4.6rem';
  },
};
