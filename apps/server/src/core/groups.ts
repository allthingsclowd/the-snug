/** Groups: making them, their people, invites, and their settings. */
import { gameById, gameName } from '@snug/engine';
import { GAMES, readOptions } from '@snug/engine';
import type { Options } from '@snug/engine';
import { HttpError, badRequest, forbidden, notFound } from './errors.ts';
import { INVITE_LIFE, INVITE_NOW, key } from './model.ts';
import type { Device, GameSummary, GroupInfo, InviteBody, InviteRecord, Member, Membership, Profile, ReadMark } from './model.ts';
import { cleanName, deviceReaches, hash, isMain, isOwner, makeInvite, needWho, notifyGroup, requireMember, requireOrganiser } from './people.ts';
import type { Who } from './people.ts';
import type { Item, Ports } from './ports.ts';
import { Batch, body, retrying } from './repo.ts';

/** Anyone who has been let into a group may start their own. Someone put out of every group may not. */
export async function mayStartGroups(ports: Ports, who: Who): Promise<boolean> {
  if (isOwner(who)) return true;
  const { lastGroup } = who.person;
  if (lastGroup && deviceReaches(who.device, lastGroup)) return true;
  for (const ms of await ports.store.query<Membership>(key.person(who.person.id), 'GROUP#')) {
    // A lost phone reaches none of its owner's groups, so it can't start one in their name.
    if (!deviceReaches(who.device, ms.body.groupId)) continue;
    const g = await body<GroupInfo>(ports.store, key.group(ms.body.groupId), 'INFO');
    if (g?.members.some((m) => m.personId === who.person.id && m.status === 'active')) return true;
  }
  return false;
}

export async function createGroup(ports: Ports, who: Who | null, raw: unknown): Promise<{ id: string }> {
  const w = needWho(who);
  if (!(await mayStartGroups(ports, w))) throw forbidden('You can start a group once you’ve been let into one');
  const name = cleanName((raw as { name?: unknown } | null)?.name);
  const now = ports.clock.now();
  const id = ports.ids.id();
  const me: Member = { personId: w.person.id, memberId: ports.ids.id(), name: w.person.name, status: 'active', joinedAt: now };
  const group: GroupInfo = { id, name, organiser: w.person.id, members: [me], tone: 'cheeky', kids: false, houseRules: {}, createdAt: now };
  await retrying(async () => {
    const batch = new Batch()
      .put(null, key.group(id), 'INFO', group)
      .put(null, key.groups, `GROUP#${id}`, { id })
      .put(null, key.person(w.person.id), `GROUP#${id}`, { groupId: id, memberId: me.memberId, muted: false } satisfies Membership);
    // A phone that replaced a lost one reaches only the groups it has been given. It gets this one, and the lost one doesn't.
    if (!isMain(w.device)) {
      for (const d of await ports.store.query<Device>(key.person(w.person.id), 'DEVICE#')) {
        const next = d.body.id !== w.device.id ? { ...d.body, lost: [...d.body.lost, id] }
          : { ...d.body, groups: d.body.groups === 'all' ? d.body.groups : [...d.body.groups, id] };
        batch.put(d, d.pk, d.sk, next);
      }
    }
    await batch.commit(ports.store);
  });
  return { id };
}

/** What a member sees of a group. Person ids never leave the server: only member ids. */
export function publicMembers(group: GroupInfo) {
  return group.members.map((m) => ({ memberId: m.memberId, name: m.name, status: m.status, organiser: m.personId === group.organiser }));
}

export async function groupPage(ports: Ports, who: Who | null, groupId: string) {
  const { group, me } = await requireMember(ports, who, groupId);
  const g = group.body;
  const games = (await ports.store.query<GameSummary>(key.group(groupId), 'GAME#')).map((i) => ({ ...i.body, name: gameName(gameById(i.body.gameId), g.kids) }));
  games.sort((a, b) => Number(a.over) - Number(b.over) || b.updatedAt - a.updatedAt);
  const organiser = g.organiser === me.personId;
  return {
    group: { id: g.id, name: g.name, tone: g.tone, kids: g.kids, houseRules: g.houseRules, talk: !!g.talk },
    you: { memberId: me.memberId, organiser, canRemove: organiser || isOwner(needWho(who)) },
    members: publicMembers(g).filter((m) => m.status === 'active' || organiser),
    games,
    invites: await invitesFor(ports, groupId, organiser),
  };
}

