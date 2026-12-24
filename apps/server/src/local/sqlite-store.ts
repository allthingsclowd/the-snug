/** The Store port on Node's built-in SQLite. One table, shaped like the DynamoDB table Stage 4 uses. */
import { DatabaseSync } from 'node:sqlite';
import type { Delete, Item, Put, Store } from '../core/ports.ts';

interface Row {
  pk: string;
  sk: string;
  version: number;
  body: string;
  expires_at: number | null;
}

export function sqliteStore(path: string, now: () => number = Date.now): Store & { close(): void } {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS items (
      pk TEXT NOT NULL, sk TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, expires_at INTEGER,
      PRIMARY KEY (pk, sk)
    ) WITHOUT ROWID;
  `);
  const getOne = db.prepare('SELECT * FROM items WHERE pk = ? AND sk = ?');
  const versionOf = db.prepare('SELECT version, expires_at FROM items WHERE pk = ? AND sk = ?');
  const upsert = db.prepare(
    'INSERT INTO items (pk, sk, version, body, expires_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (pk, sk) DO UPDATE SET version = excluded.version, body = excluded.body, expires_at = excluded.expires_at',
  );
  const del = db.prepare('DELETE FROM items WHERE pk = ? AND sk = ?');
  const sweep = db.prepare('DELETE FROM items WHERE expires_at IS NOT NULL AND expires_at < ?');

  const toItem = <T>(row: Row): Item<T> => ({ pk: row.pk, sk: row.sk, version: row.version, body: JSON.parse(row.body) as T, expiresAt: row.expires_at });
  const live = (row: Row | undefined): row is Row => !!row && (row.expires_at === null || row.expires_at >= now());

  return {
    async get<T>(pk: string, sk: string) {
      const row = getOne.get(pk, sk) as Row | undefined;
      return live(row) ? toItem<T>(row) : null;
    },
    async query<T>(pk: string, prefix: string, opts: { limit?: number; reverse?: boolean; before?: string } = {}) {
      // The upper bound is the prefix with its last character bumped: every key that starts with the prefix sorts below it.
      const upper = prefix + '\u{10FFFF}';
      const params: (string | number)[] = [pk, prefix, upper];
      let sql = 'SELECT * FROM items WHERE pk = ? AND sk >= ? AND sk < ?';
      if (opts.before) {
        sql += ' AND sk < ?';
        params.push(opts.before);
      }
      sql += ` ORDER BY sk ${opts.reverse ? 'DESC' : 'ASC'}`;
      if (opts.limit) {
        sql += ' LIMIT ?';
        params.push(opts.limit);
      }
      const rows = db.prepare(sql).all(...params) as unknown as Row[];
      return rows.filter(live).map((r) => toItem<T>(r));
    },
    async write(puts: Put[], deletes: Delete[] = []) {
      // DynamoDB refuses a transaction that names one item twice, so this store does too: it's a bug in the caller.
      const keys = new Set<string>();
      for (const { pk, sk } of [...puts, ...deletes]) {
        const k = JSON.stringify([pk, sk]);
        if (keys.has(k)) throw new Error(`One write names ${pk} ${sk} twice`);
        keys.add(k);
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = (pk: string, sk: string): number => {
          // An item past its expiry counts as gone, as it would in DynamoDB once swept.
          const row = versionOf.get(pk, sk) as { version: number; expires_at: number | null } | undefined;
          return row && (row.expires_at === null || row.expires_at >= now()) ? row.version : 0;
        };
        for (const p of puts) if (current(p.pk, p.sk) !== p.expect) throw new Clashed();
        for (const d of deletes) if (current(d.pk, d.sk) !== d.expect) throw new Clashed();
        // An expired row being replaced keeps counting up from 0, so a reader's version stays meaningful.
        for (const p of puts) upsert.run(p.pk, p.sk, p.expect + 1, JSON.stringify(p.body), p.expiresAt ?? null);
        for (const d of deletes) del.run(d.pk, d.sk);
        db.exec('COMMIT');
        return true;
      } catch (error) {
        db.exec('ROLLBACK');
        if (error instanceof Clashed) return false;
        throw error;
      }
    },
    close() {
      sweep.run(now());
      db.close();
    },
  };
}

class Clashed extends Error {}
