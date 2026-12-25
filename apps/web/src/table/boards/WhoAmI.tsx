/** Who Am I?: a name on a post-it note stuck to every forehead, and your own answers so far. */
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { whoAmI } from '@snug/engine';
import { TalkMark } from '../../talk/Talk.tsx';
import { initial, seatColour } from '../../ui/cards.tsx';
import type { Board, BoardProps } from '../board.ts';

type View = whoAmI.View;
type Move = whoAmI.Move;
type Props = BoardProps<View, Move>;

const { NAME_MAX, QUESTION_GROUPS, QUESTION_MAX, cleanText, peopleIn, personNamed, questionById, readGuess } = whoAmI;

const PLACES = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const SAID = { yes: 'Yes', no: 'No', 'not-sure': 'Not sure' } as const;
const SIGN = { yes: '✓', no: '✗', 'not-sure': '?' } as const;

/** Your answers so far, newest first. */
function Notes({ notes }: { notes: whoAmI.Note[] }) {
  return (
    <ul className="wai-answers">
      {[...notes].reverse().map((n, i) => (
        <li key={notes.length - i} className={`wai-${n.answer}`}>
          <span aria-hidden="true">{SIGN[n.answer]}</span>
          <span><strong>{SAID[n.answer]}:</strong> {n.kind === 'guess' ? `guessed ${n.text}` : n.q ? questionById(n.q)!.short : n.text}</span>
        </li>
      ))}
    </ul>
  );
}

function Middle({ view, data, name }: Props) {
  const n = view.seats.length;
  const across = n <= 4 ? n : Math.ceil(n / 2);
  const you = view.you;
  return (
    <div className={`wai${n > 4 ? ' wai-many' : ''}`}>
      <ul className="wai-heads" aria-label="Players" style={{ '--wai-across': across } as React.CSSProperties}>
        {view.seats.map((s) => {
          const mine = s.seat === you?.seat;
          const turn = view.turn === s.seat;
          const hidden = s.name === null;
          const how = s.place ? PLACES[s.place]! : s.gaveUp ? 'Out:' : '';
          return (
            <li key={s.seat} className={turn ? 'wai-turn' : undefined} aria-current={turn ? 'true' : undefined}>
              <span className="wai-face" aria-hidden="true" style={{ background: seatColour(s.seat) }}>{initial(name(s.seat))}</span>
              {s.named ? (
                <span className={`wai-note${hidden ? ' wai-back' : ''}${(s.name?.length ?? 0) > 16 ? ' wai-long' : ''}`} title={s.name ?? undefined}>
                  {hidden ? <><span aria-hidden="true">?</span><span className="sr-only">{mine ? 'Your name is hidden from you.' : 'Name hidden.'}</span></> : <span>{s.name}</span>}
                </span>
              ) : <span className="wai-note wai-blank"><span className="sr-only">No name yet.</span></span>}
              <TalkMark memberId={data.seats[s.seat]?.memberId} />
              <span className="wai-who">{how && <span className="wai-place">{how} </span>}<strong>{name(s.seat)}</strong></span>
              {turn && <span className="sr-only">Their go.</span>}
            </li>
          );
        })}
      </ul>
      {you && view.phase !== 'over' && view.phase !== 'naming' && (
        <div className="wai-sofar" role="region" aria-label="Your answers so far" tabIndex={0}>
          {you.notes.length ? <Notes notes={you.notes} /> : <p>Your answers will be kept here.</p>}
        </div>
      )}
    </div>
  );
}

/**
 * Typing happens in a sheet at the top of the screen, box and button side by side, because a phone's keyboard covers
 * the bottom half. The sheet is never taller than what the keyboard leaves.
 */
