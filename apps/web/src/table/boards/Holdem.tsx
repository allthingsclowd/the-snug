/** Texas Hold'em: the pot and the shared cards in the middle, your two cards below. */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { holdem } from '@snug/engine';
import type { Card, Seat } from '@snug/engine';
import { CardFace } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { ChipStepper } from './ChipStepper.tsx';

type View = holdem.View;
type Move = holdem.Move;
type Offer = holdem.MoveOffer;
type Props = BoardProps<View, Move>;

/** The five cards that won the pot just paid. Lifted up and ringed, with the rest dimmed. */
const winning = (view: View): Set<Card> | null => {
  if (!view.paid?.name) return null;
  const won = new Set(view.paid.winners.map((w) => w.seat));
  const hands = view.shown.filter((h) => won.has(h.seat));
  return hands.length ? new Set(hands.flatMap((h) => h.best)) : null;
};
const mark = (best: Set<Card> | null, card: Card) => (best ? (best.has(card) ? 'used' : 'unused') : undefined);

function Status({ view }: Props) {
  return (
    <>
      <span className="plaque">Blinds {view.blinds[0]} and {view.blinds[1]}</span>
      <span className="chip-info">{view.blindsIn === 1 ? 'Up next deal' : `Up in ${view.blindsIn} deals`}</span>
    </>
  );
}

function Middle({ view, yourGo, name }: Props) {
  const best = winning(view);
  const up = view.seats.map((s) => s.seat).filter((s) => s !== view.you?.seat && view.faceUp[s]);
  const owe = yourGo ? view.you!.owe : 0;
  const won = new Set(view.paid?.winners.map((w) => w.seat));
  return (
    <div className={`holdem-mid${up.length ? ' showing' : ''}`} role="group" aria-label="On the table" style={{ '--up': up.length } as CSSProperties}>
      <p className="pot">
        <strong>{view.paid?.side ? 'Side pot' : 'Pot'} {view.paid ? view.paid.amount : view.pot}</strong>
        {owe > 0 && <span>{owe} to call</span>}
        {!view.paid && view.pots.length > 1 && <span className="parts">in {view.pots.length} parts</span>}
      </p>
      <div className="shared">
        {Array.from({ length: 5 }, (_, i) => {
          const card = view.board[i];
          return <span key={i} className={card ? mark(best, card) : 'space'}>{card && <CardFace card={card} />}</span>;
        })}
      </div>
      {up.length > 0 && (
        <div className="others">
          {up.map((seat) => (
            <figure key={seat} className={won.has(seat) ? 'winner' : undefined}>
              <span className="fan-row">{view.faceUp[seat]!.map((c) => <span key={c} className={mark(best, c)}><CardFace card={c} /></span>)}</span>
              <figcaption>{won.has(seat) ? `${name(seat)} won` : name(seat)}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What your cards make so far, once there is something to share. */
function making(view: View): string {
  const { hand } = view.you!;
  if (view.board.length >= 3) return capital(holdem.handName(holdem.score([...hand, ...view.board])));
  const [a, b] = hand as [Card, Card];
  return holdem.height(a) === holdem.height(b) ? capital(holdem.handName(holdem.score(hand))) : 'Your two cards';
}

function Hand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const seat = view.seats[you.seat]!;
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(0);
  useEffect(() => { setRaising(false); }, [view.dealNo, view.street, view.turn, view.level]);

  const offers: Offer[] = yourGo ? you.moves : [];
  const call = offers.find((o) => o.t === 'call') as Extract<Offer, { t: 'call' }> | undefined;
  const raise = offers.find((o) => o.t === 'raise') as Extract<Offer, { t: 'raise' }> | undefined;
  const best = winning(view);
  const inPot = view.paid?.winners.some((w) => w.seat === you.seat);

  const fit = (n: number) => Math.min(raise!.max, Math.max(raise!.min, Math.round(n)));
  /** Match what's there, then add this share of the pot. */
  const share = (part: number) => fit(view.level + part * (view.pot + you.owe));
  const at = raise ? fit(amount) : 0;
  const presets: [string, number][] = raise ? [['Least', raise.min], ['Half pot', share(0.5)], ['Pot', share(1)], ['All in', raise.max]] : [];

  if (!you.hand.length || (seat.out && view.phase !== 'dealt')) {
    return <div className="holdem-you"><p className="center prompt">You’re out of chips. Watch the rest, or leave from the menu.</p></div>;
  }
  return (
    <div className="holdem-you">
      <div className={`own${seat.folded ? ' folded' : ''}`}>
        {you.hand.map((c) => <span key={c} className={inPot ? mark(best, c) : undefined}><CardFace card={c} /></span>)}
        <p>
          <strong>{seat.folded ? 'You folded' : making(view)}</strong>
          <span>{seat.allIn ? 'You are all in' : seat.out ? 'You are out of chips' : `You have ${view.scores[you.seat]} chips`}</span>
        </p>
      </div>
      {yourGo && <div className="actions">
        {raise && raising ? (
          <>
            <div className="presets" role="group" aria-label="How much">
              {presets.map(([label, n]) => <button key={label} type="button" aria-pressed={n === at} onClick={() => setAmount(n)}>{label}</button>)}
              <button type="button" onClick={() => setRaising(false)}>Back</button>
            </div>
            <ChipStepper value={at} min={raise.min} max={raise.max} step={view.blinds[0]} busy={busy} onChange={setAmount} onSend={(to) => send({ t: 'raise', to })}>
              {at === raise.max ? `All in: ${at}` : raise.bet ? `Bet ${at}` : `Raise to ${at}`}
            </ChipStepper>
          </>
        ) : (
          <div className="row">
            {offers.some((o) => o.t === 'fold') && <button type="button" disabled={busy} onClick={() => send({ t: 'fold' })}>Fold</button>}
            {offers.some((o) => o.t === 'check') && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'check' })}>Check</button>}
            {call && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'call' })}>{call.allIn ? `Call ${call.amount}, all in` : `Call ${call.amount}`}</button>}
            {raise && <button type="button" onClick={() => { setAmount(raise.min); setRaising(true); }}>{raise.bet ? 'Bet…' : 'Raise…'}</button>}
          </div>
        )}
      </div>}
    </div>
  );
}