/** Links still to be used, for everyone to see who is awaited. The organiser also sees the ones that ran out or worked. */
async function invitesFor(ports: Ports, groupId: string, organiser: boolean) {
  const now = ports.clock.now();
  return (await ports.store.query<InviteRecord>(key.group(groupId), 'INVITE#')).map((i) => i.body)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({ id: r.id, name: r.name, state: r.joined ? 'joined' : now > r.expiresAt ? 'expired' : 'awaiting', left: Math.max(0, r.expiresAt - now) }))
    .filter((r) => organiser || r.state === 'awaiting');
}

/** The "Your groups" list. Includes groups a person is still waiting to be let into. */
export async function myGroups(ports: Ports, who: Who | null) {
  const w = needWho(who);
  const memberships = (await ports.store.query<Membership>(key.person(w.person.id), 'GROUP#')).map((i) => i.body);
  const out = [];
  for (const ms of memberships) {
    const g = await body<GroupInfo>(ports.store, key.group(ms.groupId), 'INFO');
    const me = g?.members.find((m) => m.personId === w.person.id);
    if (!g || !me) continue;
    const reaches = deviceReaches(w.device, g.id);
    // A device that doesn't reach a group doesn't learn it exists, with one exception: a new phone waiting for
    // this group's organiser shows it as waiting. A device waiting for the person's own approval sees none.
    const newPhoneFor = w.device.pending && w.device.groups !== 'all' && w.device.groups.includes(g.id);
    if (!reaches && !newPhoneFor) continue;
    const waiting = me.status === 'waiting' || !reaches;
    if (waiting) {
      out.push({ id: g.id, name: g.name, waiting: true, yourGo: false, live: false, games: [], unread: 0, muted: ms.muted, talk: false });
      continue;
    }
    const games = (await ports.store.query<GameSummary>(key.group(g.id), 'GAME#')).map((i) => i.body).filter((s) => !s.over);
    const read = await body<ReadMark>(ports.store, key.person(w.person.id), `READ#group:${g.id}`);
    const latest = await ports.store.query<{ at: number; from: string }>(key.group(g.id), 'MSG#', { limit: 20, reverse: true });
    const unread = latest.filter((i) => i.body.at > (read?.at ?? 0) && i.body.from !== ms.memberId).length;
    out.push({
      id: g.id, name: g.name, waiting: false, muted: ms.muted, unread, talk: !!g.talk,
      yourGo: games.some((s) => s.turn.includes(ms.memberId)),
      live: games.some((s) => s.pace === 'live'),
      games: games.map((s) => ({ id: s.id, name: gameName(gameById(s.gameId), g.kids), last: s.last, yourGo: s.turn.includes(ms.memberId) })),
    });
  }
  out.sort((a, b) => Number(b.yourGo) - Number(a.yourGo) || a.name.localeCompare(b.name));
  return out;
}

export async function updateGroup(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  await requireOrganiser(ports, who, groupId);
  const given = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const next = await retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    if (!item) throw notFound();
    const g = { ...item.body };
    if (given.name !== undefined) g.name = cleanName(given.name);
    if (given.tone === 'clean' || given.tone === 'cheeky' || given.tone === 'rude') g.tone = given.tone;
    if (typeof given.kids === 'boolean') g.kids = given.kids;
    if (typeof given.talk === 'boolean') g.talk = given.talk;
    if (given.houseRules && typeof given.houseRules === 'object') {
      const rules: Record<string, Options> = { ...g.houseRules };
      for (const [gameId, opts] of Object.entries(given.houseRules as Record<string, unknown>)) {
        const game = GAMES.find((x) => x.id === gameId);
        if (!game || !opts || typeof opts !== 'object') throw badRequest('Unknown game');
        // Checked against the largest table; the game re-checks for the real number of players when it starts.
        rules[gameId] = readOptions(game, opts as Options, game.players.best);
      }
      g.houseRules = rules;
    }
    await new Batch().put(item, item.pk, item.sk, g).commit(ports.store);
    return g;
  });
  notifyGroup(ports, next, groupId);
  return { ok: true };
}

