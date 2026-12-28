/** Signing in, people's own settings and devices, and invites. */
import { createHash } from 'node:crypto';
import { HttpError, badRequest, forbidden, notFound, signedOut } from './errors.ts';
import { DAY, DEFAULT_SETTINGS, INVITE_LIFE, key } from './model.ts';
import type { Device, GroupInfo, InviteBody, InviteRecord, Member, Membership, Profile, Settings, TokenBody } from './model.ts';
import type { Item, LiveMessage, Ports } from './ports.ts';
import { Batch, body, retrying } from './repo.ts';

export const hash = (secret: string): string => createHash('sha256').update(secret).digest('hex');

export interface Who {
  person: Profile;
  device: Device;
}

/** Who a sign-in token belongs to, or null. A device waiting for approval is still signed in, so it can show "waiting". */
export async function signIn(ports: Ports, token: string | null): Promise<Who | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const t = await body<TokenBody>(ports.store, key.token(hash(token)), 'DEVICE');
  if (!t) return null;
  const [person, device] = await Promise.all([
    body<Profile>(ports.store, key.person(t.personId), 'PROFILE'),
    body<Device>(ports.store, key.person(t.personId), `DEVICE#${t.deviceId}`),
  ]);
  if (!person || !device) return null;
  return { person, device };
}

/** Keeps the day a device was last used. Not worth trying again if something else changed the device just then. */
export async function noteSeen(ports: Ports, who: Who): Promise<void> {
  const now = ports.clock.now();
  if (now - who.device.lastSeen < DAY) return;
  const item = await ports.store.get<Device>(key.person(who.person.id), `DEVICE#${who.device.id}`);
  if (item) await ports.store.write([{ pk: item.pk, sk: item.sk, body: { ...item.body, lastSeen: now }, expect: item.version }]);
}

export function needWho(who: Who | null): Who {
  if (!who) throw signedOut();
  return who;
}

/** May this device see this group at all? */
export const deviceReaches = (device: Device, groupId: string): boolean =>
  !device.pending && !device.lost.includes(groupId) && (device.groups === 'all' || device.groups.includes(groupId));

/**
 * Who a live message is for: the devices that reach a group, every device a person has (null), or 'own', only those that
 * have been let in to everything of theirs.
 */
export type Audience = string | null | 'own';
export const audienceOf = (m: LiveMessage): Audience => (m.t === 'here' || m.t === 'progress' ? 'own' : m.groupId);

/** What the live channel may send one device: a message about this group, or a group-less "something changed". */
export type Hearing = 'hears' | 'not' | 'gone';

/**
 * Checked before each live message reaches each connection, on a fresh read of the device, so a phone that has just
 * lost a group, or is still waiting, hears nothing about it. A device waiting for approval hears only group-less
 * messages. 'gone' means the device was removed: close its connections.
 */
export async function mayHear(ports: Ports, personId: string, deviceId: string, audience: Audience): Promise<Hearing> {
  const device = await body<Device>(ports.store, key.person(personId), `DEVICE#${deviceId}`);
  if (!device) return 'gone';
  if (audience === null) return 'hears';
  return (audience === 'own' ? isMain(device) : deviceReaches(device, audience)) ? 'hears' : 'not';
}

/** A phone that reaches everything its person has, not a "new phone" that some organiser let into one group. */
export const isMain = (device: Device): boolean => !device.pending && device.groups === 'all';

/**
 * Whether to trust this phone with the powers of whoever runs The Snug. Any organiser can make a "new phone" link for
 * somebody in their group, so a phone that came that way never has them.
 */
export const isOwner = (who: Who): boolean => who.person.owner && isMain(who.device);

/**
 * The one check every group route goes through. Anyone who isn't an active member, on a device that reaches the
 * group, is told it doesn't exist.
 */
export async function requireMember(ports: Ports, who: Who | null, groupId: string): Promise<{ group: Item<GroupInfo>; me: Member }> {
  const w = needWho(who);
  if (!deviceReaches(w.device, groupId)) throw notFound();
  const group = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
  const me = group?.body.members.find((m) => m.personId === w.person.id && m.status === 'active');
  if (!group || !me) throw notFound();
  return { group, me };
}

