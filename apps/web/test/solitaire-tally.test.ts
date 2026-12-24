import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tally } from '../src/table/boards/solitaire-tally.ts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});
const at = (dealId: number, moveCount: number, winner: number | null = null) => tally({ dealId, moveCount, winner });

describe('the count of Solitaire games', () => {
  it('counts a deal once, from its first move, and a win once', () => {
    expect(at(1, 0)).toMatchObject({ played: 0, won: 0 });
    at(1, 1); at(1, 2); at(1, 0);
    expect(at(1, 90, 0)).toMatchObject({ played: 1, won: 1 });
    expect(at(1, 90, 0)).toMatchObject({ played: 1, won: 1 });
    expect(at(2, 1)).toMatchObject({ played: 2, won: 1 });
  });
  it('carries on without counting when the phone keeps nothing', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(at(1, 1)).toBeNull();
    vi.stubGlobal('localStorage', { getItem: () => 'nonsense', setItem: () => {} });
    expect(at(1, 1)).toBeNull();
  });
});