/** "Kids in the room" can be switched on by anyone in the group, at once. Only the organiser switches it off. */
export async function kidsInRoom(ports: Ports, who: Who | null, groupId: string) {
  await requireMember(ports, who, groupId);
  const next = await retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    if (!item) throw notFound();
    const g = { ...item.body, kids: true };
    await new Batch().put(item, item.pk, item.sk, g).commit(ports.store);
    return g;
  });
  notifyGroup(ports, next, groupId);
  return { ok: true };
}

/**
 * A link for one person, by name. For someone ready to play now it lasts four minutes, so nobody is left wondering;
 * `life: 'week'` gives them a week. `replaces` is the record of a link this one takes over from.
 */
export async function inviteSomeone(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  const { group, me } = await requireOrganiser(ports, who, groupId);
  const given = (raw ?? {}) as { name?: unknown; life?: unknown; replaces?: unknown };
  const name = cleanName(given.name);
  const now = ports.clock.now();
  const left = given.life === 'week' ? INVITE_LIFE : INVITE_NOW;
  // The record of a link goes a week after it ended, or at once when another takes its place.
  for (const old of await ports.store.query<InviteRecord>(key.group(groupId), 'INVITE#')) {
    if (old.body.id === given.replaces || now > old.body.expiresAt + INVITE_LIFE) await dropInvite(ports, groupId, old.body.id);
  }
  const id = ports.ids.id();
  const secret = ports.ids.secret();
  const expiresAt = now + left;
  await new Batch()
    .put(null, key.invite(hash(secret)), 'INVITE', { kind: 'join', groupId, name, personId: null, createdBy: me.personId, createdAt: now, expiresAt, recordId: id } satisfies InviteBody)
    .put(null, key.group(groupId), `INVITE#${id}`, { id, name, hash: hash(secret), createdAt: now, expiresAt, joined: false } satisfies InviteRecord)
    .commit(ports.store);
  notifyGroup(ports, group.body, groupId);
  return { id, secret, left };
}

async function dropInvite(ports: Ports, groupId: string, id: string): Promise<void> {
  await retrying(async () => {
    const record = await ports.store.get<InviteRecord>(key.group(groupId), `INVITE#${id}`);
    if (!record) return;
    const invite = await ports.store.get<InviteBody>(key.invite(record.body.hash), 'INVITE');
    const batch = new Batch().remove(record);
    if (invite) batch.remove(invite);
    await batch.commit(ports.store);
  });
}

/** The link stops working at once, and its record goes. */
export async function cancelInvite(ports: Ports, who: Who | null, groupId: string, id: string) {
  const { group } = await requireOrganiser(ports, who, groupId);
  if (!(await ports.store.get(key.group(groupId), `INVITE#${id}`))) throw notFound();
  await dropInvite(ports, groupId, id);
  notifyGroup(ports, group.body, groupId);
  return { ok: true };
}

/** "Mary has a new phone": a link tied to her place in this group only. */
export async function newPhone(ports: Ports, who: Who | null, groupId: string, memberId: string) {
  const { group, me } = await requireOrganiser(ports, who, groupId);
  const target = group.body.members.find((m) => m.memberId === memberId && m.status === 'active');
  if (!target) throw notFound();
  const secret = await makeInvite(ports, { kind: 'new-phone', groupId, name: target.name, personId: target.personId, createdBy: me.personId });
  return { secret };
}