export async function requireOrganiser(ports: Ports, who: Who | null, groupId: string) {
  const found = await requireMember(ports, who, groupId);
  if (found.group.body.organiser !== found.me.personId) throw forbidden();
  return found;
}

function newDevice(ports: Ports, personId: string, label: string, over: Partial<Device> = {}): Device {
  const now = ports.clock.now();
  return { id: ports.ids.id(), personId, label, pending: false, groups: 'all', lost: [], createdAt: now, lastSeen: now, ...over };
}

/** Writes a device and its token into the batch, and returns the token to hand to the browser once. */
function issue(ports: Ports, batch: Batch, device: Device): string {
  const token = ports.ids.secret();
  batch.put(null, key.person(device.personId), `DEVICE#${device.id}`, { ...device, tokenHash: hash(token) });
  batch.put(null, key.token(hash(token)), 'DEVICE', { personId: device.personId, deviceId: device.id } satisfies TokenBody);
  return token;
}

const cleanName = (raw: unknown): string => {
  const name = typeof raw === 'string' ? raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  if (!name || [...name].length > 40) throw badRequest('Please give a name of up to 40 letters');
  return name;
};
export { cleanName };

// ---------- Invites ----------

/** First start: if nobody owns this server yet, make the one-time owner link. Returns its secret, or null if owned. */
export async function ownerInvite(ports: Ports): Promise<string | null> {
  const meta = await ports.store.get<{ owner: string | null; ownerInvite: string | null }>(key.meta, 'OWNER');
  if (meta?.body.owner) return null;
  // A fresh secret each start: the previous unused one stops working.
  const secret = ports.ids.secret();
  const batch = new Batch();
  if (meta?.body.ownerInvite) {
    const old = await ports.store.get(key.invite(meta.body.ownerInvite), 'INVITE');
    if (old) batch.remove(old);
  }
  const invite: InviteBody = { kind: 'owner', groupId: null, name: 'Owner', personId: null, createdBy: null, createdAt: ports.clock.now() };
  batch.put(null, key.invite(hash(secret)), 'INVITE', invite);
  batch.put(meta, key.meta, 'OWNER', { owner: null, ownerInvite: hash(secret) });
  await batch.commit(ports.store);
  return secret;
}

const endOf = (invite: InviteBody): number => invite.expiresAt ?? invite.createdAt + INVITE_LIFE;

async function liveInvite(ports: Ports, secret: unknown): Promise<Item<InviteBody>> {
  if (typeof secret !== 'string' || secret.length < 20 || secret.length > 200) throw notFound();
  const item = await ports.store.get<InviteBody>(key.invite(hash(secret)), 'INVITE');
  if (!item || ports.clock.now() > endOf(item.body)) throw new HttpError(404, 'This invite has been used or has run out. Ask for a new one.');
  // A link into a group is good only while whoever made it runs the group. Someone put out can't use one they kept.
  if (item.body.groupId) {
    const group = await body<GroupInfo>(ports.store, key.group(item.body.groupId), 'INFO');
    const gone = item.body.personId && !group?.members.some((m) => m.personId === item.body.personId && m.status === 'active');
    if (!group || gone || group.organiser !== item.body.createdBy) throw new HttpError(404, 'This invite no longer works. Ask for a new one.');
  }
  return item;
}

/** What the join page shows before anyone taps "Sit down". Looking doesn't use the invite up. */
export async function peekInvite(ports: Ports, secret: unknown, who: Who | null = null) {
  const { body: invite } = await liveInvite(ports, secret);
  const group = invite.groupId ? await body<GroupInfo>(ports.store, key.group(invite.groupId), 'INFO') : null;
  const by = group?.members.find((m) => m.personId === invite.createdBy)?.name ?? null;
  // Someone in the group already: this phone can't also be the person the link is for.
  const already = invite.kind === 'join' ? placeOf(group, who)?.name ?? null : takenBy(who);
  // Time left, not the time it ends: phones' clocks disagree.
  return { kind: invite.kind, name: invite.name, group: group?.name ?? null, by, already, left: Math.max(0, endOf(invite) - ports.clock.now()) };
}

/** The place this phone's person has in a group already. A phone still waiting to be approved is nobody's yet. */
const placeOf = (group: GroupInfo | null, who: Who | null): Member | undefined =>
  who && !who.device.pending ? group?.members.find((m) => m.personId === who.person.id) : undefined;

