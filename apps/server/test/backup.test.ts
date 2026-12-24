import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backUp } from '../src/local/backup.ts';
import { sqliteStore } from '../src/local/sqlite-store.ts';

describe('the nightly copy', () => {
  it('holds everything written so far while the server still has the file open', async () => {
    const data = mkdtempSync(join(tmpdir(), 'snug-data-'));
    const store = sqliteStore(join(data, 'snug.sqlite'));
    for (let i = 0; i < 200; i++) await store.write([{ pk: 'A', sk: String(i), body: { i }, expect: 0 }]);
    const file = backUp(data);
    await store.write([{ pk: 'A', sk: 'later', body: 1, expect: 0 }]);
    const copy = sqliteStore(file);
    expect((await copy.query('A', '')).length).toBe(200);
    expect(statSync(file).mode & 0o077).toBe(0);
    copy.close();
    store.close();
  });

  it('keeps seven nights, and leaves other files alone', () => {
    const data = mkdtempSync(join(tmpdir(), 'snug-data-'));
    sqliteStore(join(data, 'snug.sqlite')).close();
    backUp(data, { name: 'before-update' });
    writeFileSync(join(data, 'backups', 'notes.txt'), '');
    for (let d = 1; d <= 9; d++) backUp(data, { now: new Date(Date.UTC(2026, 11, 20 + d)) });
    const nights = readdirSync(join(data, 'backups')).sort();
    expect(nights).toEqual(['before-update.sqlite', 'notes.txt', ...[23, 24, 25, 26, 27, 28, 29].map((d) => `snug-2026-12-${d}.sqlite`)]);
  });
});
