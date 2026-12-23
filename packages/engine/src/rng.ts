/** Where chance comes from. The rules never call Math.random, so a real game can use the operating system's
 *  cryptographic source and a test can replay exactly the same shuffle. */
export interface Rng {
  /** A whole number from 0 up to, but not including, `n`. Every value is equally likely. */
  below(n: number): number;
}

export function cryptoRng(): Rng {
  const buffer = new Uint32Array(1);
  return {
    below(n) {
      if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError(`below(${n})`);
      // Throw away the uneven tail, so small numbers aren't very slightly more likely than large ones.
      const limit = 2 ** 32 - (2 ** 32 % n);
      do crypto.getRandomValues(buffer); while (buffer[0]! >= limit);
      return buffer[0]! % n;
    },
  };
}

/** Repeatable chance for tests and for computer players thinking ahead. Never used to shuffle a real game. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    below(n) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
    },
  };
}

/** Fisher–Yates. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.below(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
