/** Switch: the pile and what to match in the middle; your hand below, in one row or two overlapping ones. */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { rankName, rankOf, SUITS, suitOf } from '@snug/engine';
import type { Card, switchGame } from '@snug/engine';
import { one, plural } from '@snug/dealer';
import { CardBack, CardButton, CardFace, SuitIcon, suitWords, the } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { useSideways } from '../sideways.ts';

type View = switchGame.View;
type Move = switchGame.Move;
type Props = BoardProps<View, Move>;
type Offer = Extract<switchGame.MoveOffer, { t: 'play' }>;

const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (n: number) => NUMBER[n] ?? String(n);

function Status({ view, name }: Props) {
  const red = view.suit === 'H' || view.suit === 'D';
  return (
    <>
      {view.owed ? (
        <span className="plaque">Pick up {words(view.owed.count)}, or play {one(view.owed.by)}</span>
      ) : view.phase === 'suit' ? (
        <span className="plaque">Changing the suit</span>
      ) : (
        <span className={`plaque${red ? ' red' : ''}`}><SuitIcon suit={view.suit} className="suit" /> {suitWords(view.suit)}{view.rank === 'A' ? ', or an ace' : ` or ${one(view.rank)}`}</span>
      )}
      {view.seats.length > 2 && view.turn !== null && !view.owed && <span className="chip-info">Next: {name(view.next)}</span>}
    </>
  );
}