/** Whose phone this is, if using a link that signs a phone in afresh would sign them out of it. */
const takenBy = (who: Who | null): string | null => (who && !who.device.pending ? who.person.name : null);

/**
 * The tap on "Sit down". Uses the invite up and signs this browser in. Someone already signed in on their main phone
 * who opens a group invite joins as themselves: no new person, and no new token (`token` is null). `name` is the
 * owner's own name, for the first-start link only.
 */
export async function sitDown(ports: Ports, secret: unknown, label: string, who: Who | null, name?: unknown): Promise<{ token: string | null; waiting: boolean }> {
  return retrying(async () => {
    const item = await liveInvite(ports, secret);
    const invite = item.body;
    const batch = new Batch().remove(item);
    const now = ports.clock.now();
    const deviceLabel = label.slice(0, 60) || 'A phone';

    if (invite.kind === 'owner') {
      const meta = await ports.store.get<{ owner: string | null }>(key.meta, 'OWNER');
      if (meta?.body.owner) throw notFound();
      const ownerName = name === undefined || name === null || name === '' ? 'Owner' : cleanName(name);
      const person: Profile = { id: ports.ids.id(), name: ownerName, owner: true, settings: DEFAULT_SETTINGS, createdAt: now };
      batch.put(null, key.person(person.id), 'PROFILE', person);
      batch.put(meta, key.meta, 'OWNER', { owner: person.id, ownerInvite: null });
      const token = issue(ports, batch, newDevice(ports, person.id, deviceLabel));
      await batch.commit(ports.store);
      return { token, waiting: false };
    }

    if (invite.kind === 'join') {
      const group = await ports.store.get<GroupInfo>(key.group(invite.groupId!), 'INFO');
      if (!group) throw notFound();
      // Before anything is written, so the link still works on the right phone.
      const here = placeOf(group.body, who);
      if (here) throw new HttpError(409, `This phone is already ${here.name}’s. Open the link on ${invite.name}’s phone: it hasn’t been used up.`);
      const record = invite.recordId ? await ports.store.get<InviteRecord>(key.group(group.body.id), `INVITE#${invite.recordId}`) : null;
      if (record) batch.put(record, record.pk, record.sk, { ...record.body, joined: true });
      if (who && !who.device.pending) {
        const member: Member = { personId: who.person.id, memberId: ports.ids.id(), name: invite.name, status: 'waiting', joinedAt: now };
        const ms = await ports.store.get(key.person(who.person.id), `GROUP#${group.body.id}`);
        // The group reaches this phone, even one that lost it to a newer phone before, or that reached only another group.
        // No other phone of theirs gets it back: the lost one may be in a stranger's pocket.
        const device = await ports.store.get<Device>(key.person(who.person.id), `DEVICE#${who.device.id}`);
        if (!device) throw notFound();
        const { groups, lost } = device.body;
        batch.put(device, device.pk, device.sk, { ...device.body, groups: groups === 'all' ? groups : [...new Set([...groups, group.body.id])], lost: lost.filter((g) => g !== group.body.id) });
        batch.put(ms, key.person(who.person.id), `GROUP#${group.body.id}`, { groupId: group.body.id, memberId: member.memberId, muted: false } satisfies Membership);
        batch.put(group, key.group(group.body.id), 'INFO', { ...group.body, members: [...group.body.members, member] });
        await batch.commit(ports.store);
        notifyGroup(ports, group.body, group.body.id);
        return { token: null, waiting: true };
      }
      const person: Profile = { id: ports.ids.id(), name: invite.name, owner: false, settings: DEFAULT_SETTINGS, createdAt: now };
      const member: Member = { personId: person.id, memberId: ports.ids.id(), name: invite.name, status: 'waiting', joinedAt: now };
      batch.put(null, key.person(person.id), 'PROFILE', person);
      batch.put(null, key.person(person.id), `GROUP#${group.body.id}`, { groupId: group.body.id, memberId: member.memberId, muted: false } satisfies Membership);
      batch.put(group, key.group(group.body.id), 'INFO', { ...group.body, members: [...group.body.members, member] });
      const token = issue(ports, batch, newDevice(ports, person.id, deviceLabel));
      await batch.commit(ports.store);
      notifyGroup(ports, group.body, group.body.id);
      return { token, waiting: true };
    }

    const taken = takenBy(who);
    if (taken) throw new HttpError(409, `This phone is already ${taken}’s, and this link would sign them out of it. Open it on the other phone: it hasn’t been used up.`);

    if (invite.kind === 'new-phone') {
      // Reaches this one group only, and only once the organiser confirms. Never the person's other groups.
      const device = newDevice(ports, invite.personId!, deviceLabel, { pending: true, groups: [invite.groupId!], sentBy: invite.createdBy });
      const token = issue(ports, batch, device);
      await batch.commit(ports.store);
      const group = await body<GroupInfo>(ports.store, key.group(invite.groupId!), 'INFO');
      if (group) ports.live.send(group.organiser, { t: 'changed', groupId: group.id });
      return { token, waiting: true };
    }

    // A person's second device. Whoever made the link, only their own first one can approve it.
    const device = newDevice(ports, invite.personId!, deviceLabel, {
      pending: true, lost: invite.lost ?? [], ...(invite.groupId ? { sentBy: invite.createdBy, sentIn: invite.groupId } : {}),
    });
    const token = issue(ports, batch, device);
    await batch.commit(ports.store);
    ports.live.send(invite.personId!, { t: 'changed', groupId: null });
    return { token, waiting: true };
  });
}

