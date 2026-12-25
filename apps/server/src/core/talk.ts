/**
 * Voice chat: who is in each group's, and passing on what their phones need to tell each other to connect. The sound goes
 * from phone to phone and never comes here. Nothing is written down: `ports.talking` is in memory only.
 * (The coach's recordings are the "voice" elsewhere in the code, so this is "talk".)
 */
import { HttpError, badRequest, forbidden, notFound } from './errors.ts';
import { key } from './model.ts';
import type { Device, GroupInfo } from './model.ts';
import { deviceReaches, needWho, requireMember } from './people.ts';
import type { Who } from './people.ts';
import type { Ports, PublicTalker, Talker, Talking } from './ports.ts';
import { body } from './repo.ts';

/** Every phone sends its voice to every other, which is too much for a small one in a bigger crowd. */
const MOST = 8;
/** A phone says "still here" every 20 seconds. One not heard from for this long has gone. */
const GONE = 90_000;
/** Far more than two phones ever need to say at once. */
const MOST_SIGNALS = 60;

const talkers = (ports: Ports, groupId: string): Talker[] => ports.talking.get(groupId)?.people ?? [];

const stillMember = (group: GroupInfo | null, t: Talker): boolean =>
  !!group?.members.some((m) => m.memberId === t.memberId && m.status === 'active');

/** What members see of it. `at` puts two answers in order when they arrive the wrong way round. */
function publicTalking(ports: Ports, group: GroupInfo): { at: number; people: PublicTalker[] } {
  const { at, people }: Talking = ports.talking.get(group.id) ?? { at: ports.clock.now(), people: [] };
  const name = (t: Talker) => group.members.find((m) => m.memberId === t.memberId)?.name ?? 'Someone who left';
  return { at, people: people.map((t) => ({ id: t.id, memberId: t.memberId, name: name(t), mic: t.mic })) };
}

/** Later than anything said of this group so far, even within the same millisecond. */
const later = (ports: Ports, groupId: string): number => Math.max(ports.clock.now(), (ports.talking.get(groupId)?.at ?? 0) + 1);

/** Changes who is in, and tells everyone in the group. */
function setPeople(ports: Ports, group: GroupInfo, people: Talker[]): void {
  ports.talking.set(group.id, { at: later(ports, group.id), people });
  const now = publicTalking(ports, group);
  for (const m of group.members) if (m.status === 'active') ports.live.send(m.personId, { t: 'talk', groupId: group.id, ...now });
}

async function requireTalk(ports: Ports, who: Who | null, groupId: string) {
  const { group, me } = await requireMember(ports, who, groupId);
  if (!group.body.talk) throw forbidden('Voice chat is off in this group. Its organiser can turn it on.');
  return { group: group.body, me, deviceId: needWho(who).device.id };
}

/** Who is in it now, for someone who may not be. */
export async function whoIsIn(ports: Ports, who: Who | null, groupId: string) {
  const { group } = await requireTalk(ports, who, groupId);
  return publicTalking(ports, group);
}

/**
 * "I'm here": joins, says it's still there, or turns a microphone on or off. A phone that had gone quiet for too long gets
 * a new id, and starts again. `join` means the person asked to come in on this phone, wherever else they are.
 */
export async function here(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  const { group, me, deviceId } = await requireTalk(ports, who, groupId);
  const given = (raw && typeof raw === 'object' ? raw : {}) as { id?: unknown; join?: unknown; mic?: unknown };
  const mic = given.mic === true;
  const seen = ports.clock.now();
  const all = talkers(ports, groupId);
  const mine = all.find((t) => t.personId === me.personId);
  const answer = (id: string) => ({ id, ...publicTalking(ports, group), iceServers: ports.iceServers() });

  if (mine && mine.id === given.id && mine.deviceId === deviceId) {
    mine.seen = seen;
    if (mine.mic !== mic) setPeople(ports, group, all.map((t) => (t === mine ? { ...mine, mic } : t)));
    return answer(mine.id);
  }
  // Without this, two phones of one person would each keep taking the place back from the other.
  if (mine && given.join !== true) throw new HttpError(409, 'You’ve joined it on another phone.');
  const others = all.filter((t) => t !== mine);
  if (others.length >= MOST) throw new HttpError(409, `The voice chat is full. It holds ${MOST} people.`);
  const talker: Talker = { id: ports.ids.id(), personId: me.personId, memberId: me.memberId, deviceId, mic, seen };
  setPeople(ports, group, [...others, talker]);
  return answer(talker.id);
}

/** Somebody's place in it, given by its id, if it is this phone's own. */
const ownPlace = (ports: Ports, groupId: string, id: unknown, deviceId: string): Talker | undefined =>
  talkers(ports, groupId).find((t) => t.id === id && t.deviceId === deviceId);

export async function leave(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  const { group, deviceId } = await requireTalk(ports, who, groupId);
  const mine = ownPlace(ports, groupId, (raw as { id?: unknown } | null)?.id, deviceId);
  if (mine) setPeople(ports, group, talkers(ports, groupId).filter((t) => t !== mine));
  return { ok: true };
}

/** Passes on what one phone has to say to another so that they can connect. It isn't kept, nor read. */
export async function signal(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  const { deviceId } = await requireTalk(ports, who, groupId);
  const given = (raw && typeof raw === 'object' ? raw : {}) as { from?: unknown; to?: unknown; signals?: unknown };
  if (!Array.isArray(given.signals) || given.signals.length > MOST_SIGNALS) throw badRequest('That request was garbled');
  const from = ownPlace(ports, groupId, given.from, deviceId);
  const to = talkers(ports, groupId).find((t) => t.id === given.to);
  if (!from || !to) throw notFound();
  ports.live.send(to.personId, { t: 'signal', groupId, from: from.id, to: to.id, signals: given.signals });
  return { ok: true };
}

/** Whether a phone may stay: heard from lately, and still one that could join. */
async function mayStay(ports: Ports, group: GroupInfo | null, t: Talker): Promise<boolean> {
  if (!group?.talk || ports.clock.now() - t.seen > GONE) return false;
  if (!stillMember(group, t)) return false;
  const device = await body<Device>(ports.store, key.person(t.personId), `DEVICE#${t.deviceId}`);
  return !!device && deviceReaches(device, group.id);
}

/**
 * Puts out anyone who has gone quiet, or who may not be in it any more, and tells the rest, so their phones hang up on
 * them. Run every few seconds, and straight after anything that takes somebody out of a group. With no group, looks at all.
 */
export async function recheck(ports: Ports, groupId?: string): Promise<void> {
  for (const id of groupId === undefined ? [...ports.talking.keys()] : [groupId]) {
    const looked = talkers(ports, id);
    if (!looked.length) continue;
    const group = await body<GroupInfo>(ports.store, key.group(id), 'INFO');
    const out = new Set<Talker>();
    for (const t of looked) if (!(await mayStay(ports, group, t))) out.add(t);
    // Read again: somebody may have come or gone while we looked.
    const now = talkers(ports, id);
    const left = now.filter((t) => !out.has(t));
    if (left.length === now.length) continue;
    const at = later(ports, id);
    if (group) setPeople(ports, group, left);
    else ports.talking.delete(id);
    // Someone no longer in the group isn't told who still is, only that it's over for them.
    for (const t of out) {
      if (!stillMember(group, t)) ports.live.send(t.personId, { t: 'talk', groupId: id, at, people: [] });
    }
  }
}