function Middle({ view }: Props) {
  const changed = view.phase !== 'suit' && suitOf(view.top) !== view.suit;
  return (
    <div className="switch-table">
      <figure>
        {view.stock ? <CardBack /> : <span className="switch-gap" aria-hidden="true" />}
        <figcaption>{view.stock ? `${view.stock} to draw` : 'None to draw'}</figcaption>
      </figure>
      <figure>
        <span className="switch-pile">
          {view.under.slice(-2).map((c) => <span key={c} aria-hidden="true"><CardFace card={c} /></span>)}
          <span key={view.top} className="top"><CardFace card={view.top} /></span>
        </span>
        <figcaption>Last played</figcaption>
      </figure>
      {changed && (
        <figure className="switch-suit">
          <span className={`tile-suit${view.suit === 'H' || view.suit === 'D' ? ' red' : ''}`}><SuitIcon suit={view.suit} /></span>
          <figcaption>Now {suitWords(view.suit).toLowerCase()}</figcaption>
        </figure>
      )}
    </div>
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const sideways = useSideways();
  /** In the order they will go down. */
  const [picked, setPicked] = useState<Card[]>([]);
  useEffect(() => { setPicked([]); }, [you.hand.length, view.phase, yourGo, view.dealNo]);

  const offers = yourGo ? you.moves.filter((m): m is Offer => m.t === 'play') : [];
  const draw = you.moves.find((m) => m.t === 'draw');
  const canPass = you.moves.some((m) => m.t === 'pass');
  const drawn = view.phase === 'drawn' && yourGo ? you.drew : null;
  const naming = yourGo && view.phase === 'suit';
  /** A card is worth tapping if it can go down first, or follow one that can. */
  const useful = new Set(offers.flatMap((o) => (o.most > 1 ? [o.card, ...o.more] : [o.card])));

  function tap(card: Card) {
    setPicked((now) => {
      if (now.includes(card)) return now.filter((c) => c !== card);
      return view.config.several && now.length && rankOf(now[0]!) === rankOf(card) ? [...now, card] : [card];
    });
  }

  /** The picked cards in an order that is allowed: as tapped, or with one that fits moved to the front. */
  const inOrder = (cards: Card[]): Card[] | null => {
    if (!cards.length) return null;
    const lead = [cards[0]!, ...cards.slice(1)].map((c) => offers.find((o) => o.card === c)).find((o) => o && cards.length <= o.most);
    return lead ? [lead.card, ...cards.filter((c) => c !== lead.card)] : null;
  };
  const ready = inOrder(picked);
  const rank = picked.length ? rankOf(picked[0]!) : null;
  const held = rank && view.config.several ? you.hand.filter((c) => rankOf(c) === rank) : [];
  /** All of that number at once. The suit you hold most of goes on top. */
  const rest = held.filter((c) => !picked.includes(c));
  const share = (c: Card) => you.hand.filter((h) => suitOf(h) === suitOf(c) && !held.includes(h)).length;
  const all = rank && rest.length ? inOrder([...picked, ...[...rest].sort((a, b) => share(a) - share(b))]) : null;

  const label = (cards: Card[]) => cards.length === 1 ? `Play ${the(cards[0]!)}`
    : cards.length === held.length ? `Play ${held.length === 2 ? 'both' : `all ${words(held.length)}`} ${plural(rank!)}` : `Play these ${words(cards.length)} ${plural(rank!)}`;

  let action = null;
  if (naming) {
    action = (
      <>
        <p className="center">Which suit comes next?</p>
        <div className="switch-suits">
          {SUITS.map((suit) => (
            <button key={suit} type="button" className={`primary${suit === 'H' || suit === 'D' ? ' red' : ''}`} disabled={busy} onClick={() => send({ t: 'suit', suit })}>
              <SuitIcon suit={suit} /> {suitWords(suit)}
            </button>
          ))}
        </div>
      </>
    );
  } else if (yourGo) {
    const drawText = view.owed ? `Pick up ${words(draw?.t === 'draw' ? draw.count : 0)} cards` : 'Pick up a card';
    const other = view.phase === 'drawn' ? <button type="button" className={offers.length ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'keep' })}>Keep it</button>
      : draw ? <button type="button" className={offers.length ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'draw' })}>{drawText}</button>
        : canPass ? <button type="button" className={offers.length ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'pass' })}>Pass</button> : null;
    if (ready || all) {
      action = (
        <div className="switch-row">
          {all && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'play', cards: all })}>{label(all)}</button>}
          {ready && <button type="button" className={all ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'play', cards: ready })}>{all && ready.length === 1 ? `Only ${the(ready[0]!)}` : label(ready)}</button>}
        </div>
      );
    } else {
      const text = picked.length ? `${the(picked[0]!).replace(/^t/, 'T')} doesn’t fit.`
        : drawn ? (offers.length ? `You drew ${the(drawn)}. It fits!` : `You drew ${the(drawn)}. It doesn’t fit.`)
          : offers.length ? 'Your turn. Pick a card.'
            : view.owed ? `You have no ${rankName(view.owed.by)} to play.` : 'None of your cards fits.';
      const fromDrawn = drawn && offers.length ? <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'play', cards: [drawn] })}>Play it</button> : null;
      action = <div className="switch-choose"><p className={`center${text.length < 26 ? ' prompt' : ''}`}>{text}</p>{fromDrawn}{other}</div>;
    }
  }

  const n = you.hand.length;
  // Beside the table there's less width, and height to spare.
  const rows = sideways ? Math.min(3, Math.ceil(n / 4)) : n > 7 ? 2 : 1;
  const across = Math.ceil(n / rows);
  return (
    <>
      <div className={`switch-hand rows-${rows}`} style={{ '--n': Math.max(across, 2), '--deep': rows } as CSSProperties}>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="hand">
            {you.hand.slice(r * across, (r + 1) * across).map((card) => (
              <span key={card} className={card === drawn ? 'drawn' : undefined}>
                <CardButton card={card} selected={picked.includes(card)} dim={yourGo && !naming && useful.size > 0 && !useful.has(card)} onClick={() => tap(card)} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="actions">{action}</div>
    </>
  );
}

export const switchBoard: Board<View, Move> = {
  Status, Middle, Hand,
  seatNote: (view, seat) => {
    const n = view.seats[seat]!.cards;
    return `${n} left`;
  },
  middleMin: (view) => (view.you && view.you.hand.length > 7 ? 'min(6rem, 13dvh)' : 'min(6.5rem, 15dvh)'),
  noScores: (view) => view.config.target === null,
  won: (view) => view.phase === 'settle' && view.dealWinner !== null,
  dealOver: (view) => view.phase === 'dealt',
};
