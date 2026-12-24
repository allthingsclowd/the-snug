/** Choosing a line of banter. Who hears it is decided by `tableTone` and `hearsBanter`. */
import type { Rng } from '@snug/engine';
import { CHEEKY, CLEAN } from './banter-lines.ts';
import type { Lines } from './banter-lines.ts';
import { RUDE } from './banter-rude.ts';
import type { Moment } from './moments.ts';
import type { Tone } from './tone.ts';

export const LINES: Record<Tone, Lines> = { clean: CLEAN, cheeky: CHEEKY, rude: RUDE };

/** These are too good to let pass without a word. Everything else gets a line about half the time. */
const ALWAYS: ReadonlySet<Moment> = new Set<Moment>(['game-won', 'all-five-tricks']);

/** A written line for a moment and tone, or null. Clean lines suit children. */
export function banter(moment: Moment, tone: Tone, rng: Rng): string | null {
  if (!ALWAYS.has(moment) && rng.below(2) !== 0) return null;
  const lines = LINES[tone][moment];
  return lines[rng.below(lines.length)] ?? null;
}
