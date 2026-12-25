/** Twenty-Five, Forty-Five and One Hundred and Ten. */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { isRed, rankOf, suitOf } from '@snug/engine';
import type { Card, Suit, spoilFive } from '@snug/engine';
import { whyNot, whyTrick, whyTrickShort } from '@snug/dealer';
import { CardBack, CardButton, CardFace, initial, seatColour, SuitIcon, suitWords, the } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';

type View = spoilFive.View;
type Move = spoilFive.Move;
type Props = BoardProps<View, Move>;

function Status({ view, name }: Props) {
  return (
    <>
      {view.trumps ? (
        <span className={`plaque${view.trumps === 'H' || view.trumps === 'D' ? ' red' : ''}`}><SuitIcon suit={view.trumps} className="suit" title="" /> {suitWords(view.trumps)} are trumps</span>
      ) : view.auction ? <span className="plaque">Bidding</span> : null}
      {view.high
        ? <span className="chip-info">{name(view.high.seat)} bid {view.high.amount}</span>
        : <span className="chip-info">First to {view.target}</span>}
    </>
  );
}

/** The trick before this one, small, with the winning card picked out. */
function LastTrick({ view, name }: Props) {
  const last = view.trickWinner === null ? view.tricks.at(-1) : undefined;
  if (!last) return null;
  const best = last.plays.find((p) => p.seat === last.winner)!.card;
  const cards = last.plays.length > 5 ? [best] : last.plays.map((p) => p.card);
  return (
    <div className="last-trick" role="img" aria-label={`Last trick: ${name(last.winner)} won with ${the(best)}`}>
      <span>Last trick</span>
      <span className="minis">
        {cards.map((c) => <span key={c} className={`mini${isRed(suitOf(c)) ? ' red' : ''}${c === best ? ' won' : ''}`}>{rankOf(c)}<SuitIcon suit={suitOf(c)} className="suit" title="" /></span>)}
      </span>
      <span className="who">{name(last.winner)} won</span>
    </div>
  );
}

/**
 * The turned-up card, while it lies left of the cards played. It stays for the whole first trick, as taking it away
 * sooner would tell everyone that whoever holds the ace has played. Once taken, it stays until the taker has played.
 */
const upOnTable = (view: View): Card | null =>
  view.phase !== 'over' && !view.tricks.length && !view.trick.some((p) => p.seat === view.robber) ? view.turnUp : null;
/** With more players than this, there's no room on a phone for everyone's card with a name under it: see `.trick.many`. */
const SIDE_BY_SIDE = 6;

