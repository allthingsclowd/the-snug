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

describe('the SQLite store', () => {
  it('refuses one write that names the same item twice, as DynamoDB does', async () => {
    const store = sqliteStore(':memory:');
    await expect(store.write([
      { pk: 'A', sk: '1', body: 1, expect: 0 },
      { pk: 'A', sk: '1', body: 2, expect: 0 },
    ])).rejects.toThrow(/twice/);
    await expect(store.write([{ pk: 'A', sk: '1', body: 1, expect: 0 }], [{ pk: 'A', sk: '1', expect: 0 }])).rejects.toThrow(/twice/);
    expect(await store.get('A', '1')).toBeNull();
    expect(await store.write([{ pk: 'A', sk: '1', body: 1, expect: 0 }, { pk: 'A', sk: '2', body: 2, expect: 0 }])).toBe(true);
  });
});