export async function makeInvite(ports: Ports, invite: Omit<InviteBody, 'createdAt'>): Promise<string> {
  const secret = ports.ids.secret();
  await new Batch().put(null, key.invite(hash(secret)), 'INVITE', { ...invite, createdAt: ports.clock.now() }).commit(ports.store);
  return secret;
}

export function notifyGroup(ports: Ports, group: GroupInfo, groupId: string | null, except?: string): void {
  for (const m of group.members) if (m.personId !== except) ports.live.send(m.personId, { t: 'changed', groupId });
}

// ---------- Me ----------

export async function devices(ports: Ports, personId: string): Promise<Device[]> {
  return (await ports.store.query<Device>(key.person(personId), 'DEVICE#')).map((i) => i.body);
}

/**
 * Who sent somebody the link their waiting device came by: an organiser's name, or null for a link of their own.
 * Undefined when that organiser no longer runs the group, and then nobody can let the device in.
 */
async function sender(ports: Ports, d: Device): Promise<string | null | undefined> {
  if (!d.sentIn) return null;
  const group = await body<GroupInfo>(ports.store, key.group(d.sentIn), 'INFO');
  return group?.organiser === d.sentBy ? group?.members.find((m) => m.personId === d.sentBy)?.name : undefined;
}

/** A person's devices, as their main ones list them. One that can't be let in any more isn't shown. */
export async function listDevices(ports: Ports, w: Who) {
  const out = [];
  for (const d of await devices(ports, w.person.id)) {
    const by = d.pending ? await sender(ports, d) : null;
    if (by !== undefined) out.push({ id: d.id, label: d.label, pending: d.pending, main: d.groups === 'all', you: d.id === w.device.id, lastSeen: d.lastSeen, by });
  }
  return out;
}

/** Tells their devices which one was touched last. */
export function touch(ports: Ports, who: Who | null): void {
  const w = needWho(who);
  if (!isMain(w.device)) throw forbidden('This device hasn’t been let in');
  ports.live.send(w.person.id, { t: 'here', device: w.device.id });
}

export async function linkDevice(ports: Ports, who: Who | null): Promise<string> {
  const w = needWho(who);
  if (!isMain(w.device)) throw forbidden('Add a new device from your main phone');
  // A phone that gave up a group to a new phone can't hand that group to another device.
  // Good for a day: long enough to find the other device, and a new one is made each time the page opens.
  return makeInvite(ports, { kind: 'device', groupId: null, name: w.person.name, personId: w.person.id, createdBy: w.person.id, lost: w.device.lost, expiresAt: ports.clock.now() + DAY });
}

