/** Recorded clips for the coach: one per sentence, named after its words, so a changed sentence never plays an old clip. */
import { GAMES } from '@snug/engine';
import { HOW } from './rules-text.ts';

/** Everything the coach says about a game, in order. */
export function coachLines(gameId: string, name = GAMES.find((g) => g.id === gameId)?.name ?? 'the game'): string[] {
  return [`Welcome to ${name}${/[?!]$/.test(name) ? '' : '.'} Here’s how it goes.`, ...(HOW[gameId] ?? [])];
}

/** A short, steady name for a sentence (FNV-1a, twice over). Not a secret, only a label. */
export function clipName(text: string): string {
  const run = (seed: number) => {
    let h = seed >>> 0;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  };
  return `${run(0x811c9dc5)}${run(0x1b873593)}.mp3`;
}

/**
 * Which word is being said `done` (0 to 1) of the way through a clip. Long words take longer, and there's a breath
 * after a comma or a full stop. Close enough to follow along by, with no timings to store.
 */
export function wordDuring(words: { text: string }[], done: number): number {
  const weight = words.map(({ text }) => text.length + 2 + (/[.?!:]$/.test(text) ? 7 : /[,;]$/.test(text) ? 4 : 0));
  // The breath after the last word is silence at the end of the clip.
  const total = weight.reduce((a, b) => a + b, 0);
  let sum = 0;
  for (let i = 0; i < weight.length; i++) {
    sum += weight[i]!;
    if (done * total < sum) return i;
  }
  return words.length - 1;
}
