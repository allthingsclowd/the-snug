/** Copies the database while the server runs. SQLite makes the copy itself, so it is never half-way through a write. */
import { chmodSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const NIGHTLY = /^snug-\d{4}-\d{2}-\d{2}\.sqlite$/;

/**
 * Writes `<data>/backups/<name>.sqlite`, checks it reads back, and keeps the newest `keep` nightly copies. Without a
 * name it is tonight's copy. Returns the file it made.
 */
export function backUp(data: string, opts: { name?: string; keep?: number; now?: Date } = {}): string {
  const dir = join(data, 'backups');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${opts.name ?? `snug-${(opts.now ?? new Date()).toISOString().slice(0, 10)}`}.sqlite`);
  const part = `${file}.part`;
  rmSync(part, { force: true });
  const db = new DatabaseSync(join(data, 'snug.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    db.prepare('VACUUM INTO ?').run(part);
  } finally {
    db.close();
  }
  chmodSync(part, 0o600);
  const copy = new DatabaseSync(part, { readOnly: true });
  try {
    const { quick_check } = copy.prepare('PRAGMA quick_check').get() as { quick_check: string };
    if (quick_check !== 'ok') throw new Error('The copy does not read back');
  } finally {
    copy.close();
  }
  renameSync(part, file);
  const nights = readdirSync(dir).filter((f) => NIGHTLY.test(f)).sort();
  for (const old of nights.slice(0, Math.max(0, nights.length - (opts.keep ?? 7)))) rmSync(join(dir, old));
  return file;
}
