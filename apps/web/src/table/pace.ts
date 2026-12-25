/** How long each step stays on show before the next, so people can follow what the others do. */
export type Beat = 'step' | 'won' | 'deal-over';

const MS: Record<Beat, number> = { step: 1800, won: 4500, 'deal-over': 6000 };

/** Browser tests of several people at once set this, as they have nobody who needs time to read. Nothing in the app does. */
const noWait = (): boolean => (globalThis as { snugNoWait?: boolean }).snugNoWait === true;

/** A moment to look at something, within one step. */
export const look = (ms: number): number => (noWait() ? 0 : ms);

export const hold = (beat: Beat, slower: boolean): number => (noWait() ? 0 : slower ? Math.round(MS[beat] * 1.6) : MS[beat]);