/**
 * "Add a tablet for Mary": a link for a second device, which her phone must approve, and which leaves her phone as it
 * is. Unlike a new phone it reaches all her groups, so it takes her own yes, never the organiser's.
 */
export async function addDevice(ports: Ports, who: Who | null, groupId: string, memberId: string) {
  const { group, me } = await requireOrganiser(ports, who, groupId);
  const target = group.body.members.find((m) => m.memberId === memberId && m.status === 'active');
  if (!target) throw notFound();
  const person = await body<Profile>(ports.store, key.person(target.personId), 'PROFILE');
  // Nobody else may start the way in to a device that can put anyone out of any group.
  if (person?.owner) throw new HttpError(409, `${target.name} runs The Snug, so only ${target.name} can add a device, on the phone they use now.`);
  const mine = (await ports.store.query<Device>(key.person(target.personId), 'DEVICE#')).map((i) => i.body);
  if (!mine.some((d) => isMain(d) && deviceReaches(d, groupId))) {
    throw new HttpError(409, `${target.name}’s phone was let in as a new phone, and those can’t add a tablet yet.`);
  }
  const secret = await makeInvite(ports, { kind: 'device', groupId, name: target.name, personId: target.personId, createdBy: me.personId });
  return { secret, left: INVITE_LIFE };
}

/** Asking to be let into this group, by a link from whoever runs it now. (Phones from before `sentBy` was kept don't say.) */
const asksToJoin = (d: Device, group: GroupInfo): boolean =>
  d.pending && d.groups !== 'all' && d.groups.includes(group.id) && (d.sentBy === undefined || d.sentBy === group.organiser);

/** Phones waiting for the organiser to say "yes, that's really them" for this group. */
export async function waitingPhones(ports: Ports, who: Who | null, groupId: string) {
  const { group } = await requireOrganiser(ports, who, groupId);
  const out = [];
  for (const m of group.body.members.filter((x) => x.status === 'active')) {
    const devices = (await ports.store.query<Device>(key.person(m.personId), 'DEVICE#')).map((i) => i.body);
    for (const d of devices) {
      if (asksToJoin(d, group.body)) out.push({ memberId: m.memberId, name: m.name, phone: d.id, since: d.createdAt });
    }
  }
  return out;
}

/** A tablet says so when it sits down. Anything else might be the phone that was lost. */
const isTablet = (d: Device): boolean => !d.pending && /^(iPad|Android tablet)$/.test(d.label);

/** The organiser confirms a new phone: it joins this group, and the old phone loses it. A tablet they had let in keeps it. */
export async function confirmPhone(ports: Ports, who: Who | null, groupId: string, memberId: string, phoneId: string) {
  const { group } = await requireOrganiser(ports, who, groupId);
  const target = group.body.members.find((m) => m.memberId === memberId && m.status === 'active');
  if (!target) throw notFound();
  await retrying(async () => {
    const all = await ports.store.query<Device>(key.person(target.personId), 'DEVICE#');
    const phone = all.find((i) => i.body.id === phoneId);
    if (!phone || !asksToJoin(phone.body, group.body)) throw notFound();
    const batch = new Batch().put(phone, phone.pk, phone.sk, { ...phone.body, pending: false });
    for (const other of all) {
      if (other.body.id === phoneId || other.body.lost.includes(groupId) || isTablet(other.body)) continue;
      batch.put(other, other.pk, other.sk, { ...other.body, lost: [...other.body.lost, groupId] });
    }
    await batch.commit(ports.store);
  });
  ports.live.send(target.personId, { t: 'changed', groupId: null });
  return { ok: true };
}

export async function approveMember(ports: Ports, who: Who | null, groupId: string, memberId: string) {
  await requireOrganiser(ports, who, groupId);
  const g = await retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    if (!item) throw notFound();
    if (!item.body.members.some((m) => m.memberId === memberId && m.status === 'waiting')) throw notFound();
    const next = { ...item.body, members: item.body.members.map((m) => (m.memberId === memberId ? { ...m, status: 'active' as const } : m)) };
    await new Batch().put(item, item.pk, item.sk, next).commit(ports.store);
    return next;
  });
  notifyGroup(ports, g, groupId);
  return { ok: true };
}