function Typing({ title, label, button, max, problem, notes, onSend, onClose, children }: {
  title: string; label: string; button: string; max: number;
  /** Says what is wrong with the words, before they are sent. */
  problem?: (text: string) => string | null;
  notes?: whoAmI.Note[];
  onSend: (text: string) => void;
  onClose: () => void;
  children?: (fill: (text: string) => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    box.current!.focus();
    const seen = window.visualViewport;
    const fit = () => {
      d.style.top = `${seen!.offsetTop}px`;
      d.style.maxHeight = `${seen!.height - 12}px`;
    };
    if (seen) {
      fit();
      seen.addEventListener('resize', fit);
      seen.addEventListener('scroll', fit);
    }
    return () => {
      seen?.removeEventListener('resize', fit);
      seen?.removeEventListener('scroll', fit);
      d.close();
    };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanText(text, max);
    const bad = !clean ? 'Type something first.' : problem?.(clean) ?? null;
    setWrong(bad);
    if (bad) box.current!.focus();
    else onSend(clean!);
  }

  return (
    <dialog ref={ref} className="wai-sheet panel" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={submit}>
        <div className="wai-sheet-head">
          <label htmlFor={id}>{label}</label>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <div className="wai-type">
          <input
            ref={box} id={id} value={text} maxLength={max} autoComplete="off" autoCorrect="off" enterKeyHint="send"
            aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? `${id}-wrong` : undefined}
            onChange={(e) => { setText(e.target.value); setWrong(null); }}
          />
          <button className="primary">{button}</button>
        </div>
        {wrong && <p className="error" id={`${id}-wrong`} role="alert">{wrong}</p>}
      </form>
      {children?.((t) => { setText(t); setWrong(null); })}
      {notes && notes.length > 0 && <div className="wai-sheet-notes" role="region" aria-label="Your answers so far" tabIndex={0}><Notes notes={notes} /></div>}
    </dialog>
  );
}

/** What the dealer's list says of someone, to help whoever has to answer. */
function about(who: string | null): string | null {
  const p = personNamed(who);
  if (!p) return null;
  const has = (id: string) => p.is.has(id);
  const facts = [
    has('fake') ? 'made up' : has('alive') ? 'alive today' : has('old') ? 'born before 1900' : 'no longer alive',
    ...QUESTION_GROUPS.flatMap((g) => g.questions).filter((q) => !['woman', 'fake', 'alive', 'old'].includes(q.id) && has(q.id)).map((q) => (['ie', 'gb', 'us'].includes(q.id) ? q.short : q.short[0]!.toLowerCase() + q.short.slice(1))),
  ];
  return `${p.name}: ${facts.join(', ')}.`;
}

