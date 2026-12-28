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
  /** What follows this person between their devices has changed. */
  | { t: 'progress'; rev: number }
  /** The device this person touched last. The others keep quiet. */
  | { t: 'here'; device: string }
  | { t: 'nudge'; groupId: string; gameId: string; text: string }
  /** Who is in the group's voice chat. A later one has a higher `at`. */
  | { t: 'talk'; groupId: string; at: number; people: PublicTalker[] }
  /** From one phone in a voice chat to another, so that they can connect. */
  | { t: 'signal'; groupId: string; from: string; to: string; signals: unknown[] };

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

/** One phone in a voice chat. */
export interface Talker {
  /** New each time a phone joins, so nothing meant for an earlier visit reaches this one. */
  id: string;
  personId: string;
  memberId: string;
  deviceId: string;
  /** Its microphone is on. */
  mic: boolean;
  /** When it was last heard from. */
  seen: number;
}

/** What the rest of the group sees of one. */
export type PublicTalker = Pick<Talker, 'id' | 'memberId' | 'mic'> & { name: string };

/** Who is in one group's voice chat. */
export interface Talking {
  /** When it last changed. Always later than the change before. */
  at: number;
  /** In the order they joined. */
  people: Talker[];
}

/** Somewhere a phone may ask for help with reaching another, as browsers want it. */
export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface Ports {
  store: Store;
  live: Live;
  clock: Clock;
  ids: Ids;
  reminders: Reminders;
  /**
   * Who is in each group's voice chat at this moment, by group. The core changes it in place, and nothing about a voice
   * chat is ever stored, so voice chat needs what `local` is: one process, always running, that everyone is connected to.
   */
  talking: Map<string, Talking>;
  iceServers(): IceServer[];
}