/**
 * Every group and who is in it, for whoever runs The Snug, whether or not they're in it themselves. Never what is said
 * or played there.
 */
export async function allGroups(ports: Ports, who: Who | null) {
  const w = needWho(who);
  if (!isOwner(w)) throw notFound();
  const listed = (await ports.store.query<{ id: string }>(key.groups, 'GROUP#')).map((i) => i.body.id);
  // Groups made before the list was kept. Only the owner could make one then, so they are all among the owner's own.
  const own = (await ports.store.query<Membership>(key.person(w.person.id), 'GROUP#')).map((i) => i.body.groupId);
  const out = [];
  for (const id of new Set([...listed, ...own])) {
    const g = await body<GroupInfo>(ports.store, key.group(id), 'INFO');
    if (g) out.push({ id, name: g.name, members: publicMembers(g).map((m, i) => ({ ...m, you: g.members[i]!.personId === w.person.id })) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Who may put people out of a group, or close it: its organiser, and whoever runs The Snug, for any group. */
export async function requireInCharge(ports: Ports, who: Who | null, groupId: string): Promise<{ asOwner: boolean }> {
  if (isOwner(needWho(who))) return { asOwner: true };
  await requireOrganiser(ports, who, groupId);
  return { asOwner: false };
}

/** Remembers the last group someone was in, or with no group, forgets it. */
async function noteLastGroup(ports: Ports, batch: Batch, personId: string, groupId?: string): Promise<void> {
  const profile = await ports.store.get<Profile>(key.person(personId), 'PROFILE');
  if (!profile || profile.body.lastGroup === groupId) return;
  const { lastGroup: _last, ...rest } = profile.body;
  batch.put(profile, profile.pk, profile.sk, groupId ? { ...rest, lastGroup: groupId } : rest);
}

/**
 * Ends a group and takes everyone out of it, with its links, group chat and games. Private messages stay in the store, as they do when
 * anyone is removed: they're kept by member id, so nobody can reach them again.
 */
async function endGroup(ports: Ports, item: Item<GroupInfo>, putOut?: string): Promise<void> {
  const { id, members } = item.body;
  const batch = new Batch().remove(item);
  const listed = await ports.store.get(key.groups, `GROUP#${id}`);
  if (listed) batch.remove(listed);
  for (const m of members) {
    const membership = await ports.store.get<Membership>(key.person(m.personId), `GROUP#${id}`);
    if (membership) batch.remove(membership);
    if (m.status === 'active' && m.personId !== putOut) await noteLastGroup(ports, batch, m.personId, id);
  }
  if (putOut) await noteLastGroup(ports, batch, putOut);
  await batch.commit(ports.store);
  // The group is gone already. What it leaves behind can't be reached, so this part need not be all or nothing.
  for (const invite of await ports.store.query<InviteRecord>(key.group(id), 'INVITE#')) await dropInvite(ports, id, invite.body.id);
  // Someone may still be playing as it closes, so look again until nothing is left, a few times at most.
  for (let look = 0; look < 5; look++) {
    const rows = await ports.store.query<GameSummary>(key.group(id), '');
    if (!rows.length) break;
    for (const row of rows) {
      const game = row.sk.startsWith('GAME#') ? await ports.store.get(key.game(row.body.id), 'STATE') : null;
      const rest = new Batch().remove(row);
      if (game) rest.remove(game);
      await ports.store.write(rest.puts, rest.deletes);
    }
  }
}

/**
 * Takes someone out of a group. Their seats go to the computer. Only whoever runs The Snug may take the organiser out
 * (`asOwner`): the group then passes to whoever has been in it longest, or closes if nobody is left.
 * They must have meant to `close` it, since that can't be undone. `left` says they went by themselves.
 */
export async function removeMember(ports: Ports, groupId: string, memberId: string, onRemoved: (personId: string, memberId: string) => Promise<void>, { asOwner = false, close = false, left = false }: { asOwner?: boolean; close?: boolean; left?: boolean } = {}) {
  const { before, removed } = await retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    if (!item) throw notFound();
    const removed = item.body.members.find((m) => m.memberId === memberId);
    if (!removed) throw notFound();
    let { organiser } = item.body;
    if (removed.personId === organiser) {
      if (!asOwner) throw forbidden('The organiser can’t be removed. Hand the group to someone else first.');
      const [heir] = item.body.members.filter((m) => m.status === 'active' && m.memberId !== memberId).sort((a, b) => a.joinedAt - b.joinedAt);
      if (!heir) {
        if (!close) throw new HttpError(409, 'Nobody else is in the group now, so this would close it. Have another look first.');
        await endGroup(ports, item, removed.personId);
        return { before: item.body, removed };
      }
      organiser = heir.personId;
    }
    const membership = await ports.store.get<Membership>(key.person(removed.personId), `GROUP#${groupId}`);
    const batch = new Batch().put(item, item.pk, item.sk, { ...item.body, organiser, members: item.body.members.filter((m) => m.memberId !== memberId) });
    if (membership) batch.remove(membership);
    await noteLastGroup(ports, batch, removed.personId, left ? groupId : undefined);
    // Groups from before the list was kept are found by who is in them, so list this one before anyone leaves it.
    if (!(await ports.store.get(key.groups, `GROUP#${groupId}`))) batch.put(null, key.groups, `GROUP#${groupId}`, { id: groupId });
    await batch.commit(ports.store);
    return { before: item.body, removed };
  });
  await onRemoved(removed.personId, removed.memberId);
  notifyGroup(ports, before, groupId);
  ports.live.send(removed.personId, { t: 'changed', groupId: null });
}

/**
 * Makes someone else in the group its organiser. Links the last one made stop working: a "new phone" link they kept would
 * let them back in as somebody else.
 */
export async function handOver(ports: Ports, who: Who | null, groupId: string, memberId: string) {
  const next = await retrying(async () => {
    const { group, me } = await requireOrganiser(ports, who, groupId);
    const heir = group.body.members.find((m) => m.memberId === memberId && m.status === 'active' && m.personId !== me.personId);
    if (!heir) throw notFound();
    const next = { ...group.body, organiser: heir.personId };
    await new Batch().put(group, group.pk, group.sk, next).commit(ports.store);
    return next;
  });
  for (const i of await ports.store.query<InviteRecord>(key.group(groupId), 'INVITE#')) {
    if (i.body.joined) continue;
    // The new organiser may have made one already.
    const invite = await body<InviteBody>(ports.store, key.invite(i.body.hash), 'INVITE');
    if (invite?.createdBy !== next.organiser) await dropInvite(ports, groupId, i.body.id);
  }
  notifyGroup(ports, next, groupId);
  return { ok: true };
}

/** Closes a group for everyone in it. It can't be undone, so the page has to say it was meant. */
export async function closeForAll(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  if ((raw as { close?: unknown } | null)?.close !== true) throw badRequest('Say that you mean to close it');
  const closed = await retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    // Checked after reading the group, each time round: if its organiser has changed since, the write is refused.
    await requireInCharge(ports, who, groupId);
    if (!item) throw notFound();
    await endGroup(ports, item);
    return item.body;
  });
  notifyGroup(ports, closed, null);
  return { ok: true };
}

export async function setMuted(ports: Ports, who: Who | null, groupId: string, muted: boolean) {
  const { me } = await requireMember(ports, who, groupId);
  await retrying(async () => {
    const item = await ports.store.get<Membership>(key.person(me.personId), `GROUP#${groupId}`);
    if (!item) throw notFound();
    await new Batch().put(item, item.pk, item.sk, { ...item.body, muted }).commit(ports.store);
  });
  return { ok: true };
}

export async function profileOf(ports: Ports, personId: string): Promise<Profile | null> {
  return body<Profile>(ports.store, key.person(personId), 'PROFILE');
}
