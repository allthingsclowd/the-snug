import { describe, expect, it } from 'vitest';
import { GAMES } from '@snug/engine';
import { HOW } from '../src/coach/rules-text.ts';
import { clipName, coachLines, wordDuring } from '../src/coach/clips.ts';
import { BOTH_PAIRS, bothLines } from '../src/coach/both-lines.ts';
import { words } from '../src/coach/speech.ts';
import { otherWord, wordFor } from '../src/device.ts';

describe('the coach', () => {
  it('has rules to explain for every game', () => {
    for (const g of GAMES) expect(HOW[g.id]?.length, g.id).toBeGreaterThan(2);
  });
  it('splits a sentence into words, each knowing where it starts, for highlighting as it is spoken', () => {
    expect(words('Each trick is worth five.')).toEqual([
      { text: 'Each', at: 0 }, { text: 'trick', at: 5 }, { text: 'is', at: 11 }, { text: 'worth', at: 14 }, { text: 'five.', at: 20 },
    ]);
  });
  it('names each clip after its words, so a changed sentence never plays an old recording', () => {
    const lines = GAMES.flatMap((g) => coachLines(g.id));
    expect(new Set(lines.map(clipName)).size).toBe(new Set(lines).size);
    expect(clipName('One.')).not.toBe(clipName('One!'));
    expect(clipName('One.')).toMatch(/^[0-9a-f]{16}\.mp3$/);
  });
  it('lights the words in order through a clip, from the first to the last', () => {
    const list = words('First, the long explanation. Then go.');
    const at = Array.from({ length: 101 }, (_, i) => wordDuring(list, i / 100));
    expect(at[0]).toBe(0);
    expect(at[100]).toBe(list.length - 1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
});

describe('the page about playing on two devices', () => {
  it('has a recording made of every sentence it can say', () => {
    const recorded = new Set(BOTH_PAIRS.flatMap(([has, adding]) => bothLines(has, adding)));
    const labels = ['iPhone', 'Android phone', 'iPad', 'Android tablet', 'Mac', 'Computer'];
    for (const here of labels) {
      const [me, other] = [wordFor(here), otherWord(here)];
      for (const line of [...bothLines(me, other), ...bothLines(other, me)]) expect(recorded.has(line), `${here}: ${line}`).toBe(true);
    }
  });
});
