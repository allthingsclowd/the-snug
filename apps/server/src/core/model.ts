/** What the core keeps, and where. See the table in the Stage 1 design: one table, keyed like DynamoDB. */
import type { BotLevel, Options, Seat } from '@snug/engine';
import type { Dial, Tone } from '@snug/dealer';

export const key = {
  person: (p: string) => `PERSON#${p}`,
  token: (hash: string) => `TOKEN#${hash}`,
  group: (g: string) => `GROUP#${g}`,
  pair: (g: string, a: string, b: string) => `PAIR#${g}#${[a, b].sort().join('#')}`,
  game: (id: string) => `GAME#${id}`,
  invite: (hash: string) => `INVITE#${hash}`,
  /** One row for each group, so whoever runs The Snug can find them all. */
  groups: 'GROUPS',
  meta: 'META',
} as const;

export interface Settings {
  /** The roughest the dealer may be when this person is at the table. Starts at cheeky. */
  tone: Tone;
  dial: Dial;
  /** IANA name, such as Europe/Dublin. Reminders wait for this person's morning. */
  timeZone: string;
  /** Local hours, 0–23. No reminders from `quietFrom` until `quietUntil`. */
  quietFrom: number;
  quietUntil: number;
  /** Play the table back more slowly. */
  slower: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  tone: 'cheeky', dial: 'friendly', timeZone: 'Europe/London', quietFrom: 21, quietUntil: 9, slower: false,
};

export interface Profile {
  id: string;
  name: string;
  /** Runs The Snug: made by the first-start link. See `isOwner` for when that counts. */
  owner: boolean;
  /**
   * The last group they left, or that closed around them. Someone who was let in once may still start a group, on a phone
   * that reached this one. Being put out clears it.
   */
  lastGroup?: string;
  settings: Settings;
  createdAt: number;
}

export interface Device {
  id: string;
  personId: string;
  label: string;
  /** Waiting for approval from the person's other device, or from an organiser for one group. */
  pending: boolean;
  /** 'all', or only these groups: a "new phone" link made by an organiser reaches only that organiser's group. */
  groups: 'all' | string[];
  /** Groups this device has lost, because a new phone took its place there. */
  lost: string[];
  createdAt: number;
  lastSeen: number;
  /** The hash of this device's sign-in token, so removing the device removes the token too. Never sent out. */
  tokenHash?: string;
  /** For a "new phone": the organiser whose link it came by. It can be let in only while they still are the organiser. */
  sentBy?: string | null;
  /** For a second device by an organiser's link: the group it was made in. It, too, can be let in only while `sentBy` runs that. */
  sentIn?: string;
}

export interface TokenBody {
  personId: string;
  deviceId: string;
}

export interface Member {
  personId: string;
  /** The only id anyone else in the group is ever shown. Different in every group. */
  memberId: string;
  name: string;
  status: 'waiting' | 'active';
  joinedAt: number;
}

export interface GroupInfo {
  id: string;
  name: string;
  organiser: string;
  members: Member[];
  tone: Tone;
  kids: boolean;
  houseRules: Record<string, Options>;
  /** Voice chat is on. Missing until the organiser first says so, which means off. */
  talk?: boolean;
  createdAt: number;
}

/** A person's own record of a group they're in. */
export interface Membership {
  groupId: string;
  memberId: string;
  muted: boolean;
}

export type Pace = 'live' | 'slow';

export interface SeatInfo {
  /** A person, by member id, or a computer player. */
  memberId: string | null;
  bot: BotLevel | null;
  name: string;
  /** The computer is minding this person's hand. */
  minded: boolean;
  lastActed: number;
}

export interface Recent {
  seq: number;
  at: number;
  /** Public events only: what everyone at the table saw. */
  events: unknown[];
  line: string | null;
}

export interface GameRecord {
  id: string;
  groupId: string;
  gameId: string;
  rulesVersion: number;
  pace: Pace;
  seats: SeatInfo[];
  seq: number;
  state: unknown;
  recent: Recent[];
  createdAt: number;
  updatedAt: number;
  /** When it became the current player's turn. */
  turnSince: number;
}

export interface GameSummary {
  id: string;
  gameId: string;
  name: string;
  pace: Pace;
  seats: { memberId: string | null; name: string; bot: boolean }[];
  /** Member ids whose go it is. */
  turn: string[];
  over: boolean;
  /** Who won, in words. */
  result: string | null;
  last: string | null;
  updatedAt: number;
}

export interface InviteBody {
  kind: 'owner' | 'join' | 'new-phone' | 'device';
  /** For join and new-phone, and for device when an organiser made the link. */
  groupId: string | null;
  /** The name the organiser typed, for join. */
  name: string;
  /** For new-phone: whose place. For device: whose second device. */
  personId: string | null;
  createdBy: string | null;
  /** For device: the groups the device that made the link has lost. The new device never reaches them either. */
  lost?: string[];
  createdAt: number;
  /** When it stops working. Without one, a week after it was made. */
  expiresAt?: number;
  /** For join: the group's own record of this link. */
  recordId?: string;
}

/** What a group keeps about each invite link it made, so the organiser can see who is still to come. Never the link. */
export interface InviteRecord {
  id: string;
  name: string;
  /** Finds the invite itself, to cancel it. Never sent out. */
  hash: string;
  createdAt: number;
  expiresAt: number;
  joined: boolean;
}

export interface ReadMark {
  at: number;
}

export const DAY = 86_400_000;
/** A live game: after this long, another player may ask the computer to mind a quiet player's hand. */
export const QUIET_LIVE = 90_000;
export const QUIET_SLOW = DAY;
/** Invites stop working after a week. */
export const INVITE_LIFE = 7 * DAY;
/** Unless the organiser asks for a week, a link is for someone who is ready to play now. */
export const INVITE_NOW = 240_000;
/** Finished games go after 30 days. */
export const FINISHED_LIFE = 30 * DAY;

export type { Seat };
