/** Pontoon: everyone else's cards in the middle, yours below, and what they add up to. */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { pontoon } from '@snug/engine';
import type { Card, Seat } from '@snug/engine';
import { CardBack, CardFace } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { ChipStepper } from './ChipStepper.tsx';

type View = pontoon.View;
type Move = pontoon.Move;
type HandView = pontoon.HandView;
type Props = BoardProps<View, Move>;

const chips = (n: number) => `${n} ${n === 1 ? 'chip' : 'chips'}`;
const allUp = (cards: (Card | null)[]): cards is Card[] => cards.every((c) => c !== null);

/** "17", or "7 or 17" while an ace could still be either. */
function adds(cards: Card[], settled = false): string {
  const low = pontoon.low(cards);
  const best = pontoon.total(cards);
  return low === best || settled || pontoon.isPontoon(cards) ? String(best) : `${low} or ${best}`;
}

const gain = (n: number) => (n > 0 ? `won ${n}` : n < 0 ? `lost ${-n}` : 'even');

/** A line under a hand: how it stands, and at the end what came of it. */
function standing(h: HandView, settled: boolean, brief: boolean): string {
  // With a full table there is only room for what came of it. The cards are there to see.
  if (brief && h.result !== null && h.done !== 'pontoon') return settled ? gain(h.result) : h.done === 'bust' ? 'bust' : gain(h.result);
  const what = h.done === 'pontoon' ? 'pontoon' : h.done === 'trick' ? 'five cards' : h.done === 'bust' ? 'bust'
    : h.cards.length && allUp(h.cards) ? adds(h.cards, settled) : h.done === 'stick' ? 'stuck' : '';
  if (h.result !== null) return `${what}${what ? ', ' : ''}${gain(h.result)}`;
  return what || (h.stake ? `stake ${h.stake}` : '');
}

function Cards({ hand }: { hand: HandView }) {
  return <span className="fan-row">{hand.cards.map((c, i) => (c ? <CardFace key={i} card={c} /> : <CardBack key={i} />))}</span>;
}

/** Which of a player's hands to show in the middle: the one being played, or the last. */
const showing = (view: View, seat: Seat): HandView => {
  const hands = view.hands[seat]!;
  return (view.turn === seat ? hands[view.at] : hands.findLast((h) => h.done)) ?? hands[0]!;
};

function Status({ view, name }: Props) {
  return (
    <>
      <span className="plaque">{view.round > view.rounds ? 'One more round' : `Round ${view.round} of ${view.rounds}`}</span>
      <span className="chip-info">{name(view.bank)} {name(view.bank) === 'You' ? 'have' : 'has'} the bank</span>
    </>
  );
}

/** From your left round the table. Someone watching sees every seat. */
const others = (view: View): Seat[] => {
  const n = view.seats.length;
  const from = view.you?.seat ?? -1;
  return Array.from({ length: n }, (_, i) => (from + 1 + i) % n).filter((s) => s !== view.you?.seat);
};
const across = (n: number) => (n === 4 ? 2 : Math.min(3, n));

