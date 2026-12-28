/** The coach's voice and its settings. Speech is the phone's own (speechSynthesis): nothing is sent anywhere. */
import { changed } from '../table/kept.ts';

export type Word = { text: string; at: number };

/** Each word of a sentence, with where it starts, so the word being spoken can be lit up. */
export function words(sentence: string): Word[] {
  return [...sentence.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index }));
}

/** The index of the word that starts at or before this character. */
export function wordAt(list: Word[], charIndex: number): number {
  let i = 0;
  while (i + 1 < list.length && list[i + 1]!.at <= charIndex) i++;
  return i;
}

export type CoachWhen = 'first' | 'always' | 'off';
const WHEN = 'snug-coach';
const DONE = 'snug-coached';
const VOICE = 'snug-coach-voice';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private browsing: the coach just asks again */ }
}

export const coachWhen = (): CoachWhen => (read(WHEN) as CoachWhen | null) ?? 'first';
export const setCoachWhen = (when: CoachWhen): void => write(WHEN, when);
export const coachSpeaks = (): boolean => read(VOICE) !== 'off';
export const setCoachSpeaks = (on: boolean): void => write(VOICE, on ? 'on' : 'off');

export function coached(): string[] {
  try { return JSON.parse(read(DONE) ?? '[]') as string[]; } catch { return []; }
}
/** Adds games the coach has explained, here or on another of this person's devices. */
export const setCoached = (ids: string[]): void => write(DONE, JSON.stringify([...new Set([...coached(), ...ids])]));
export function markCoached(gameId: string): void {
  if (coached().includes(gameId)) return;
  setCoached([gameId]);
  changed();
}
export function shouldCoach(gameId: string): boolean {
  const when = coachWhen();
  return when === 'always' || (when === 'first' && !coached().includes(gameId));
}

export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Pick a clear English voice, Irish or British first. */
export function voice(): SpeechSynthesisVoice | undefined {
  const all = window.speechSynthesis.getVoices();
  return all.find((v) => v.lang === 'en-IE') ?? all.find((v) => v.lang === 'en-GB') ?? all.find((v) => v.lang.startsWith('en'));
}
