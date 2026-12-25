/**
 * The coach: before the first deal, explains the rules one sentence at a time, aloud if the phone can speak,
 * lighting up each word as it is said. Text alone works just as well, for a quiet room or a phone with no voice.
 */
import { useEffect, useRef, useState } from 'react';
import { useTalkGroup } from '../talk/call.ts';
import { clipName, coachLines, wordDuring } from './clips.ts';
import { Pictures } from './Guide.tsx';
import { PICTURES } from './pictures.ts';
import { canSpeak, coachSpeaks, markCoached, setCoachSpeaks, setCoachWhen, voice, wordAt, words } from './speech.ts';

export function Coach({ gameId, name, onDone }: { gameId: string; name?: string; onDone: () => void }) {
  const steps = coachLines(gameId, name);
  const [step, setStep] = useState(0);
  const [word, setWord] = useState(-1);
  const [speaking, setSpeaking] = useState(false);
  const [aloud, setAloud] = useState(coachSpeaks);
  // Which reading is current. A cancelled sentence still reports its end, a moment late, and must be ignored.
  const reading = useRef(0);
  /** One player for every clip: a phone lets it carry on by itself once a tap has started it. */
  const player = useRef<HTMLAudioElement | null>(null);
  /** Gives up on a clip that has stopped moving, such as on a poor connection. */
  const stuck = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);

  const inTalk = useTalkGroup() !== null;

  useEffect(() => { heading.current?.focus(); }, []);
  // It would talk over everyone in a voice chat, so it says nothing there unless asked to.
  useEffect(() => {
    if (!inTalk) return;
    pause();
    setAloud(false);
  }, [inTalk]);
  useEffect(() => () => { hush(); }, []);

  /** Stops whatever is being said. Its end may still be reported, a moment late, and is then ignored. */
  function hush() {
    reading.current++;
    clearTimeout(stuck.current);
    if (player.current) { player.current.onended = player.current.onerror = player.current.ontimeupdate = null; player.current.pause(); }
    if (canSpeak()) window.speechSynthesis.cancel();
  }

  function say(i: number) {
    setStep(i);
    setWord(-1);
    if (!aloud) return;
    hush();
    const mine = reading.current;
    const list = words(steps[i]!);
    const next = () => {
      if (mine !== reading.current) return;
      setWord(-1);
      if (i + 1 < steps.length) say(i + 1);
      else setSpeaking(false);
    };
    setSpeaking(true);
    // A recorded voice if there is a clip for this sentence, otherwise the phone's own.
    const audio = (player.current ??= new Audio());
    let failed = false;
    const phone = () => {
      if (failed || mine !== reading.current) return;
      failed = true;
      clearTimeout(stuck.current);
      audio.onended = audio.onerror = audio.ontimeupdate = null;
      audio.pause();
      if (!canSpeak()) return setSpeaking(false);
      const u = new SpeechSynthesisUtterance(steps[i]!);
      const v = voice();
      if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = 0.92;
      u.onboundary = (e) => { if (mine === reading.current && (e.name === 'word' || e.name === undefined)) setWord(wordAt(list, e.charIndex)); };
      u.onend = next;
      window.speechSynthesis.speak(u);
    };
    const watch = () => {
      clearTimeout(stuck.current);
      stuck.current = setTimeout(() => (document.hidden ? watch() : phone()), 4000);
    };
    watch();
    audio.src = `voice/${clipName(steps[i]!)}`;
    audio.ontimeupdate = () => {
      if (mine !== reading.current || !audio.duration || !audio.currentTime) return;
      watch();
      setWord(wordDuring(list, audio.currentTime / audio.duration));
    };
    audio.onended = () => { clearTimeout(stuck.current); next(); };
    audio.onerror = phone;
    audio.play().catch(phone);
  }

  function pause() {
    hush();
    setWord(-1);
    setSpeaking(false);
  }

  function go(i: number) {
    if (speaking) say(i);
    else { setStep(i); setWord(-1); }
  }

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
          {words(steps[step]!).map((w, j) => <span key={j} className={j === word ? 'said' : j < word ? 'heard' : undefined}>{w.text} </span>)}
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
          : <button type="button" onClick={() => say(step)}>Read it to me</button>)}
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
