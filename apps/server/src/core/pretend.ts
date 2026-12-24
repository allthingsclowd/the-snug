/**
 * Pretend people for the test panel and the tests. The local server exposes these only to this Mac, and the AWS
 * version never does.
 */
import { DEFAULT_SETTINGS, key } from './model.ts';
import type { Device, GroupInfo, Membership, Profile, TokenBody } from './model.ts';
import { cleanName, hash } from './people.ts';
import type { Ports } from './ports.ts';
import { Batch, retrying } from './repo.ts';

export interface PretendPerson {
  personId: string;
  name: string;
  token: string;
}

/** Makes a person with one approved device and returns their sign-in token. */
export async function person(ports: Ports, name: string, opts: { owner?: boolean; timeZone?: string } = {}): Promise<PretendPerson> {
  const now = ports.clock.now();
  const p: Profile = {
    id: ports.ids.id(), name: cleanName(name), owner: !!opts.owner, canStartGroups: !!opts.owner,
    settings: { ...DEFAULT_SETTINGS, ...(opts.timeZone ? { timeZone: opts.timeZone } : {}) }, createdAt: now,
  };
  const token = ports.ids.secret();
  const device: Device = { id: ports.ids.id(), personId: p.id, label: 'Test tab', pending: false, groups: 'all', lost: [], createdAt: now, lastSeen: now, tokenHash: hash(token) };
  await new Batch()
    .put(null, key.person(p.id), 'PROFILE', p)
    .put(null, key.person(p.id), `DEVICE#${device.id}`, device)
    .put(null, key.token(hash(token)), 'DEVICE', { personId: p.id, deviceId: device.id } satisfies TokenBody)
    .commit(ports.store);
  return { personId: p.id, name: p.name, token };
}

/** Puts a person straight into a group as an active member, as if invited and approved. */
export async function addToGroup(ports: Ports, groupId: string, who: PretendPerson): Promise<string> {
  return retrying(async () => {
    const item = await ports.store.get<GroupInfo>(key.group(groupId), 'INFO');
    if (!item) throw new Error('No such group');
    const existing = item.body.members.find((m) => m.personId === who.personId);
    if (existing) return existing.memberId;
    const memberId = ports.ids.id();
    await new Batch()
      .put(item, item.pk, item.sk, { ...item.body, members: [...item.body.members, { personId: who.personId, memberId, name: who.name, status: 'active', joinedAt: ports.clock.now() }] })
      .put(null, key.person(who.personId), `GROUP#${groupId}`, { groupId, memberId, muted: false } satisfies Membership)
      .commit(ports.store);
    return memberId;
  });
}

export async function everyone(ports: Ports): Promise<{ personId: string; name: string }[]> {
  // Local only: the test panel lists people it made. They're kept in one index item.
  const item = await ports.store.get<{ people: PretendPerson[] }>('PRETEND', 'PEOPLE');
  return (item?.body.people ?? []).map(({ personId, name }) => ({ personId, name }));
}

export async function remember(ports: Ports, p: PretendPerson): Promise<void> {
  await retrying(async () => {
    const item = await ports.store.get<{ people: PretendPerson[] }>('PRETEND', 'PEOPLE');
    await new Batch().put(item, 'PRETEND', 'PEOPLE', { people: [...(item?.body.people ?? []), p] }).commit(ports.store);
  });
}

export async function tokenFor(ports: Ports, personId: string): Promise<string | null> {
  const item = await ports.store.get<{ people: PretendPerson[] }>('PRETEND', 'PEOPLE');
  return item?.body.people.find((p) => p.personId === personId)?.token ?? null;
}

export async function allGroups(ports: Ports, personId: string): Promise<{ id: string; name: string }[]> {
  const ms = await ports.store.query<Membership>(key.person(personId), 'GROUP#');
  const out = [];
  for (const m of ms) {
    const g = await ports.store.get<GroupInfo>(key.group(m.body.groupId), 'INFO');
    if (g) out.push({ id: g.body.id, name: g.body.name });
  }
  return out;
}
