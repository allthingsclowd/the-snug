/**
 * The coach: before the first deal, explains the rules one sentence at a time, aloud if the phone can speak,
 * lighting up each word as it is said. Text alone works just as well, for a quiet room or a phone with no voice.
 */
import { useEffect, useRef, useState } from 'react';
import { coachLines } from './clips.ts';
import { Pictures } from './Guide.tsx';
import { PICTURES } from './pictures.ts';
import { useReading } from './reading.ts';
import { Said } from './Said.tsx';
import { coachSpeaks, markCoached, setCoachSpeaks, setCoachWhen } from './speech.ts';

export function Coach({ gameId, name, onDone }: { gameId: string; name?: string; onDone: () => void }) {
  const steps = coachLines(gameId, name);
  const { step, word, speaking, inTalk, read, show, pause } = useReading(steps);
  const [aloud, setAloud] = useState(coachSpeaks);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  // It would talk over everyone in a voice chat, so it says nothing there unless asked to.
  useEffect(() => { if (inTalk) setAloud(false); }, [inTalk]);

  const go = (i: number) => (speaking ? read(i) : show(i));

  function finish(never?: boolean) {
    pause();
    markCoached(gameId);
    if (never) setCoachWhen('off');
    onDone();
  }

  return (
    <section className="coach panel" aria-labelledby="coach-title">
      <div className="coach-head">
        <span className="coach-badge" aria-hidden="true">?</span>
        <h2 id="coach-title" tabIndex={-1} ref={heading}>The coach</h2>
        <span className="muted">{step + 1} of {steps.length}</span>
      </div>
      {/* One sentence at a time, so the buttons never move off the screen. */}
      <div className="coach-steps">
        <p className="now">
          <Said text={steps[step]!} at={word} />
        </p>
        {/* The first line is the welcome, which has no picture. */}
        <Pictures rows={PICTURES[gameId]?.[step - 1] ?? []} />
      </div>
      <div className="coach-controls">
        <button type="button" onClick={() => go(Math.max(0, step - 1))} disabled={step === 0}>Back</button>
        {step + 1 < steps.length
          ? <button type="button" className="primary" onClick={() => go(step + 1)}>Next</button>
          : <button type="button" className="primary" onClick={() => finish()}>Got it, let’s play</button>}
        {aloud && (speaking
          ? <button type="button" onClick={pause}>Pause</button>
          : <button type="button" onClick={() => read(step)}>Read it to me</button>)}
        <button type="button" className={aloud ? 'quiet' : 'quiet wide'} onClick={() => finish()}>Skip</button>
        <label className="choice"><input type="checkbox" checked={aloud} onChange={(e) => { setAloud(e.target.checked); setCoachSpeaks(e.target.checked); if (!e.target.checked) pause(); }} /><span>Speak out loud</span></label>
        <button type="button" className="quiet" onClick={() => finish(true)}>Don’t coach me again</button>
      </div>
    </section>
  );
}

/** The setting, for the setup screen and Settings: when the coach explains a game. */
export function CoachChoice({ value, onChange }: { value: 'first' | 'always' | 'off'; onChange: (v: 'first' | 'always' | 'off') => void }) {
  const opts: ['first' | 'always' | 'off', string, string][] = [
    ['first', 'The first time', 'explains each game once'],
    ['always', 'Every game', 'a reminder before each game'],
    ['off', 'Never', 'I know the rules'],
  ];
  return (
    <fieldset className="panel">
      <legend>The coach</legend>
      <p className="muted">Before you play, the coach explains the rules, out loud if your phone can speak, lighting up each word.</p>
      {opts.map(([v, name, what]) => (
        <label key={v} className="choice"><input type="radio" name="coach" checked={value === v} onChange={() => onChange(v)} /><span><strong>{name}</strong>: {what}</span></label>
      ))}
    </fieldset>
  );
}