/** Why the winner won, against the next best hand that could have. */
function why(view: View, names: (seat: Seat) => string) {
  if (!view.paid?.name) return null;
  const won = view.shown.find((h) => h.seat === view.paid!.winners[0]!.seat);
  const next = view.shown.filter((h) => h.score < (won?.score ?? 0)).sort((a, b) => b.score - a.score)[0];
  if (!won || !next) return null;
  const has = (seat: Seat) => (names(seat) === 'you' ? 'You' : names(seat));
  const by = holdem.decider(won.score, next.score);
  return (
    <>
      {has(won.seat)} had {won.name}. {by
        ? `${has(next.seat)} had the same, so the best of the other cards decides, and that was ${by}.`
        : `${has(next.seat)} had ${next.name}, which is lower.`}
      {' '}From the best down: straight flush, four of a kind, full house, flush, straight, three of a kind, two pairs, a pair, high card.
    </>
  );
}

export const holdemBoard: Board<View, Move> = {
  Status, Middle, Hand, why,
  seatNote: (view, seat) => {
    const s = view.seats[seat]!;
    if (s.out) return 'out';
    const doing = s.folded ? 'folded' : s.allIn ? 'all in' : s.bet && !view.shown.length && !view.paid ? `bet ${s.bet}` : '';
    return [seat === view.button ? 'dealer' : '', doing].filter(Boolean).join(', ') || null;
  },
  middleMin: (view) => (view.faceUp.some(Boolean) ? 'min(10rem, 23dvh)' : 'min(7.5rem, 17dvh)'),
  // The tiles say who is out, and so do the words beside your cards. With several things to say, who won comes first.
  said: (all) => {
    const facts = all.filter((f) => !f.startsWith('You are out'));
    return facts.length > 2 ? facts.slice(0, 1) : facts.length ? facts : all;
  },
  needsWords: true,
  won: (view) => view.paid !== null,
  dealOver: (view) => view.phase === 'dealt',
};
