/** Chase the Ace: everyone's card and lives on the felt, your own card below, and two buttons. */
import type React from 'react';
import { cardName } from '@snug/engine';
import type { chaseTheAce } from '@snug/engine';
import { TalkMark } from '../../talk/Talk.tsx';
import { CardBack, CardFace } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';

type View = chaseTheAce.View;
type Props = BoardProps<View, chaseTheAce.Move>;

const DID = { kept: 'kept', swapped: 'swapped', blocked: 'no swap', king: 'king!' } as const;

function Lives({ left, most }: { left: number; most: number }) {
  return (
    <span className="lives">
      <span aria-hidden="true">{'♥'.repeat(left)}<span className="gone">{'♡'.repeat(most - left)}</span></span>
      <span className="sr-only">{left === 1 ? '1 life' : `${left} lives`}</span>
    </span>
  );
}

function Middle({ view, data, name }: Props) {
  const n = view.seats.length;
  const rows = n > 4 ? 2 : 1;
  const over = view.phase === 'over';
  const { last } = view;
  // A king cut from the pack is shown in the dealer's place for a moment, then their own card is back.
  const cut = last.t === 'cut' ? last.king : null;
  const lowest = last.t === 'show' && last.king ? 'cut a king' : 'lowest';
  return (
    <ul className="ace-round" aria-label="Players" style={{ '--across': Math.ceil(n / rows), '--rows': rows } as React.CSSProperties}>
      {view.seats.map((s) => {
        const turn = view.turn === s.seat;
        const card = s.seat === view.dealer && cut ? cut : s.card;
        const lost = view.lost.includes(s.seat);
        const doing = turn ? 'to go' : data.seats[s.seat]?.minded ? 'minded' : s.did ? DID[s.did] : s.seat === view.dealer && !s.out ? 'dealer' : '';
        const note = lost && !over ? (s.lives === 0 ? 'out!' : lowest) : s.out ? 'out' : doing;
        return (
          <li key={s.seat} className={[turn && 'turn', lost && !over && 'lost', s.out && 'out'].filter(Boolean).join(' ') || undefined} aria-current={turn ? 'true' : undefined}>
            {card ? <CardFace card={card} /> : s.cards ? <CardBack /> : <span className="ace-none" />}
            <span className="who" title={data.seats[s.seat]?.name}>{name(s.seat)}</span>
            <TalkMark memberId={data.seats[s.seat]?.memberId} />
            <Lives left={s.lives} most={view.most} />
            <span>{note || '\u00a0'}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Hand({ view, yourGo, busy, send, name }: Props) {
  const { card, took, next, seat, moves } = view.you!;
  if (!card) return <p className="center prompt">You’re out. Watch how it ends!</p>;
  const swap = moves.some((m) => m.t === 'swap');
  return (
    <div className="ace-you">
      <div className="ace-mine">
        <CardFace card={card} />
        {took && view.phase !== 'dealt' && <p className="prompt">{name(took.seat)} took your {cardName(took.card)}.</p>}
      </div>
      {yourGo && (
        <div className="actions ace-choice">
          <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'keep' })}>{swap ? 'Keep it' : 'Keep your king'}</button>
          {swap && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'swap' })}>{next === seat ? 'Swap with the pack' : `Swap with ${name(next)}`}</button>}
        </div>
      )}
    </div>
  );
}

export const chaseTheAceBoard: Board<View, chaseTheAce.Move> = {
  Middle, Hand,
  Status: ({ view }) => <><span className="plaque">Lowest card loses a life</span><span className="chip-info">Round {view.round}</span></>,
  ownPlayers: true,
  needsWords: true,
  dealOver: (view) => view.phase === 'dealt',
  ending: (view) => `It took ${view.round} ${view.round === 1 ? 'round' : 'rounds'}.`,
  middleMin: (view) => (view.seats.length > 4 ? 'min(14rem, 38dvh)' : '8rem'),
};