export async function approveDevice(ports: Ports, who: Who | null, deviceId: string): Promise<void> {
  const w = needWho(who);
  if (!isMain(w.device)) throw forbidden('Approve it from your main phone');
  await retrying(async () => {
    const item = await ports.store.get<Device>(key.person(w.person.id), `DEVICE#${deviceId}`);
    if (!item || !item.body.pending || item.body.groups !== 'all') throw notFound();
    if ((await sender(ports, item.body)) === undefined) throw new HttpError(404, 'That link no longer works. Ask for a new one.');
    const lost = [...new Set([...item.body.lost, ...w.device.lost])];
    await new Batch().put(item, item.pk, item.sk, { ...item.body, pending: false, lost }).commit(ports.store);
  });
  ports.live.send(w.person.id, { t: 'changed', groupId: null });
}

/**
 * Cuts a device off at once: its token stops working. Any device may cut itself off; others only from a main phone,
 * and never a device that reaches a group this one doesn't, such as the new phone that took this one's place.
 */
export async function removeDevice(ports: Ports, who: Who | null, deviceId: string): Promise<void> {
  const w = needWho(who);
  const personId = w.person.id;
  const self = deviceId === w.device.id;
  if (!self && !isMain(w.device)) throw forbidden('Do this from your main phone');
  await retrying(async () => {
    const item = await ports.store.get<Device>(key.person(personId), `DEVICE#${deviceId}`);
    if (!item) throw notFound();
    if (!self) {
      const memberships = (await ports.store.query<Membership>(key.person(personId), 'GROUP#')).map((i) => i.body.groupId);
      const groups = new Set([...memberships, ...(item.body.groups === 'all' ? [] : item.body.groups)]);
      for (const g of groups) {
        if (deviceReaches(item.body, g) && !deviceReaches(w.device, g)) throw forbidden('That phone took this one’s place in a group. Ask that group’s organiser.');
      }
    }
    const batch = new Batch().remove(item);
    const token = item.body.tokenHash ? await ports.store.get(key.token(item.body.tokenHash), 'DEVICE') : null;
    if (token) batch.remove(token);
    await batch.commit(ports.store);
  });
  // The live channel re-reads each device as it sends, so this closes the removed one's connections.
  ports.live.send(personId, { t: 'changed', groupId: null });
}

/** Name and settings reach every group the person is in, so only their main phone may change them. */
export async function updateSettings(ports: Ports, who: Who | null, raw: unknown): Promise<Profile> {
  const w = needWho(who);
  if (!isMain(w.device)) throw forbidden('Change your settings from your main phone');
  const given = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const next = await retrying(async () => {
    const item = await ports.store.get<Profile>(key.person(w.person.id), 'PROFILE');
    if (!item) throw signedOut();
    const s: Settings = { ...item.body.settings };
    const g = given.settings && typeof given.settings === 'object' ? (given.settings as Record<string, unknown>) : {};
    if (g.tone === 'clean' || g.tone === 'cheeky' || g.tone === 'rude') s.tone = g.tone;
    if (g.dial === 'quiet' || g.dial === 'reminders' || g.dial === 'friendly') s.dial = g.dial;
    if (typeof g.timeZone === 'string' && validZone(g.timeZone)) s.timeZone = g.timeZone;
    if (isHour(g.quietFrom)) s.quietFrom = g.quietFrom;
    if (isHour(g.quietUntil)) s.quietUntil = g.quietUntil;
    if (typeof g.slower === 'boolean') s.slower = g.slower;
    const name = given.name === undefined ? item.body.name : cleanName(given.name);
    const next = { ...item.body, name, settings: s };
    await new Batch().put(item, item.pk, item.sk, next).commit(ports.store);
    return next;
  });
  if (next.name !== w.person.name) await renameInGroups(ports, next.id, next.name);
  return next;
}

/** A new name reaches the person's place in every group they're in. */
async function renameInGroups(ports: Ports, personId: string, name: string): Promise<void> {
  for (const ms of await ports.store.query<Membership>(key.person(personId), 'GROUP#')) {
    const group = await retrying(async () => {
      const item = await ports.store.get<GroupInfo>(key.group(ms.body.groupId), 'INFO');
      if (!item || !item.body.members.some((m) => m.personId === personId && m.name !== name)) return null;
      const next = { ...item.body, members: item.body.members.map((m) => (m.personId === personId ? { ...m, name } : m)) };
      await new Batch().put(item, item.pk, item.sk, next).commit(ports.store);
      return next;
    });
    if (group) notifyGroup(ports, group, group.id);
  }
}

const isHour = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;
function validZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
