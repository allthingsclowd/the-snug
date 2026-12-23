/** The card table. Tap a card, then a button that says what will happen. No dragging, no countdowns, no pop-ups. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Seat, Suit } from '@snug/engine';
import { SUITS, cardName, suitName } from '@snug/engine';
import { whyNot, whyTrick } from '@snug/dealer';
import { CardBack, CardButton, CardFace, SuitIcon, suitWords, the } from '../ui/cards.tsx';
import type { Frame, Move, TableData, TableSource, View } from './source.ts';

type Offer = View['you'] extends infer Y ? (Y extends { moves: (infer O)[] } ? O : never) : never;

const pace = (slower: boolean) => (slower ? 1900 : 1000);

export function Table({ source, slower, onLeave, links, onLoaded }: {
  source: TableSource;
  onLoaded?: (t: TableData) => void;
  slower: boolean;
  onLeave: () => void;
  links: { rules: string; howTo: string };
}) {
  const [data, setData] = useState<TableData | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [seq, setSeq] = useState(0);
  const [queue, setQueue] = useState<Frame[]>([]);
  const [factText, setFact] = useState('');
  const [line, setLine] = useState<string | null>(null);
  const [selected, setSelected] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [robAsked, setRobAsked] = useState<'ask' | 'pick' | 'no'>('ask');
  const [showWhy, setShowWhy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [recentOpen, setRecentOpen] = useState(true);
  const lastDeal = useRef<number>(0);

  /** The newest step queued or shown, so a frame sent twice (the reply and the live push) plays once. */
  const newest = useRef(0);
  const shownSeq = useRef(0);

  const enqueue = useCallback((frames: Frame[]) => {
    const fresh = frames.filter((f) => f.seq > newest.current);
    if (!fresh.length) return;
    newest.current = fresh[fresh.length - 1]!.seq;
    setQueue((q) => [...q, ...fresh]);
  }, []);

  /**
   * A full reload replaces the table, for a first look or after a dropped connection. A light one only refreshes who
   * is at the table, and leaves frames that are still playing alone.
   */
  const reload = useCallback(async (full = true) => {
    try {
      const t = await source.load();
      onLoaded?.(t);
      setData(t);
      setError(null);
      if (full || (t.seq > newest.current)) {
        setView(t.view);
        setSeq(t.seq);
        setQueue([]);
        newest.current = t.seq;
        shownSeq.current = t.seq;
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void reload(true);
    const off = source.listen(enqueue, (full) => void reload(full));
    // Who may be asked to mind a quiet player's hand depends on the time, so look again now and then.
    const timer = source.solo ? undefined : setInterval(() => void reload(false), 30_000);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [source, reload, enqueue]);

  // Play frames back one at a time, at a pace people can follow.
  useEffect(() => {
    if (!queue.length) return;
    const [frame, ...rest] = queue;
    const show = () => {
      shownSeq.current = frame!.seq;
      setView(frame!.view);
      setSeq(frame!.seq);
      if (frame!.facts.length) setFact(frame!.facts.join(' '));
      if (frame!.line) setLine(frame!.line);
      setQueue(rest);
    };
    // The first frame shows straight away; the rest follow at the chosen pace.
    const t = setTimeout(show, factText ? pace(slower) : 0);
    return () => clearTimeout(t);
  }, [queue, slower]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new deal clears the picks and asks about robbing afresh.
  useEffect(() => {
    if (view && view.dealNo !== lastDeal.current) {
      lastDeal.current = view.dealNo;
      setRobAsked('ask');
      setSelected([]);
      setLine(null);
    }
  }, [view]);

  if (error && !view) return <div className="error" role="alert">{error}</div>;
  if (!data || !view) return <p>Dealing…</p>;

  const names = (seat: Seat) => data.seats[seat]?.name ?? 'Someone';
  const you = view.you;
  const offers: Offer[] = (queue.length ? [] : you?.moves ?? []) as Offer[];
  const yourGo = !!you && view.turn === you.seat && offers.length > 0;
  const playable = new Set(offers.filter((o) => o.t === 'play').map((o) => (o as { card: Card }).card));
  const robs = offers.filter((o) => o.t === 'rob') as { t: 'rob'; discard: Card }[];
  const throwOffer = offers.find((o) => o.t === 'throw') as { t: 'throw'; from: Card[]; count: number } | undefined;
  const bids = offers.filter((o) => o.t === 'bid' || o.t === 'take') as { t: 'bid' | 'take'; amount: number }[];
  const canPass = offers.some((o) => o.t === 'pass');
  const trumpsOffers = offers.filter((o) => o.t === 'trumps') as { t: 'trumps'; suit: Suit }[];
  const canKeep = offers.some((o) => o.t === 'keep');
  const me = you ? data.seats[you.seat] : undefined;

  async function send(move: Move) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setShowWhy(false);
    try {
      const res = await source.move(seq, move);
      setSelected([]);
      if (res.stale && res.table) {
        setData(res.table);
        setView(res.table.view);
        setSeq(res.table.seq);
        newest.current = Math.max(newest.current, res.table.seq);
      } else enqueue(res.frames);
    } catch (e) {
      setError((e as Error).message);
      void reload(true);
    } finally {
      setBusy(false);
    }
  }

  function tap(card: Card) {
    setShowWhy(false);
    if (throwOffer) {
      setSelected((s) => (s.includes(card) ? s.filter((c) => c !== card) : s.length < throwOffer.count ? [...s, card] : s));
    } else setSelected((s) => (s[0] === card ? [] : [card]));
  }

  const chosen = selected[0];
  const sideName = (side: number) => view.sides[side]!.map(names).join(' & ');
  const winnerText = view.winner !== null ? `${sideName(view.winner)} ${view.sides[view.winner]!.length > 1 || view.sides[view.winner]![0] !== you?.seat ? 'won' : ''}` : '';
  const youWon = view.winner !== null && you && view.sides[view.winner]!.includes(you.seat);

  return (
    <div className="stack">
      {data.recent.length > 0 && (
        <section className="panel" aria-labelledby="since">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 id="since" style={{ margin: 0 }}>Since your last go</h2>
            <button type="button" className="quiet" onClick={() => setRecentOpen(!recentOpen)} aria-expanded={recentOpen}>{recentOpen ? 'Hide' : 'Show'}</button>
          </div>
          {recentOpen && (
            <ul className="recent">
              {data.recent.slice(-12).flatMap((r) => r.facts.map((f, i) => <li key={`${r.seq}-${i}`}>{f}</li>))}
            </ul>
          )}
        </section>
      )}

      <section className="table" aria-label={`${data.name} table`}>
        <div className="status-line">
          {view.trumps ? (
            <span className="trumps"><SuitIcon suit={view.trumps} className="suit" title="" /> {suitWords(view.trumps)} are trumps</span>
          ) : view.auction ? <span className="trumps">Bidding</span> : null}
          <span>Deal {view.dealNo}</span>
          <span>Playing to {view.target}</span>
          {view.high && <span>Top bid: {names(view.high.seat)}, {view.high.amount}</span>}
        </div>

        <ul className="seats" aria-label="Players">
          {view.seats.map((s) => {
            const info = data.seats[s.seat]!;
            const score = view.scores[s.side] ?? 0;
            return (
              <li key={s.seat} className={`seat${view.turn === s.seat ? ' turn' : ''}`} aria-current={view.turn === s.seat ? 'true' : undefined}>
                <div className="nm">{s.seat === you?.seat ? 'You' : info.name}{view.turn === s.seat ? <span className="sr-only">, to play</span> : null}</div>
                <div className="info">{score} points · {s.tricks} {s.tricks === 1 ? 'trick' : 'tricks'}</div>
                <div className="info">{s.cards} {s.cards === 1 ? 'card' : 'cards'}{s.bid !== null ? ` · ${s.bid === 'pass' ? 'passed' : `bid ${s.bid}`}` : ''}</div>
                {info.minded && <div className="info">The computer is minding this hand</div>}
                {info.canMind && !source.solo && (
                  <button type="button" className="quiet" onClick={() => source.mind(s.seat).then(() => reload(false), (e) => setError(e.message))}>Ask the computer to play for {info.name}</button>
                )}
              </li>
            );
          })}
        </ul>

        <div className="trick" aria-label="On the table">
          {view.trick.length === 0 && view.turnUp && view.phase !== 'over' && (
            <figure><CardFace card={view.turnUp} /><figcaption>{view.robber !== null ? `${names(view.robber)} took it` : 'Turned up'}</figcaption></figure>
          )}
          {view.trick.length === 0 && !view.turnUp && view.auction && view.phase === 'kitty' && <CardBack />}
          {view.trick.map((p) => (
            <figure key={p.card} className={view.trickWinner === p.seat ? 'won' : undefined}>
              <CardFace card={p.card} />
              <figcaption>{p.seat === you?.seat ? 'You' : names(p.seat)}</figcaption>
            </figure>
          ))}
        </div>

        <p className="fact" aria-live="polite">{factText}</p>
        {view.trickWinner !== null && view.trumps && view.tricks.length > 0 && (
          <details>
            <summary>Why?</summary>
            <p>{whyTrick(view.tricks[view.tricks.length - 1]!, view.trumps, (s) => (s === you?.seat ? 'you' : names(s)))}</p>
          </details>
        )}
        {line && (
          <div className="dealer-line" aria-live="polite">
            <span className="badge brass">Dealer</span>
            <span>{line}</span>
          </div>
        )}
      </section>

      {view.phase === 'over' ? (
        <section className="panel center" aria-live="polite">
          <h2>{youWon ? (view.sides[view.winner!]!.length > 1 ? `You and ${view.sides[view.winner!]!.filter((s) => s !== you!.seat).map(names).join(' & ')} won!` : 'You won!') : `${winnerText}.`}</h2>
          <p>Final scores: {view.sides.map((_, side) => `${side === you?.seat ? 'You' : sideName(side)} ${view.scores[side]}`).join(', ')}</p>
          <button type="button" className="primary" onClick={onLeave}>{source.solo ? 'Play again' : 'Back to the group'}</button>
        </section>
      ) : you ? (
        <section aria-label="Your hand">
          <div className="hand">
            {you.hand.map((card) => (
              <CardButton
                key={card}
                card={card}
                selected={selected.includes(card)}
                dim={yourGo && playable.size > 0 && !playable.has(card) && robAsked !== 'pick' && !throwOffer}
                onClick={() => tap(card)}
              />
            ))}
          </div>

          <div className="actions">
            {error && <p className="error" role="alert">{error}</p>}
            {!yourGo && !queue.length && view.turn !== null && <p className="center">Waiting for {names(view.turn)}…</p>}
            {me?.minded && (
              <button type="button" className="primary" onClick={() => source.takeBack().then(() => reload(false))}>Take my hand back</button>
            )}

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
                <p className="center">Pick {throwOffer.count} cards to throw away. {selected.length} picked.</p>
                <button type="button" className="primary" disabled={selected.length !== throwOffer.count || busy} onClick={() => send({ t: 'throw', cards: selected })}>
                  {selected.length === throwOffer.count ? `Throw away these ${throwOffer.count}` : `Pick ${throwOffer.count - selected.length} more`}
                </button>
              </>
            )}

            {yourGo && bids.length + (canPass ? 1 : 0) > 0 && !throwOffer && trumpsOffers.length === 0 && (
              <>
                <p className="center">Your bid. You must win at least that many points, or lose them.</p>
                <div className="row">
                  {bids.map((b) => (
                    <button key={`${b.t}${b.amount}`} type="button" className="primary" onClick={() => send(b as Move)}>
                      {b.t === 'take' ? `Match ${b.amount}` : b.amount === 60 ? 'Bid 60: all five tricks' : `Bid ${b.amount}`}
                    </button>
                  ))}
                  {canPass && <button type="button" onClick={() => send({ t: 'pass' })}>Pass</button>}
                </div>
              </>
            )}

            {yourGo && robs.length > 0 && view.turnUp && robAsked === 'ask' && (
              <div className="panel">
                <p>You have the ace of trumps. Would you like to take {the(view.turnUp)}?</p>
                <div className="row">
                  <button type="button" className="primary" onClick={() => { setRobAsked('pick'); setSelected([]); }}>Yes, take it</button>
                  <button type="button" onClick={() => setRobAsked('no')}>No</button>
                </div>
              </div>
            )}
            {yourGo && robs.length > 0 && view.turnUp && robAsked === 'pick' && (
              <>
                <p className="center">Pick a card to give up for {the(view.turnUp)}.</p>
                <button type="button" className="primary" disabled={!chosen || busy} onClick={() => chosen && send({ t: 'rob', discard: chosen })}>
                  {chosen ? `Give up ${the(chosen)} and take ${the(view.turnUp)}` : 'Pick a card first'}
                </button>
                <button type="button" onClick={() => setRobAsked('no')}>Don’t take it</button>
              </>
            )}
            {yourGo && canKeep && (
              <button type="button" onClick={() => send({ t: 'keep' })}>I have the ace. Leave the turned-up card there</button>
            )}

            {yourGo && playable.size > 0 && robAsked !== 'pick' && (
              chosen ? (
                playable.has(chosen) ? (
                  <button type="button" className="primary" disabled={busy} onClick={() => send({ t: 'play', card: chosen })}>Play {the(chosen)}</button>
                ) : (
                  <>
                    <button type="button" className="primary" disabled>You can’t play {the(chosen)} just now</button>
                    <button type="button" className="quiet" onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}>Why not?</button>
                    {showWhy && <p className="why" role="status">{whyNot(view, chosen) ?? 'It can’t be played just now.'}</p>}
                  </>
                )
              ) : (
                <p className="center">Your turn. Pick a card.</p>
              )
            )}
          </div>
        </section>
      ) : (
        <p className="center">You’re watching this game.</p>
      )}

      <nav className="row" aria-label="Help and options">
        <a className="button quiet" href={links.rules}>What beats what</a>
        <a className="button quiet" href={links.howTo}>How to play</a>
        {you && !me?.minded && view.phase !== 'over' && !source.solo && (
          <button type="button" className="quiet" onClick={() => source.mind(you.seat).then(() => reload(false), (e) => setError(e.message))}>Let the computer mind my hand</button>
        )}
        {you && view.phase !== 'over' && (
          confirmLeave ? (
            <>
              <span>{source.solo ? 'End this game?' : 'A computer will take your seat for the rest of the game.'}</span>
              <button type="button" className="danger" onClick={() => source.leave().then(onLeave)}>{source.solo ? 'Yes, end it' : 'Yes, leave'}</button>
              <button type="button" className="quiet" onClick={() => setConfirmLeave(false)}>Stay</button>
            </>
          ) : (
            <button type="button" className="quiet" onClick={() => setConfirmLeave(true)}>{source.solo ? 'End this game' : 'Leave this game'}</button>
          )
        )}
      </nav>
    </div>
  );
}

export { cardName, suitName, SUITS };
