/**
 * Everything the core needs from the outside world. The Mac version (`src/local`) and the AWS version (Stage 4) each
 * provide these, and the core must not notice which it has.
 */

/** One row, shaped like a DynamoDB item so both stores behave alike. */
export interface Item<T = unknown> {
  pk: string;
  sk: string;
  /** Goes up by one on every write. A new item is written expecting version 0. */
  version: number;
  body: T;
  /** Milliseconds since 1970. The store may drop the item after this. */
  expiresAt: number | null;
}

export interface Put {
  pk: string;
  sk: string;
  body: unknown;
  /** The version the writer read. 0 means "must not exist yet". */
  expect: number;
  expiresAt?: number | null;
}

export interface Delete {
  pk: string;
  sk: string;
  expect: number;
}

export interface Store {
  get<T>(pk: string, sk: string): Promise<Item<T> | null>;
  /** Items under `pk` whose `sk` starts with `prefix`, in `sk` order. */
  query<T>(pk: string, prefix: string, opts?: { limit?: number; reverse?: boolean; before?: string }): Promise<Item<T>[]>;
  /** All or nothing: every put and delete happens only if every version still matches. Returns false on a clash. */
  write(puts: Put[], deletes?: Delete[]): Promise<boolean>;
}

/**
 * Sends to the open connections one person has. It only sends: commands come in by HTTP POST. Each connection
 * belongs to one device, and gets a message only if `mayHear` says that device may hear it; a removed device's
 * connections are closed.
 */
export interface Live {
  send(personId: string, message: LiveMessage): void;
}

export type LiveMessage =
  | { t: 'frames'; gameId: string; groupId: string; frames: unknown[] }
  /** New, or changed: a message already shown is replaced by the one with the same id. */
  | { t: 'message'; groupId: string; message: unknown }
  | { t: 'message-gone'; groupId: string; id: string }
  | { t: 'changed'; groupId: string | null }
  | { t: 'nudge'; groupId: string; gameId: string; text: string };

export interface Clock {
  now(): number;
}

export interface Ids {
  /** Short, unique, sortable enough for keys. */
  id(): string;
  /** Long and unguessable, for links and sign-in tokens. URL-safe. */
  secret(): string;
}

/** Wakes the core at a later time, even days ahead. The core is told through `Core.wake(key)`. */
export interface Reminders {
  at(key: string, time: number): Promise<void>;
  cancel(key: string): Promise<void>;
}

export interface Ports {
  store: Store;
  live: Live;
  clock: Clock;
  ids: Ids;
  reminders: Reminders;
}
