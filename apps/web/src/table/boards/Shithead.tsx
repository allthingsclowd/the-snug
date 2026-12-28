/** Shithead: everyone's table cards under their names, the pile in the middle, your hand below, equal cards stacked. */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { isRed, rankName, rankOf, shithead, suitOf } from '@snug/engine';
import type { Card, Rank } from '@snug/engine';
import { one, plural } from '@snug/dealer';
import { CardBack, CardButton, CardFace, spoken } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';
import { useSideways } from '../sideways.ts';

type View = shithead.View;
type Move = shithead.Move;
type Props = BoardProps<View, Move>;

const NUMBER = ['no', 'one', 'two', 'three', 'four'];
const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`);

/** What the next card has to be, in a few words. */
function needed(view: View): string {
  const beat = shithead.toBeat(view.pile, view.config);
  if (beat === null) return 'Play anything';
  if (beat === '7' && view.config.sevensLow) return 'Seven or lower';
  if (beat === 'A') return 'An ace, two or ten';
  return `${one(beat).replace(/^a/, 'A')} or higher`;
}

function Status({ view }: Props) {
  if (view.phase === 'swap') return <span className="plaque">Swapping cards</span>;
  return (
    <>
      <span className="plaque">{view.settling === 'burn' ? 'Pile cleared' : view.settling ? 'It doesn’t fit' : needed(view)}</span>
      <span className="chip-info">{view.stock ? `${view.stock} left to draw` : 'None left to draw'}</span>
    </>
  );
}

/** One player's table cards, small, in line with their name above. */
function Laid({ seat, who }: { seat: View['seats'][number]; who: string }) {
  if (seat.place !== null) return <li className="shed-laid"><span className="shed-safe">Safe</span></li>;
  const slots = Array.from({ length: Math.max(seat.up.length, seat.down) }, (_, i) => seat.up[i] ?? null);
  const label = [seat.up.length ? `face up: ${seat.up.map(spoken).join(', ')}` : '', seat.down ? `${seat.down} face down` : ''].filter(Boolean).join('; ');
  return (
    <li className="shed-laid">
      <span className="sr-only">{who === 'You' ? 'Your' : `${who}’s`} table cards. {label || 'None left'}.</span>
      {slots.map((c, i) => (c
        ? <span key={c} aria-hidden="true" className={`shed-mini${isRed(suitOf(c)) ? ' red' : ''}${i < seat.down ? ' over' : ''}`}>{rankOf(c)}</span>
        : <span key={i} aria-hidden="true" className="shed-mini back" />))}
    </li>
  );
}

function Middle({ view, name }: Props) {
  const shown = view.pile.slice(-4);
  return (
    <div className="shed-table">
      <ul className="shed-all" aria-label="Table cards" style={{ '--across': view.seats.length } as CSSProperties}>
        {view.seats.map((s) => <Laid key={s.seat} seat={s} who={name(s.seat)} />)}
      </ul>
      {view.phase !== 'swap' && (
        <div className="shed-piles">
          <figure className="shed-stock">
            {view.stock ? <CardBack /> : <span className="shed-gap" aria-hidden="true" />}
            <figcaption>{view.stock ? 'To draw' : 'All drawn'}</figcaption>
          </figure>
          <figure className={`shed-pile${view.settling === 'burn' ? ' burning' : ''}`}>
            <span className="shed-fan">
              {shown.length ? shown.map((c) => <CardFace key={c} card={c} />) : <span className="shed-gap" aria-hidden="true" />}
            </span>
            <figcaption>{view.pile.length ? `Pile: ${cardCount(view.pile.length)}` : 'No pile'}</figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}

interface Stack { rank: Rank; cards: Card[] }
const stacksOf = (cards: readonly Card[]): Stack[] => {
  const out: Stack[] = [];
  for (const card of shithead.byHeight(cards)) {
    const last = out[out.length - 1];
    if (last && last.rank === rankOf(card)) last.cards.push(card);
    else out.push({ rank: rankOf(card), cards: [card] });
  }
  return out;
};

/** Cards of one rank, as a single stack to tap, with a count. */
function StackButton({ stack, selected, dim, onClick }: { stack: Stack; selected: boolean; dim: boolean; onClick: () => void }) {
  const n = stack.cards.length;
  if (n === 1) return <span className="shed-stack"><CardButton card={stack.cards[0]!} selected={selected} dim={dim} onClick={onClick} /></span>;
  return (
    <span className="shed-stack several">
      <button type="button" className={`shed-pick${dim ? ' dim' : ''}`} aria-pressed={selected} aria-label={`${spoken(stack.cards[0]!)}, one of ${NUMBER[n]} ${plural(stack.rank)}${dim ? ', can’t be played just now' : ''}`} onClick={onClick}>
        <span aria-hidden="true"><CardFace card={stack.cards[0]!} /></span>
        <span className="shed-count" data-count={`×${n}`} />
      </button>
    </span>
  );
}

function SwapHand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const up = view.seats[you.seat]!.up;
  const [give, setGive] = useState<Card | null>(null);
  const [take, setTake] = useState<Card | null>(null);
  useEffect(() => { setGive(null); setTake(null); }, [you.hand.join(), yourGo]);
  const same = give && take && rankOf(give) === rankOf(take);
  return (
    <>
      <div className="shed-swap">
        <p id="shed-up">Table</p>
        <div className="hand shed-hand" role="group" aria-labelledby="shed-up">
          {up.map((c) => <CardButton key={c} card={c} selected={take === c} onClick={() => setTake(take === c ? null : c)} />)}
        </div>
        <p id="shed-in">Hand</p>
        <div className="hand shed-hand" role="group" aria-labelledby="shed-in">
          {you.hand.map((c) => <CardButton key={c} card={c} selected={give === c} onClick={() => setGive(give === c ? null : c)} />)}
        </div>
      </div>
      <div className="actions">
        {yourGo && (give && take && !same ? (
          <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'swap', give, take })}>Swap the {rankName(rankOf(give))} for the {rankName(rankOf(take))}</button>
        ) : (
          <div className="shed-choose">
            <p className="center">{same ? 'Those are the same. Pick another.' : give ? 'Now pick one from the table.' : take ? 'Now pick one from your hand.' : 'To swap, pick one from each row.'}</p>
            <button type="button" className={give || take ? undefined : 'primary'} disabled={busy} onClick={() => send({ t: 'ready' })}>I’m ready</button>
          </div>
        ))}
      </div>
    </>
  );
}

function PlayHand({ view, yourGo, busy, send }: Props) {
  const you = view.you!;
  const mine = view.seats[you.seat]!;
  const source = shithead.sourceOf(mine.hand, mine.up.length);
  const [chosen, setChosen] = useState<Rank | null>(null);
  const sideways = useSideways();
  const [blind, setBlind] = useState<number | null>(null);
  useEffect(() => { setChosen(null); setBlind(null); }, [mine.cards, source, yourGo]);

  if (mine.place !== null) return <div className="actions"><p className="center prompt">You’re out, and safe. Well played!</p></div>;

  if (source === 'down') {
    return (
      <>
        <div className="hand shed-hand" role="group" aria-label="Your face-down cards">
          {Array.from({ length: mine.down }, (_, at) => (
            <button key={at} type="button" className="shed-pick" aria-pressed={blind === at} aria-label={`Face-down card ${at + 1}`} onClick={() => setBlind(blind === at ? null : at)}>
              <span aria-hidden="true"><CardBack /></span>
            </button>
          ))}
        </div>
        <div className="actions">
          {yourGo && (blind === null ? <p className="center prompt">Pick a card to turn over.</p>
            : <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'blind', at: blind })}>Turn it over and play it</button>)}
        </div>
      </>
    );
  }

  const stacks = stacksOf(source === 'hand' ? you.hand : mine.up);
  const counts = (rank: Rank) => you.moves.flatMap((m) => (m.t === 'play' && m.rank === rank ? [m.count] : []));
  const canPlay = you.moves.some((m) => m.t === 'play');
  // Beside the table there's less width, and height to spare.
  const rows = sideways ? Math.max(1, Math.ceil(stacks.length / (stacks.length > 8 ? 5 : 4))) : stacks.length > 6 ? 2 : 1;
  const across = Math.ceil(stacks.length / rows);
  const picked = chosen === null ? [] : counts(chosen);
  const pile = `the pile (${cardCount(view.pile.length)})`;
  const pickUp = (label: string, primary: boolean, move: Move) => (
    <button type="button" className={primary ? 'primary' : undefined} disabled={busy} onClick={() => send(move)}>{label}</button>
  );

  let action = null;
  if (yourGo) {
    if (chosen && picked.length) {
      const most = picked.length;
      const all = most === 1 ? `Play the ${rankName(chosen)}` : most === 2 ? `Play both ${plural(chosen)}` : `Play all ${NUMBER[most]}`;
      action = (
        <div className="shed-row">
          <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'play', rank: chosen, count: most })}>{all}</button>
          {picked.slice(0, -1).reverse().map((n) => (
            <button key={n} type="button" disabled={busy} aria-label={`Play only ${NUMBER[n]} of them`} onClick={() => send({ t: 'play', rank: chosen, count: n })}>{most === 2 ? 'Play only one' : NUMBER[n]!.replace(/^./, (c) => c.toUpperCase())}</button>
          ))}
        </div>
      );
    } else if (source === 'up' && view.pile.length && (chosen || !canPlay)) {
      // Picking up from here costs a face-up card, so you say which.
      action = chosen ? pickUp(`Take the ${rankName(chosen)} and ${pile}`, true, { t: 'take', with: chosen })
        : <p className="center prompt">None of these fits. Pick one to take up with the pile.</p>;
    } else if (chosen) {
      action = <div className="shed-choose"><p className="center">{plural(chosen).replace(/^./, (c) => c.toUpperCase())} don’t fit. {needed(view)}.</p>{pickUp('Pick up', false, { t: 'take' })}</div>;
    } else if (!canPlay) {
      action = pickUp(`Nothing fits: pick up ${pile}`, true, { t: 'take' });
    } else {
      action = <div className="shed-choose"><p className="center prompt">Your turn. Pick a card.</p>{view.pile.length > 0 && source === 'hand' && pickUp('Pick up pile', false, { t: 'take' })}</div>;
    }
  }

  return (
    <>
      <div className={`shed-rows rows-${rows}`} role="group" aria-label={source === 'hand' ? 'In your hand' : 'Your face-up cards'} style={{ '--n': across, '--deep': rows } as CSSProperties}>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="hand shed-hand">
            {stacks.slice(r * across, (r + 1) * across).map((s) => (
              <StackButton key={s.rank} stack={s} selected={chosen === s.rank} dim={yourGo && canPlay && !counts(s.rank).length} onClick={() => setChosen(chosen === s.rank ? null : s.rank)} />
            ))}
          </div>
        ))}
      </div>
      <div className="actions">{action}</div>
    </>
  );
}

export const shitheadBoard: Board<View, Move> = {
  Status, Middle,
  Hand: (props) => (props.view.phase === 'swap' ? <SwapHand {...props} /> : <PlayHand {...props} />),
  noScores: true,
  seatNote: (view, seat) => {
    const s = view.seats[seat]!;
    return s.place !== null ? 'out' : `hand ${s.hand}`;
  },
  middleMin: (view) => (view.phase === 'swap' ? '2.4rem' : new Set(view.you?.hand.map(rankOf)).size > 6 ? 'min(6rem, 13dvh)' : 'min(7.5rem, 16dvh)'),
  // Two short lines at most: when someone gets out or the first player is named, that's the news.
  said: (facts) => (facts.length > 1 ? facts.filter((f) => !/ (is|are) ready\.$/.test(f)).slice(-2).map((f) => f.replace(' It fits!', '')) : facts),
  won: (view) => view.justOut !== null,
};
