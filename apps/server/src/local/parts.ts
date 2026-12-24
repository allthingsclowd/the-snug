/** The small local ports: a clock the test panel can skip forward, random ids, and reminders on a timer. */
import { randomBytes } from 'node:crypto';
import { report } from '../core/errors.ts';
import type { Clock, Ids, Reminders, Store } from '../core/ports.ts';

export interface TestClock extends Clock {
  /** Pretend time has passed. Only the test panel calls this. */
  skip(ms: number): void;
}

export function localClock(): TestClock {
  let offset = 0;
  return { now: () => Date.now() + offset, skip: (ms) => void (offset += ms) };
}

export function localIds(): Ids {
  return {
    // 64 bits of randomness, as 13 base-36 characters: plenty for keys in one family's server.
    id: () => randomBytes(8).readBigUInt64BE().toString(36).padStart(13, '0'),
    secret: () => randomBytes(32).toString('base64url'),
  };
}

/**
 * Reminders kept in the store, so they survive a restart, and checked every few seconds. `tick()` also runs straight
 * after the test panel skips time forward.
 */
export function localReminders(store: Store, clock: Clock, wake: (key: string) => Promise<void>): Reminders & { tick(): Promise<void>; stop(): void } {
  const PK = 'REMINDERS';
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = clock.now();
      for (const item of await store.query<{ key: string; at: number }>(PK, 'AT#')) {
        if (item.body.at > now) break;
        if (await store.write([], [{ pk: item.pk, sk: item.sk, expect: item.version }])) await wake(item.body.key).catch((e) => report('a reminder', e));
      }
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick().catch((e) => report('checking reminders', e)), 5_000);
  timer.unref();
  const skOf = (key: string, at: number) => `AT#${String(at).padStart(15, '0')}#${key}`;
  return {
    async at(key, time) {
      // Another write to the same reminder may get there first: cancel and try again, so none is lost.
      for (let i = 0; i < 8; i++) {
        await this.cancel(key);
        const index = await store.get(PK, `KEY#${key}`);
        const written = await store.write([
          { pk: PK, sk: skOf(key, time), body: { key, at: time }, expect: 0 },
          { pk: PK, sk: `KEY#${key}`, body: { sk: skOf(key, time) }, expect: index?.version ?? 0 },
        ]);
        if (written) return;
      }
      throw new Error(`Could not set the reminder ${key}`);
    },
    async cancel(key) {
      const index = await store.get<{ sk: string }>(PK, `KEY#${key}`);
      if (!index) return;
      const at = await store.get(PK, index.body.sk);
      await store.write([], [{ pk: PK, sk: index.sk, expect: index.version }, ...(at ? [{ pk: PK, sk: at.sk, expect: at.version }] : [])]);
    },
    tick,
    stop: () => clearInterval(timer),
  };
}