function Middle(props: Props) {
  const { view, name, facts } = props;
  const up = upOnTable(view);
  const many = view.seats.length > SIDE_BY_SIDE;
  // What the bubble talks about: the turned-up card, the winner's, or the last one played.
  const aboutUp = up !== null && facts.some((f) => / turned up\b/.test(f));
  const about = aboutUp ? null : view.trick.find((p) => p.seat === view.trickWinner) ?? view.trick.at(-1);
  const taker = view.robber === null ? null : name(view.robber);
  // How many cards may lie here at once. The turned-up one counts for more, as the words under it are wider than a card.
  const most = view.seats.length + (view.turnUp && !view.tricks.length ? 1.5 : 0);
  return (
    <>
    <div className={`trick${many ? ' many' : ''}`} data-phase={view.phase} style={{ '--most': most } as CSSProperties} role="group" aria-label="On the table">
      {up && (
        <figure className="turned-up" data-about={aboutUp || undefined}>
          <CardFace card={up} />
          {/* Not whose it is now: a long name would leave no room for the cards. It's that player's go, and the bubble says. */}
          <figcaption>{taker === null ? 'Turned up' : taker === 'You' ? 'You took it' : <>Taken<span className="sr-only"> by {taker}</span></>}</figcaption>
        </figure>
      )}
      {view.trick.length === 0 && !view.turnUp && view.auction && view.phase === 'kitty' && <CardBack />}
      {view.trick.map((p) => (
        <figure key={p.card} className={view.trickWinner === p.seat ? 'won' : undefined} data-about={p === about || undefined}>
          <CardFace card={p.card} />
          <figcaption>
            {many && <span className="avatar" aria-hidden="true" style={{ background: seatColour(p.seat) }}>{initial(name(p.seat))}</span>}
            <span className="who">{name(p.seat)}</span>
          </figcaption>
        </figure>
      ))}
    </div>
    {/* A won trick takes the room back: the bubble then has more to say. */}
    {view.trickWinner === null && view.tricks.length > 0 && <div className="last-spot"><LastTrick {...props} /></div>}
    </>
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const [selected, setSelected] = useState<Card[]>([]);
  const [robAsked, setRobAsked] = useState<'ask' | 'pick' | 'no'>('ask');
  const [showWhy, setShowWhy] = useState(false);
  // A new deal asks about robbing afresh. Any change to your cards clears the picks: robbing swaps one, so counting them isn't enough.
  useEffect(() => { setRobAsked('ask'); }, [view.dealNo]);
  useEffect(() => { setSelected([]); setShowWhy(false); }, [view.dealNo, you.hand.join()]);

  const offers = yourGo ? you.moves : [];
  const playable = new Set(offers.flatMap((o) => (o.t === 'play' ? [o.card] : [])));
  const robs = offers.filter((o) => o.t === 'rob');
  /** Choosing the card to give up. Over once robbing isn't on offer, so it can never hide the way to play on. */
  const giving = robs.length > 0 && robAsked === 'pick';
  const throwOffer = offers.find((o) => o.t === 'throw');
  const bids = offers.filter((o) => o.t === 'bid' || o.t === 'take');
  const canPass = offers.some((o) => o.t === 'pass');
  const trumpsOffers = offers.flatMap((o) => (o.t === 'trumps' ? [o as { t: 'trumps'; suit: Suit }] : []));
  /** The "you must say so" house rule: leaving the turned-up card has to be said, so there is no quiet "No". */
  const mustSay = offers.some((o) => o.t === 'keep');
  /** The ace itself is turned up. It's the dealer's to take, so only the dealer is ever asked. */
  const aceUp = view.turnUp !== null && rankOf(view.turnUp) === 'A';
  const chosen = selected[0];

  function tap(card: Card) {
    setShowWhy(false);
    if (throwOffer) {
      setSelected((s) => (s.includes(card) ? s.filter((c) => c !== card) : s.length < throwOffer.count ? [...s, card] : s));
    } else setSelected((s) => (s[0] === card ? [] : [card]));
  }

  return (
    <>
      <div className={`hand${you.hand.length > 5 ? ' many' : ''}`}>
        {you.hand.map((card) => (
          <CardButton
            key={card}
            card={card}
            selected={selected.includes(card)}
            dim={yourGo && playable.size > 0 && !playable.has(card) && !giving && !throwOffer}
            onClick={() => tap(card)}
          />
        ))}
      </div>

      <div className="actions">
        {yourGo && trumpsOffers.length > 0 && (
          <>
            <p className="center">You won the bid. Name trumps.</p>
            <div className="row">
              {trumpsOffers.map((o) => (
                <button key={o.suit} type="button" className="primary" onClick={() => send({ t: 'trumps', suit: o.suit })}>
                  <SuitIcon suit={o.suit} /> {suitWords(o.suit)}
                </button>
              ))}
            </div>
          </>
        )}

        {yourGo && throwOffer && (
          <>
            <button type="button" className="primary" disabled={selected.length !== throwOffer.count || busy} onClick={() => send({ t: 'throw', cards: selected })}>
              {selected.length === throwOffer.count ? `Throw away these ${throwOffer.count}` : `Pick ${throwOffer.count - selected.length} ${selected.length ? 'more ' : ''}to throw away`}
            </button>
          </>
        )}

        {yourGo && bids.length + (canPass ? 1 : 0) > 0 && !throwOffer && trumpsOffers.length === 0 && (
          <>
            <p className="center">Your bid. Make it, or lose that many points.{bids.some((b) => b.amount === 60) && <span className="spare-line"> 60 is all five tricks.</span>}</p>
            <div className="row">
              {bids.map((b) => (
                <button key={`${b.t}${b.amount}`} type="button" className="primary" onClick={() => send(b as Move)}>
                  {b.t === 'take' ? `Match ${b.amount}` : `Bid ${b.amount}`}
                </button>
              ))}
              {canPass && <button type="button" onClick={() => send({ t: 'pass' })}>Pass</button>}
            </div>
          </>
        )}

        {yourGo && robs.length > 0 && view.turnUp && robAsked === 'ask' && (
          <div className="rob">
            <p className="center">{aceUp ? `You turned up ${the(view.turnUp)}. Take it?` : `You have the ace. Take ${the(view.turnUp)}?`}</p>
            <div className="row">
              <button type="button" className="primary" onClick={() => { setRobAsked('pick'); setSelected([]); }}>Yes, take it</button>
              {mustSay
                ? <button type="button" disabled={busy} onClick={() => send({ t: 'keep' })}>{aceUp ? 'No, leave it there' : 'No, and say I have the ace'}</button>
                : <button type="button" onClick={() => setRobAsked('no')}>No</button>}
            </div>
          </div>
        )}
        {giving && view.turnUp && (
          <div className="rob">
            <p className="center">Pick a card to give up for {the(view.turnUp)}.</p>
            <div className="row">
              <button type="button" className="primary" disabled={!chosen || busy} onClick={() => chosen && send({ t: 'rob', discard: chosen })}>{chosen ? `Give up ${the(chosen)}` : 'Pick a card first'}</button>
              {/* If you must answer, that is still to do. */}
              <button type="button" onClick={() => { setRobAsked(mustSay ? 'ask' : 'no'); setSelected([]); }}>{mustSay ? 'Go back' : 'Don’t take it'}</button>
            </div>
          </div>
        )}

        {yourGo && playable.size > 0 && !giving && (
          chosen ? (
            playable.has(chosen) ? (
              <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'play', card: chosen })}>Play {the(chosen)}</button>
            ) : (
              showWhy
                ? <p className="why" role="status">{whyNot(view, chosen) ?? 'It can’t be played just now.'}</p>
                : <button type="button" onClick={() => setShowWhy(true)}>You can’t play {the(chosen)} now. Why not?</button>
            )
          ) : robs.length > 0 && robAsked === 'ask' ? null : (
            <p className="center prompt">Your turn. Pick a card.</p>
          )
        )}
      </div>
    </>
  );
}

