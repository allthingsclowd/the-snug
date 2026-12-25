/** The card table. Tap a card, then a button that says what will happen. No dragging, no countdowns, no pop-ups. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import type { Seat } from '@snug/engine';
import { ApiError } from '../api.ts';
import { Coach } from '../coach/Coach.tsx';
import { QuickGuide } from '../coach/Guide.tsx';
import { shouldCoach } from '../coach/speech.ts';
import { TalkMark } from '../talk/Talk.tsx';
import { initial, seatColour } from '../ui/cards.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { bubblesOn, setBubblesOn } from './bubbles.ts';
import { hold } from './pace.ts';
import type { Beat } from './pace.ts';
import type { Board, BoardProps } from './board.ts';
import { BOARDS } from './boards/index.ts';
import { catchUp } from './source.ts';
import type { BaseView, Frame, TableData, TableSource } from './source.ts';

/** Names without the "(computer)" that the lists and screen readers get: the table is tight for room. */
const short = (name: string) => name.replace(' (computer)', '');

const beatOf = (board: Board | undefined, view: BaseView): Beat => (board?.dealOver?.(view) ? 'deal-over' : board?.won?.(view) ? 'won' : 'step');
const holdFor = (board: Board | undefined, view: BaseView, slower: boolean): number => board?.holdMs?.(view) ?? hold(beatOf(board, view), slower);

/** Points the bubble's tail at whatever the board marked with `data-about`, or else at the middle. */
function point(play: HTMLElement): void {
  const bubble = play.querySelector<HTMLElement>('.bubble');
  if (!bubble) return;
  const about = [...play.querySelectorAll('.middle [data-about]')].map((e) => e.getBoundingClientRect());
  // From the middle of the bubble's place, which holds still while the bubble pops up.
  const place = bubble.parentElement!.getBoundingClientRect();
  const off = about.length ? (Math.min(...about.map((r) => r.left)) + Math.max(...about.map((r) => r.right)) - place.left - place.right) / 2 : 0;
  bubble.style.setProperty('--off', `${Math.round(off)}px`);
}

/**
 * Now and then a long sentence or a crowded table is a few pixels too tall for a small phone. The middle of the felt
 * then gives up exactly that much, and its cards shrink to suit, so nobody ever has to scroll.
 */
function useFit(play: React.RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const el = play.current;
    if (!el) return;
    const fit = () => {
      el.style.setProperty('--squeeze', '0px');
      const over = document.documentElement.scrollHeight - window.innerHeight;
      // More than this is not a squeeze but large text, where scrolling is right.
      if (over > 0 && over <= 48) el.style.setProperty('--squeeze', `${over}px`);
      point(el);
    };
    fit();
    // The parts around the middle, which can grow without the table being drawn again.
    const watch = new ResizeObserver(fit);
    for (const part of el.querySelectorAll('.status-line, .seats, .fact-row, .your-hand')) watch.observe(part);
    window.addEventListener('resize', fit);
    return () => { watch.disconnect(); window.removeEventListener('resize', fit); };
  });
}

