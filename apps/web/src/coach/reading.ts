/**
 * Reads sentences aloud, one after another, lighting up each word: in a recorded voice where there is a clip for the
 * sentence, and otherwise in the device's own.
 */
import { useEffect, useRef, useState } from 'react';
import { useTalkGroup } from '../talk/call.ts';
import { onQuiet } from '../quiet.ts';
import { clipName, wordDuring } from './clips.ts';
import { canSpeak, voice, wordAt, words } from './speech.ts';

export function useReading(steps: string[]) {
  const [step, setStep] = useState(0);
  const [word, setWord] = useState(-1);
  const [speaking, setSpeaking] = useState(false);
  // Which reading is current. A cancelled sentence still reports its end, a moment late, and must be ignored.
  const reading = useRef(0);
  /** One player for every clip: a phone lets it carry on by itself once a tap has started it. */
  const player = useRef<HTMLAudioElement | null>(null);
  /** Gives up on a clip that has stopped moving, such as on a poor connection. */
  const stuck = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inTalk = useTalkGroup() !== null;

  // It would talk over everyone in a voice chat, so it says nothing there unless asked to.
  useEffect(() => { if (inTalk) pause(); }, [inTalk]);
  useEffect(() => () => { hush(); }, []);
  // Another device is in use now, and only that one makes a sound.
  useEffect(() => onQuiet(pause), []);

  /** Stops whatever is being said. Its end may still be reported, a moment late, and is then ignored. */
  function hush() {
    reading.current++;
    clearTimeout(stuck.current);
    if (player.current) { player.current.onended = player.current.onerror = player.current.ontimeupdate = null; player.current.pause(); }
    if (canSpeak()) window.speechSynthesis.cancel();
  }

  function pause() {
    hush();
    setWord(-1);
    setSpeaking(false);
  }

  /** Shows a step without a word. */
  function show(i: number) {
    setStep(i);
    setWord(-1);
  }

  /** Reads from this step to the last. */
  function read(i: number) {
    show(i);
    hush();
    const mine = reading.current;
    const list = words(steps[i]!);
    const next = () => {
      if (mine !== reading.current) return;
      setWord(-1);
      if (i + 1 < steps.length) read(i + 1);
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

  return { step, word, speaking, inTalk, read, show, pause };
}