export const spoilFiveBoard: Board<View, Move> = {
  Status, Middle, Hand, ranks: true,
  seatNote: (view, seat) => {
    if (!view.auction) return null;
    const bid = view.seats[seat]?.bid ?? null;
    return bid === 'pass' ? 'passed' : bid !== null ? `bid ${bid}` : 'no bid';
  },
  middleMin: (view) => (view.trick.length || upOnTable(view) ? 'min(7.1rem, 16dvh)' : view.tricks.length ? '2.1rem' : '0px'),
  // When a trick is won, who won it is the news: the last card is there to see, and so are the scores.
  said: (facts) => facts.slice(Math.max(0, facts.findIndex((f) => / won the trick /.test(f)))).map((f) => f.replace(/ Scores: [^.]*\./, '')),
  // Five a trick, counted as each is won. Not when bidding: there the bid decides what the tricks are worth.
  soFar: (view, side) => (view.phase === 'play' && !view.auction ? 5 * view.tricks.filter((t) => view.seats[t.winner]!.side === side).length : 0),
  won: (view) => view.trickWinner !== null,
  dealOver: (view) => view.phase === 'dealt',
  // At the end of a deal the bubble has the scoring to tell, so the reason is left to "Why?".
  reason: (view) => (view.phase === 'play' && view.trickWinner !== null && view.trumps && view.tricks.length ? whyTrickShort(view.tricks[view.tricks.length - 1]!, view.trumps) : null),
  why: (view, names) => (view.trickWinner !== null && view.trumps && view.tricks.length ? whyTrick(view.tricks[view.tricks.length - 1]!, view.trumps, names) : null),
};