export function Table({ source, slower, onSlower, onLeave, onLoaded, onTalk }: {
  source: TableSource;
  onLoaded?: (t: TableData) => void;
  slower: boolean;
  /** Given when the speed is set here at the table, and not in Settings. */
  onSlower?: (slower: boolean) => void;
  onLeave: () => void;
  /** Opens the voice chat, when there is one to open. */
  onTalk?: () => void;
}) {
  const [data, setData] = useState<TableData | null>(null);
  const [view, setView] = useState<BaseView | null>(null);
  const [seq, setSeq] = useState(0);
  const [queue, setQueue] = useState<Frame[]>([]);
  const [facts, setFacts] = useState<string[]>([]);
  const [line, setLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The game can't be reached any more: its group closed, or you were put out of it. */
  const [gone, setGone] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [sheet, setSheet] = useState<'menu' | 'since' | 'why' | 'guide' | null>(null);
  const [coaching, setCoaching] = useState<boolean | null>(null);
  const [bubbles, setBubbles] = useState(bubblesOn);
  /** The finished hand you have tapped past. */
  const [passed, setPassed] = useState(0);

  /** The newest step queued or shown, so a frame sent twice (the reply and the live push) plays once. */
  const newest = useRef(0);
  const shownSeq = useRef(0);
  /** The step on show stays until this time. */
  const play = useRef<HTMLDivElement>(null);
  useFit(play);
  const holdUntil = useRef(0);

  const enqueue = useCallback((frames: Frame[]) => {
    const fresh = catchUp(frames.filter((f) => f.seq > newest.current));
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
        holdUntil.current = Date.now() + holdFor(BOARDS[t.gameId], t.view, slower);
        if (t.opening) enqueue(t.opening);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setGone(true);
      else setError((e as Error).message);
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

  // The end of a hand stays until you have read the scoring and tapped on. A won trick moves on by itself, after time to take it in.
  // With the bubbles off, both do.
  const waiting = bubbles && queue.length > 0 && !!data && !!view?.you && !data.seats[view.you.seat]?.minded && !view.seats[view.you.seat]?.out && passed !== seq && view.phase === 'dealt';
  const reading = sheet === 'why' || sheet === 'guide';

  // Play frames back one at a time, at a pace people can follow. The table waits while the coach talks, or "Why?" or the quick guide is open.
  useEffect(() => {
    if (!queue.length || coaching || waiting || reading) return;
    const [frame, ...rest] = queue;
    const board = data ? BOARDS[data.gameId] : undefined;
    const show = () => {
      shownSeq.current = frame!.seq;
      holdUntil.current = Date.now() + Math.max(holdFor(board, frame!.view, slower), rest[0]?.view.phase === 'over' && !board?.holdMs ? hold('won', slower) : 0);
      setView(frame!.view);
      setSeq(frame!.seq);
      if (frame!.facts.length) setFacts(frame!.facts);
      setLine(frame!.line);
      // Not `rest`: a move that came in since this was drawn would be lost, and the table would wait for it for ever.
      setQueue((q) => q.filter((f) => f.seq > frame!.seq));
    };
    const t = setTimeout(show, Math.max(0, holdUntil.current - Date.now()));
    return () => clearTimeout(t);
  }, [queue, slower, coaching, waiting, reading]);

  // The coach decides once, when a game you sit in first shows.
  useEffect(() => {
    if (coaching === null && data && view && view.you && view.phase !== 'over') setCoaching(shouldCoach(data.gameId));
  }, [coaching, data, view]);

  if (gone) {
    return (
      <div className="panel stack">
        <p role="status">This game isn’t here any more. Its group has closed, or you’re no longer in it.</p>
        <a className="button primary" href="#/groups">Go to your groups</a>
      </div>
    );
  }
  if (error && !view) return <div className="error" role="alert">{error}</div>;
  if (!data || !view) return <p>Dealing…</p>;

  const names = (seat: Seat) => data.seats[seat]?.name ?? 'Someone';
  const you = view.you;
  const yourGo = !queue.length && !!you && view.turn === you.seat && you.moves.length > 0;
  const me = you ? data.seats[you.seat] : undefined;

  async function send(move: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    // Your own card goes down at once; the others follow at their pace.
    holdUntil.current = 0;
    try {
      const res = await source.move(seq, move);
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

  const sideName = (side: number) => view.sides[side]!.map(names).join(' & ');
  // A game with a loser and no winner ends on what was said last.
  const winnerText = view.winner === null ? (facts.at(-1) ?? 'Game over.').replace(/\.$/, '') : `${sideName(view.winner)} ${view.sides[view.winner]!.length > 1 || view.sides[view.winner]![0] !== you?.seat ? 'won' : ''}`;
  const youWon = view.winner !== null && you && view.sides[view.winner]!.includes(you.seat);

  if (coaching) {
    return (
      <div className="play">
        <Coach gameId={data.gameId} name={data.name} onDone={() => { holdUntil.current = Date.now() + 1000; setCoaching(false); }} />
      </div>
    );
  }

  const again = source.again && (() => {
    setFacts([]);
    setLine(null);
    void source.again!().then(() => reload(true));
  });
  const board = BOARDS[data.gameId]!;
  const noScores = typeof board.noScores === 'function' ? board.noScores(view) : board.noScores;
  const name = (seat: Seat) => (seat === you?.seat ? 'You' : short(names(seat)));
  const props: BoardProps = { view, data, yourGo, busy, send, name, facts, again };
  const why = board.why?.(view, (s) => (s === you?.seat ? 'you' : names(s)));
  const said = board.said?.(facts, view) ?? facts;
  const reason = board.reason?.(view);
  const plain = board.needsWords || board.dealOver?.(view);

  const barSlot = document.getElementById('bar-slot');
  const barButtons = (
    <span className="bar-buttons">
      <button type="button" className="quiet ask" aria-label="Quick guide" onClick={() => setSheet('guide')}>?</button>
      <button type="button" className="quiet" onClick={() => setSheet('menu')}>Menu</button>
    </span>
  );
  const ended = view.phase === 'over' && !queue.length;
  const mindable = source.solo ? [] : view.seats.filter((s) => data.seats[s.seat]?.canMind);

  return (
    // The step on show, for browser tests to wait for.
    <div className="play" ref={play} data-step={seq}>
      {barSlot ? createPortal(barButtons, barSlot) : barButtons}
      <div className="rail">
      <section className="table" aria-label={`${data.name} table`}>
        <div className="status-line">
          {board.Status && <board.Status {...props} />}
          {data.recent.length > 0 && <button type="button" className="since" onClick={() => setSheet('since')}>Since your last go</button>}
        </div>

        {!board.ownPlayers && !board.noSeats && <ul className="seats" aria-label="Players" style={{ '--across': Math.min(5, view.seats.length) } as React.CSSProperties}>
          {view.seats.map((s) => {
            const info = data.seats[s.seat]!;
            const label = s.seat === you?.seat ? 'You' : info.name;
            const note = board.seatNote?.(view, s.seat);
            const turn = view.turn === s.seat;
            return (
              <li key={s.seat} className={`seat${turn ? ' turn' : ''}`} aria-current={turn ? 'true' : undefined}>
                <span className="avatar" aria-hidden="true" style={{ background: seatColour(s.seat) }}>{initial(label)}</span>
                {!noScores && <span className="pts"><strong>{(view.scores[s.side] ?? 0) + (board.soFar?.(view, s.side) ?? 0)}</strong><span className="sr-only"> points</span></span>}
                <span className="nm" title={label}>{short(label)}</span>
                <TalkMark memberId={info.memberId} />
                {note && <span className="info">{note}</span>}
                {info.minded && <span className="info">minded</span>}
                <span className="sr-only">{turn ? 'to play, ' : ''}{info.name.endsWith(' (computer)') ? 'computer, ' : ''}{s.tricks !== undefined ? `${s.tricks} ${s.tricks === 1 ? 'trick' : 'tricks'}, ` : ''}{s.cards} {s.cards === 1 ? 'card' : 'cards'} left</span>
              </li>
            );
          })}
        </ul>}

        {(!ended || board.ownPlayers) && <div className="middle" style={{ '--least': board.middleMin?.(view) } as React.CSSProperties}><board.Middle {...props} /></div>}

        {!ended && !board.noBubble && <div className="fact-row">
          <div className="bubble-spot" aria-live="polite">
            {said.length > 0 && !bubbles && <p className={plain ? 'said-plain' : 'sr-only'}>{said.join(' ').replaceAll(' (computer)', '')}</p>}
            {said.length > 0 && bubbles && (
              <div key={shownSeq.current} className={`bubble${board.won?.(view) ? ' won' : ''}`}>
                <div>{said.map((f) => <p key={f} className={/ won the trick /.test(f) ? 'win' : undefined}>{f.replaceAll(' (computer)', '')}</p>)}{reason && <p>{reason}</p>}</div>
                {why && !reason && <button type="button" className="why-button" onClick={() => setSheet('why')}>Why?</button>}
              </div>
            )}
          </div>
        </div>}
        {line && !reason && (
          <div className="dealer-line" aria-live="polite">
            <span className="badge brass">Dealer</span>
            <span>{line}</span>
          </div>
        )}
      </section>
      </div>

      {ended && board.Over ? (
        <section className="panel center result" aria-live="polite"><board.Over {...props} leave={onLeave} /></section>
      ) : ended ? (
        <section className="panel center result" aria-live="polite">
          <svg className="trophy" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M18 6h28v6h10v6c0 9-6 15-14 16-2 5-5 8-8 9v7h10v8H20v-8h10v-7c-3-1-6-4-8-9C14 33 8 27 8 18v-6h10zm-4 12c0 5 3 9 6 10-1-3-2-6-2-10zm36 0h-4c0 4-1 7-2 10 3-1 6-5 6-10z" /></svg>
          <h2>{youWon ? (view.sides[view.winner!]!.length > 1 ? `You and ${view.sides[view.winner!]!.filter((s) => s !== you!.seat).map(names).join(' & ')} won!` : 'You won!') : `${winnerText.replaceAll(' (computer)', '')}.`}</h2>
          {board.ending ? <p>{board.ending(view, name)}</p> : !noScores && <p>Final scores: {view.sides.map((_, side) => `${view.sides[side]!.includes(you?.seat ?? -1) && view.sides[side]!.length === 1 ? 'You' : sideName(side).replaceAll(' (computer)', '')} ${view.scores[side]}`).join(', ')}</p>}
          <button type="button" className="primary" onClick={onLeave}>{source.solo ? 'Play again' : 'Back to the group'}</button>
        </section>
      ) : you ? (
        <section aria-label="Your hand" className="your-hand">
          <board.Hand {...props} />
          <div className="actions-more">
            {error && <p className="error" role="alert">{error}</p>}
            {waiting && (
              <div className="row carry">
                <button type="button" className="primary carry-on" onClick={() => { holdUntil.current = 0; setPassed(seq); }}>Carry on</button>
              </div>
            )}
            {!waiting && !yourGo && (bubbles && why && reason ? (
              <button type="button" onClick={() => setSheet('why')}>Why?</button>
            ) : view.turn !== null && view.turn !== you.seat ? (
              <p className="center prompt">{data.seats[view.turn]?.bot ? `${short(names(view.turn))} is thinking…` : `Waiting for ${names(view.turn)}…`}</p>
            ) : (
              <p className="center prompt">…</p>
            ))}
            {mindable.map((s) => (
              <button key={s.seat} type="button" className="quiet" onClick={() => source.mind(s.seat).then(() => reload(false), (e) => setError(e.message))}>Ask the computer to play for {names(s.seat)}</button>
            ))}
            {me?.minded && (
              <button type="button" className="primary" onClick={() => source.takeBack().then(() => reload(false))}>Take my hand back</button>
            )}

          </div>
        </section>
      ) : (
        <p className="center">You’re watching this game.</p>
      )}

      {sheet === 'since' && (
        <Sheet title="Since your last go" onClose={() => setSheet(null)}>
          <ul className="recent">
            {data.recent.slice(-12).flatMap((r) => r.facts.map((f, i) => <li key={`${r.seq}-${i}`}>{f}</li>))}
          </ul>
        </Sheet>
      )}
      {sheet === 'why' && why && (
        <Sheet title="Why?" onClose={() => setSheet(null)}>
          <p>{why}</p>
        </Sheet>
      )}
      {sheet === 'guide' && <QuickGuide gameId={data.gameId} view={view} onClose={() => setSheet(null)} onAgain={() => { setSheet(null); setCoaching(true); }} />}
      {sheet === 'menu' && (
        <Sheet title="Menu" onClose={() => { setSheet(null); setConfirmLeave(false); }}>
          <nav className="menu" aria-label="Help and options">
            {onSlower && <label className="choice"><input type="checkbox" checked={slower} onChange={(e) => onSlower(e.target.checked)} /><span>Take it slower</span></label>}
            {!board.noBubble && <label className="choice"><input type="checkbox" checked={bubbles} onChange={(e) => { setBubbles(e.target.checked); setBubblesOn(e.target.checked); }} /><span>Speech bubbles, and wait for me after each hand</span></label>}
            <button type="button" onClick={() => { setSheet(null); setCoaching(true); }}>Hear the rules again</button>
            <button type="button" onClick={() => setSheet('guide')}>Quick guide</button>
            {onTalk && <button type="button" onClick={() => { setSheet(null); onTalk(); }}>Voice chat</button>}
            {you && !me?.minded && view.phase !== 'over' && !source.solo && (
              <button type="button" onClick={() => { setSheet(null); source.mind(you.seat).then(() => reload(false), (e) => setError(e.message)); }}>Let the computer mind my hand</button>
            )}
            {you && view.phase !== 'over' && (
              confirmLeave ? (
                <>
                  <p>{source.solo ? 'End this game?' : 'A computer will take your seat for the rest of the game.'}</p>
                  <button type="button" className="danger" onClick={() => source.leave().then(onLeave)}>{source.solo ? 'Yes, end it' : 'Yes, leave'}</button>
                  <button type="button" onClick={() => setConfirmLeave(false)}>Stay</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmLeave(true)}>{source.solo ? 'End this game' : 'Leave this game'}</button>
              )
            )}
          </nav>
        </Sheet>
      )}
    </div>
  );
}
