/** The small local ports and the SQLite store. */
import { describe, expect, it } from 'vitest';
import type { Store } from '../src/core/index.ts';
import { localReminders } from '../src/local/parts.ts';
import { sqliteStore } from '../src/local/sqlite-store.ts';

describe('local reminders', () => {
  it('keeps a reminder when another write clashes with setting it', async () => {
    const store = sqliteStore(':memory:');
    let clashes = 1;
    // A store that loses the first write that would set a reminder, as if another write got there first.
    const flaky: Store = {
      get: (pk, sk) => store.get(pk, sk),
      query: (pk, prefix, opts) => store.query(pk, prefix, opts),
      write: async (puts, deletes) => (puts.length && clashes-- > 0 ? false : store.write(puts, deletes)),
    };
    let now = 1_000;
    const fired: string[] = [];
    const reminders = localReminders(flaky, { now: () => now }, async (key) => void fired.push(key));
    await reminders.at('nudge:g:1:0:1', 2_000);
    now = 3_000;
    await reminders.tick();
    reminders.stop();
    expect(fired).toEqual(['nudge:g:1:0:1']);
  });
});