function Middle({ view, name }: Props) {
  const seats = others(view);
  const cols = across(seats.length);
  return (
    <div className="pontoon-spots" role="group" aria-label="On the table" style={{ '--cols': cols, '--rows': Math.ceil(seats.length / cols) } as CSSProperties}>
      {seats.map((seat) => {
        const hands = view.hands[seat]!;
        const about = hands.map((h) => standing(h, view.settled, seats.length > 4)).filter(Boolean).join('; ');
        return (
          <figure key={seat} className={view.turn === seat ? 'now' : undefined}>
            <Cards hand={showing(view, seat)} />
            <figcaption><strong>{name(seat)}</strong>{about && <span>{seat === view.bank && view.settled ? `${adds(hands[0]!.cards as Card[], true)}${hands[0]!.done === 'bust' ? ', bust' : ''}` : about}</span>}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function Hand({ view, yourGo, busy, send }: Props) {
  const seat = view.you!.seat;
  const hands = view.hands[seat]!;
  const [stake, setStake] = useState(5);
  const [price, setPrice] = useState(0);
  const offers = yourGo ? view.you!.moves : [];
  const find = (t: Move['t']) => offers.find((o) => o.t === t);
  const staking = find('stake') as { min: number; max: number } | undefined;
  const buying = find('buy') as { min: number; max: number } | undefined;
  // Each new purchase starts at the least you may pay.
  useEffect(() => { if (buying) setPrice(buying.min); }, [view.round, view.at, hands[view.at]?.cards.length, buying?.min]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = hands.length === 1 ? hands[0]! : null;
  const active = yourGo ? hands[view.at] ?? null : null;
  const cost = buying ? Math.min(buying.max, Math.max(buying.min, price)) : 0;
  const put = staking ? Math.min(staking.max, Math.max(staking.min, stake)) : 0;
  const bank = view.bank === seat;

  return (
    <div className="pontoon-you">
      <div className={`own${mine ? '' : ' several'}`} style={{ '--hands': hands.length } as CSSProperties}>
        {hands.map((h, i) => (
          <figure key={i} className={!mine && active === h ? 'now' : undefined}>
            <Cards hand={h} />
            {!mine && <figcaption>{active === h ? 'Now: ' : ''}{allUp(h.cards) ? adds(h.cards) : ''}{h.done === 'bust' ? ', bust' : h.done === 'pontoon' ? ', pontoon' : ''}{h.result !== null ? `, ${gain(h.result)}` : ''}</figcaption>}
          </figure>
        ))}
        {mine && (
          <p>
            <strong>{allUp(mine.cards) ? adds(mine.cards, view.settled) : ''}</strong>
            {mine.done && mine.done !== 'stick' && <span>{mine.done === 'pontoon' ? 'A pontoon!' : mine.done === 'trick' ? 'Five card trick!' : 'Bust'}</span>}
            <span>{mine.result !== null ? `You ${mine.result === 0 ? 'came out even' : gain(mine.result)}` : bank ? 'You are the bank' : mine.stake ? `Your stake: ${mine.stake}` : 'No stake yet'}</span>
          </p>
        )}
      </div>

      {yourGo && <div className="actions">
        {staking && (
          <ChipStepper value={put} min={staking.min} max={staking.max} busy={busy} onChange={setStake} onSend={(amount) => send({ t: 'stake', amount })}>
            Stake {chips(put)}
          </ChipStepper>
        )}
        {(find('stick') || find('twist')) && (
          <div className="row">
            {find('stick') && active && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'stick' })}>Stick on {pontoon.total(active.cards as Card[])}</button>}
            {find('twist') && <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'twist' })}>Twist</button>}
            {find('split') && <button type="button" disabled={busy} onClick={() => send({ t: 'split' })}>Split them</button>}
          </div>
        )}
        {buying && (
          <ChipStepper value={cost} min={buying.min} max={buying.max} busy={busy} onChange={setPrice} onSend={(amount) => send({ t: 'buy', amount })}>
            Buy a card for {cost}
          </ChipStepper>
        )}
      </div>}
    </div>
  );
}

export const pontoonBoard: Board<View, Move> = {
  Status, Middle, Hand,
  seatNote: (view, seat) => {
    if (seat === view.bank) return 'bank';
    const stake = view.hands[seat]!.reduce((n, h) => n + h.stake, 0);
    return stake ? `stake ${stake}` : null;
  },
  middleMin: (view) => (others(view).length > 3 ? 'min(8.4rem, 17dvh)' : 'min(6rem, 14dvh)'),
  // A card that finishes a hand is there to see: how the hand ended is the news.
  said: (facts) => facts.slice(-1),
  needsWords: true,
  won: (view) => view.settled,
  dealOver: (view) => view.phase === 'dealt',
};
