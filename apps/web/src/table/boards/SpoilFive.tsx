/** Twenty-Five, Forty-Five and One Hundred and Ten. */
import { useEffect, useState } from 'react';
import { isRed, rankOf, suitOf } from '@snug/engine';
import type { Card, Suit, spoilFive } from '@snug/engine';
import { whyNot, whyTrick, whyTrickShort } from '@snug/dealer';
import { CardBack, CardButton, CardFace, SuitIcon, suitWords, the } from '../../ui/cards.tsx';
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

/** The turned-up card lies left of the cards played, in sight for as long as somebody could still take it. */
const turnedUp = (view: View): Card | null =>
  view.phase !== 'over' && !view.tricks.length && (view.robber === null || !view.trick.length) ? view.turnUp : null;
/** How many cards there are to see on the table. */
const lying = (view: View): number => view.trick.length + (turnedUp(view) ? 1 : 0);

function Middle(props: Props) {
  const { view, name } = props;
  const up = turnedUp(view);
  return (
    <>
    <div className={`trick${lying(view) > 5 ? ' many' : ''}`} role="group" aria-label="On the table">
      {up && <figure className="turned-up"><CardFace card={up} /><figcaption>{view.robber !== null ? `${name(view.robber)} took it` : 'Turned up'}</figcaption></figure>}
      {view.trick.length === 0 && !view.turnUp && view.auction && view.phase === 'kitty' && <CardBack />}
      {view.trick.map((p) => (
        <figure key={p.card} className={view.trickWinner === p.seat ? 'won' : undefined}>
          <CardFace card={p.card} />
          <figcaption>{name(p.seat)}</figcaption>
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
  /** The ace itself is turned up, and yours to take because you dealt. */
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
            <p className="center">Your bid. Make it, or lose that many points.{bids.some((b) => b.amount === 60) ? ' 60 is all five tricks.' : ''}</p>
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
              {!mustSay && <button type="button" onClick={() => setRobAsked('no')}>No</button>}
            </div>
          </div>
        )}
        {giving && view.turnUp && (
          <>
            <p className="center">Pick a card to give up for {the(view.turnUp)}.</p>
            <button type="button" className="primary" disabled={!chosen || busy} onClick={() => chosen && send({ t: 'rob', discard: chosen })}>
              {chosen ? `Give up ${the(chosen)} and take ${the(view.turnUp)}` : 'Pick a card first'}
            </button>
            <button type="button" onClick={() => { setRobAsked(mustSay ? 'ask' : 'no'); setSelected([]); }}>Don’t take it</button>
          </>
        )}
        {mustSay && !giving && (
          <button type="button" onClick={() => send({ t: 'keep' })}>{aceUp ? 'Leave the ace there' : 'I have the ace. Leave the turned-up card there'}</button>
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
  middleMin: (view) => (lying(view) > 5 ? 'min(10.6rem, 25dvh)' : lying(view) ? 'min(7.1rem, 16dvh)' : view.tricks.length ? '2.1rem' : '0px'),
  // When a trick is won, who won it is the news: the last card is there to see, and so are the scores.
  said: (facts) => facts.slice(Math.max(0, facts.findIndex((f) => / won the trick /.test(f)))).map((f) => f.replace(/ Scores: [^.]*\./, '')),
  tail: (view) => {
    const n = lying(view);
    if (!view.trick.length || n > 5) return 0;
    const about = view.trickWinner !== null ? view.trick.findIndex((p) => p.seat === view.trickWinner) : n - 1;
    return about - (n - 1) / 2;
  },
  // Five a trick, counted as each is won. Not when bidding: there the bid decides what the tricks are worth.
  soFar: (view, side) => (view.phase === 'play' && !view.auction ? 5 * view.tricks.filter((t) => view.seats[t.winner]!.side === side).length : 0),
  won: (view) => view.trickWinner !== null,
  dealOver: (view) => view.phase === 'dealt',
  // At the end of a deal the bubble has the scoring to tell, so the reason is left to "Why?".
  reason: (view) => (view.phase === 'play' && view.trickWinner !== null && view.trumps && view.tricks.length ? whyTrickShort(view.tricks[view.tricks.length - 1]!, view.trumps) : null),
  why: (view, names) => (view.trickWinner !== null && view.trumps && view.tricks.length ? whyTrick(view.tricks[view.tricks.length - 1]!, view.trumps, names) : null),
};
