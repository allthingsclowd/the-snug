/** Go Fish: tap one of your cards, then the button for whoever you want to ask. */
import { useState } from 'react';
import type React from 'react';
import { SUITS, goFish, rankName, rankOf } from '@snug/engine';
import type { Card, Rank, Seat } from '@snug/engine';
import { CardBack, CardFace, initial, seatColour } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { RankHand } from './RankHand.tsx';

type View = goFish.View;
type Props = BoardProps<View, goFish.Move>;
const { rankPlural } = goFish;

const NUMBERS = ['no', 'one', 'two', 'three'];

/** Buttons are two or three across, so asking takes at most two rows. */
const askRows = (view: View, you: Seat) => {
  const others = view.seats.filter((s) => s.seat !== you && s.cards > 0).length;
  return others > 3 ? 2 : 1;
};

function Status({ view }: Props) {
  const left = goFish.ALL_BOOKS - view.books.length;
  return (
    <span className="plaque kin-game">{left === 0 ? 'All the books are made' : `${left} ${left === 1 ? 'book' : 'books'} still to make`}</span>
  );
}

function Player({ seat, name }: { seat: Seat; name: (seat: Seat) => string }) {
  return (
    <span className="fish-player">
      <span className="avatar" aria-hidden="true" style={{ background: seatColour(seat) }}>{initial(name(seat))}</span>
      <span className="fish-name">{name(seat)}</span>
    </span>
  );
}

const Cards = ({ cards }: { cards: Card[] }) => <span className="fish-cards">{cards.map((c) => <CardFace key={c} card={c} />)}</span>;

/** What has just happened, as a picture. The bubble says the same in words. */
function Scene({ view, name }: Props) {
  const e = view.last;
  const between = (from: Seat, what: React.ReactNode, to: Seat) => <><Player seat={from} name={name} />{what}<Player seat={to} name={name} /></>;
  switch (e.t) {
    case 'ask':
      return between(e.seat, <span className="fish-ask"><span className="fish-rank" aria-hidden="true">{e.rank}?</span><Arrow /></span>, e.to);
    case 'gave':
      return between(e.to, <span className="fish-ask"><Cards cards={e.cards} /><Arrow /></span>, e.seat);
    case 'go-fish':
      return <><Player seat={e.to} name={name} /><span className="fish-shout">{e.poolEmpty ? 'No luck!' : 'Go fish!'}</span></>;
    case 'drew': {
      const card = e.card ?? view.you?.drew ?? null;
      return <><span className="fish-ask">{card ? <CardFace card={card} /> : <CardBack />}<Arrow /></span><Player seat={e.seat} name={name} /></>;
    }
    case 'book':
      return <><Player seat={e.seat} name={name} /><Cards cards={SUITS.map((s) => `${e.rank}${s}` as Card)} /></>;
    default:
      return null;
  }
}
const Arrow = () => <svg className="fish-arrow" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 9h22V2l14 10-14 10v-7H2z" fill="currentColor" /></svg>;

function Middle(props: Props) {
  const { view } = props;
  return (
    <div className="fish-felt">
      <figure className="fish-pool" role="group" aria-label={view.pool ? `The pool: ${view.pool} ${view.pool === 1 ? 'card' : 'cards'}` : 'The pool is empty'}>
        <span className={`fish-pile${view.pool > 1 ? ' deep' : ''}`} aria-hidden="true">{view.pool ? <CardBack /> : <span className="fish-empty" />}</span>
        <figcaption aria-hidden="true">{view.pool ? `Pool: ${view.pool}` : 'Pool empty'}</figcaption>
      </figure>
      <div key={`${view.goes}${view.last.t}`} className="fish-scene"><Scene {...props} /></div>
    </div>
  );
}

function Hand({ view, yourGo, busy, send, name }: Props) {
  const you = view.you!;
  // A pick lasts for one go: every ask clears it.
  const [picked, setPicked] = useState<{ go: number; rank: Rank } | null>(null);
  const held = picked?.go === view.goes ? you.hand.filter((c) => rankOf(c) === picked.rank).length : 0;
  const rank = yourGo && held ? picked!.rank : null;
  const others = view.seats.filter((s) => s.seat !== you.seat && s.cards > 0).map((s) => s.seat);
  const rows = askRows(view, you.seat);

  return (
    <div className="fish-you" data-rows={rows}>
      <RankHand hand={you.hand} selected={rank} fresh={you.drew} onPick={(r) => setPicked((p) => (p?.go === view.goes && p.rank === r ? null : { go: view.goes, rank: r }))} />
      {yourGo && (
        <div className="actions">
          <p className="prompt">{rank ? `You have ${NUMBERS[held]} ${held === 1 ? rankName(rank) : rankPlural(rank)}. Ask who?` : 'Your turn. Tap a card to ask for.'}</p>
          <div className="fish-asks" style={{ '--n': others.length === 4 ? 2 : Math.min(3, others.length) } as React.CSSProperties}>
            {others.map((to) => (
              <button key={to} type="button" className="primary" disabled={!rank || busy} onClick={() => rank && send({ t: 'ask', to, rank })}>
                {rank ? `Ask ${name(to)} for ${rankPlural(rank)}` : `Ask ${name(to)}`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export const goFishBoard: Board<View, goFish.Move> = {
  Status, Middle, Hand,
  needsWords: true,
  seatNote: (view, seat) => {
    const n = view.seats[seat]!.cards;
    return n === 0 ? 'no cards' : `${n} ${n === 1 ? 'card' : 'cards'}`;
  },
  middleMin: (view) => (view.seats.length > 4 ? 'min(5rem, 11dvh)' : 'min(5rem, 13dvh)'),
  won: (view) => view.last.t === 'book',
};