function Hand({ view, yourGo, busy, send, name }: Props) {
  const [group, setGroup] = useState(0);
  const [chosen, setChosen] = useState<whoAmI.QuestionId | null>(null);
  const [typing, setTyping] = useState<'own' | 'guess' | 'name' | null>(null);
  const [sureToGiveUp, setSure] = useState(false);
  const you = view.you!;
  const asked = you.notes.length;
  useEffect(() => { setChosen(null); setTyping(null); setSure(false); }, [yourGo, asked, view.phase]);

  if (!yourGo) return null;
  const close = () => { setTyping(null); setSure(false); };
  const go = (move: Move) => { if (!busy) { close(); send(move); } };

  const naming = you.moves.find((m) => m.t === 'name');
  if (naming) {
    const who = name(naming.on);
    const seen = new Set(view.seats.map((s) => s.name));
    return (
      <div className="actions">
        <p className="center prompt">Who should {who} be? Someone everybody knows.</p>
        <button type="button" className="primary" disabled={busy} onClick={() => setTyping('name')}>Put a name on {who}</button>
        {typing === 'name' && (
          <Typing title={`A name for ${who}`} label={`A famous name for ${who}`} button="Stick it on" max={NAME_MAX} onClose={close} onSend={(text) => go({ t: 'name', text })}>
            {(fill) => (
              <button type="button" className="wide" onClick={() => {
                const free = peopleIn(view.list).filter((p) => !seen.has(p.name));
                fill(free[Math.floor(Math.random() * free.length)]!.name);
              }}>Suggest someone</button>
            )}
          </Typing>
        )}
      </div>
    );
  }

  if (you.moves.some((m) => m.t === 'answer') && view.pending) {
    const { seat, kind, text } = view.pending;
    const who = view.seats[seat]!.name;
    const help = about(who);
    return (
      <div className="actions wai-judge">
        <p className="center prompt">{name(seat)} {kind === 'guess' ? 'guesses' : 'asks'}: “{text}”</p>
        <p className="center">{kind === 'guess' ? <>{name(seat)} is <strong>{who}</strong>. Is that near enough?</> : help ? <strong>{help}</strong> : <>{name(seat)} is <strong>{who}</strong>.</>}</p>
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={() => go({ t: 'answer', answer: 'yes' })}>Yes</button>
          <button type="button" className="danger" disabled={busy} onClick={() => go({ t: 'answer', answer: 'no' })}>No</button>
          {kind === 'question' && <button type="button" disabled={busy} onClick={() => go({ t: 'answer', answer: 'not-sure' })}>Not sure</button>}
        </div>
      </div>
    );
  }

  const free = new Set(you.moves.flatMap((m) => (m.t === 'ask' ? [m.q] : [])));
  const pick = chosen && free.has(chosen) ? questionById(chosen)! : null;
  const readable = (text: string) => {
    if (view.picks === 'players') return null;
    const read = readGuess(text, view.list);
    return read === 'unclear' ? 'That could be more than one person. Type the full name.' : read === 'unknown' ? 'The dealer doesn’t know that name. Check the spelling, or try someone else.' : null;
  };

  return (
    <div className="actions wai-ask">
      <div className="wai-groups" role="group" aria-label="Kinds of question">
        {QUESTION_GROUPS.map((g, i) => (
          <button key={g.title} type="button" aria-pressed={i === group} onClick={() => { setGroup(i); setChosen(null); }}>{g.title}</button>
        ))}
      </div>
      <div className="wai-questions" role="group" aria-label={`Questions: ${QUESTION_GROUPS[group]!.title}`}>
        {QUESTION_GROUPS[group]!.questions.filter((q) => free.has(q.id)).map((q) => (
          <button key={q.id} type="button" aria-pressed={q.id === chosen} onClick={() => setChosen(q.id === chosen ? null : q.id)}>{q.short}</button>
        ))}
        {!QUESTION_GROUPS[group]!.questions.some((q) => free.has(q.id)) && <p>You’ve asked all of these.</p>}
      </div>
      {pick ? (
        <button type="button" className="primary wai-send" disabled={busy} onClick={() => go({ t: 'ask', q: pick.id })}>Ask “{pick.text}”</button>
      ) : (
        <div className="wai-two">
          <button type="button" disabled={busy} onClick={() => setTyping('own')}>Ask my own</button>
          <button type="button" className="primary" disabled={busy} onClick={() => setTyping('guess')}>Guess who I am</button>
        </div>
      )}
      {typing === 'own' && (
        <Typing title="Ask your own question" label="Ask something with a yes or no answer" button="Ask" max={QUESTION_MAX} notes={you.notes} onClose={close} onSend={(text) => go({ t: 'ask-own', text })}>
          {() => <p className="wai-hint">{name((you.seat + 1) % view.seats.length)} will answer.</p>}
        </Typing>
      )}
      {typing === 'guess' && (
        <Typing title="Guess who you are" label="I think I am…" button="Guess" max={NAME_MAX} problem={readable} notes={you.notes} onClose={close} onSend={(text) => go({ t: 'guess', text })}>
          {() => (sureToGiveUp ? (
            <div className="row">
              <button type="button" className="danger" onClick={() => go({ t: 'give-up' })}>Yes, give up and tell me</button>
              <button type="button" onClick={() => setSure(false)}>Keep guessing</button>
            </div>
          ) : <button type="button" className="wide" onClick={() => setSure(true)}>I give up</button>)}
        </Typing>
      )}
    </div>
  );
}

export const whoAmIBoard: Board<View, Move> = {
  Middle, Hand,
  needsWords: true,
  ownPlayers: true,
  // Enough for the notes, one row of them or two, and a line or two of answers.
  middleMin: (view) => {
    const heads = view.seats.length > 4 ? 7.8 : 5;
    return `${view.you && view.phase !== 'over' && view.phase !== 'naming' ? heads + 2.6 : heads}rem`;
  },
  won: (view) => view.just?.kind === 'guess' && view.just.answer === 'yes',
  ending: (view, name) => {
    const you = view.you ? view.seats[view.you.seat]! : null;
    if (you) return `You were ${you.name}.`;
    return view.seats.map((s) => `${name(s.seat)} was ${s.name}`).join(', ');
  },
};
