/** Voice chat: who may be in it, what their phones are told, and that nothing about it is kept. */
import { describe, expect, it } from 'vitest';
import { recheckTalk } from '../src/core/index.ts';
import type { LiveMessage } from '../src/core/index.ts';
import { iceServers } from '../src/local/ice.ts';
import { harness } from './harness.ts';

const MINUTE = 60_000;

/** Pat runs the Family group, with Mary and Dave in it. Aoife is on the same server and in none of their groups. */
async function setup({ on = true } = {}) {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const mary = await h.person('Mary');
  const dave = await h.person('Dave');
  const aoife = await h.person('Aoife');
  const family = await h.group('Family', pat, [mary, dave]);
  const path = `/api/groups/${family.id}/talk`;
  if (on) expect((await h.call(pat.token, 'POST', `/api/groups/${family.id}`, { talk: true })).status).toBe(200);
  const join = (token: string, body: object = {}) => h.call(token, 'POST', path, { join: true, ...body });
  const still = (token: string, id: string, body: object = {}) => h.call(token, 'POST', path, { id, ...body });
  /** The last thing this phone was told about who is in. */
  const told = async (token: string) => (await h.heardBy(token)).filter((m): m is LiveMessage & { t: 'talk' } => m.t === 'talk').at(-1);
  const names = (people: { name: string }[] | undefined) => (people ?? []).map((p) => p.name);
  return { h, pat, mary, dave, aoife, family, path, join, still, told, names };
}

describe('turning voice chat on', () => {
  it('is off until the organiser turns it on', async () => {
    const { h, pat, mary, family, join } = await setup({ on: false });
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).body.group.talk).toBe(false);
    expect((await join(mary.token)).status).toBe(403);
    expect((await h.call(mary.token, 'POST', `/api/groups/${family.id}`, { talk: true })).status).toBe(403);
    await h.call(pat.token, 'POST', `/api/groups/${family.id}`, { talk: true });
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).body.group.talk).toBe(true);
    expect((await h.call(mary.token, 'GET', '/api/me')).body.groups[0].talk).toBe(true);
    expect((await join(mary.token)).status).toBe(200);
  });

  it('stops for everyone when the organiser turns it off', async () => {
    const { h, pat, mary, family, join, still, told } = await setup();
    const { id } = (await join(mary.token)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}`, { talk: false });
    expect((await told(mary.token))!.people).toEqual([]);
    expect((await still(mary.token, id)).status).toBe(403);
    // Changing something else leaves it as it is.
    await h.call(pat.token, 'POST', `/api/groups/${family.id}`, { talk: true });
    await h.call(pat.token, 'POST', `/api/groups/${family.id}`, { name: 'The family' });
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).body.group.talk).toBe(true);
  });
});

describe('who is in it', () => {
  it('everyone in the group sees who, in the order they came, and whose microphone is on', async () => {
    const { h, pat, mary, dave, path, join, still, told, names } = await setup();
    const first = (await join(mary.token)).body;
    const second = (await join(pat.token)).body;
    expect(names(second.people)).toEqual(['Mary', 'Pat']);
    expect(second.people.map((p: any) => p.id)).toEqual([first.id, second.id]);
    expect(second.people.map((p: any) => p.mic)).toEqual([false, false]);
    // Dave isn't in it, and can see that the others are.
    expect(names((await told(dave.token))!.people)).toEqual(['Mary', 'Pat']);
    expect(names((await h.call(dave.token, 'GET', path)).body.people)).toEqual(['Mary', 'Pat']);

    await still(mary.token, first.id, { mic: true });
    expect((await told(pat.token))!.people.map((p) => p.mic)).toEqual([true, false]);
    await h.call(mary.token, 'POST', `${path}/leave`, { id: first.id });
    expect(names((await told(pat.token))!.people)).toEqual(['Pat']);
    await h.call(pat.token, 'POST', `${path}/leave`, { id: second.id });
    expect((await told(dave.token))!.people).toEqual([]);
  });

  it('says nothing new when nothing has changed', async () => {
    const { h, mary, pat, join, still } = await setup();
    const { id } = (await join(mary.token)).body;
    const before = (await h.heardBy(pat.token)).length;
    for (let i = 0; i < 5; i++) expect((await still(mary.token, id)).body.id).toBe(id);
    expect((await h.heardBy(pat.token)).length).toBe(before);
  });

  it('each change is numbered later than the one before, even within the same moment', async () => {
    const { mary, pat, dave, join } = await setup();
    const ats = [];
    for (const p of [mary, pat, dave]) ats.push((await join(p.token)).body.at);
    expect(ats[1]).toBeGreaterThan(ats[0]);
    expect(ats[2]).toBeGreaterThan(ats[1]);
  });

  it('never gives anyone an id that means something outside the group', async () => {
    const { h, pat, mary, family, path, join } = await setup();
    await join(mary.token);
    const mine = await join(pat.token);
    const said = JSON.stringify([mine.body, (await h.call(pat.token, 'GET', path)).body, await h.heardBy(pat.token)]);
    for (const id of [pat.personId, mary.personId]) expect(said).not.toContain(id);
    expect(mine.body.people[0]).toEqual({ id: expect.any(String), memberId: family.members.Mary, name: 'Mary', mic: false });
  });

  it('is for people in the group, on a phone that has been let in', async () => {
    const { h, pat, mary, aoife, family, path, join } = await setup();
    // Whoever runs The Snug gets into no more voice chats than anyone else.
    const other = await h.group('Cousins', mary);
    await h.call(mary.token, 'POST', `/api/groups/${other.id}`, { talk: true });
    expect((await h.call(pat.token, 'POST', `/api/groups/${other.id}/talk`, { join: true })).status).toBe(404);
    expect((await join(aoife.token)).status).toBe(404);
    expect((await h.call(aoife.token, 'GET', path)).status).toBe(404);
    const { secret } = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/invites`, { name: 'Aoife' })).body;
    const waiting = (await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'iPhone' })).setToken!;
    expect((await join(waiting)).status).toBe(404);
    expect((await h.call(null, 'POST', path, { join: true })).status).toBe(401);
  });

  it('holds eight', async () => {
    const h = harness();
    const people: Awaited<ReturnType<typeof h.person>>[] = [];
    for (let i = 0; i < 9; i++) people.push(await h.person(`Person ${i}`, { owner: i === 0 }));
    const g = await h.group('Crowd', people[0]!, people.slice(1));
    await h.call(people[0]!.token, 'POST', `/api/groups/${g.id}`, { talk: true });
    const join = (i: number) => h.call(people[i]!.token, 'POST', `/api/groups/${g.id}/talk`, { join: true });
    for (let i = 0; i < 8; i++) expect((await join(i)).status).toBe(200);
    expect((await join(8)).status).toBe(409);
    // Someone already in it can join again.
    expect((await join(3)).status).toBe(200);
  });
});

describe('phones that come and go', () => {
  it('forgets one that has gone quiet, tells the others, and lets it back in as new', async () => {
    const { h, mary, pat, join, still, told, names } = await setup();
    const a = (await join(mary.token)).body;
    const b = (await join(pat.token)).body;
    await h.skip(MINUTE);
    await still(pat.token, b.id);
    await recheckTalk(h.ports);
    expect(names((await told(pat.token))!.people)).toEqual(['Mary', 'Pat']);
    await h.skip(MINUTE);
    await still(pat.token, b.id);
    await recheckTalk(h.ports);
    expect(names((await told(pat.token))!.people)).toEqual(['Pat']);

    const back = await still(mary.token, a.id);
    expect(back.status).toBe(200);
    expect(back.body.id).not.toBe(a.id);
    expect(names(back.body.people)).toEqual(['Pat', 'Mary']);
  });

  it('is on one phone at a time: joining on another moves it there, and the first can’t take it back by itself', async () => {
    const { h, mary, pat, path, join, still, told } = await setup();
    const phone = (await join(mary.token)).body;
    const { secret } = (await h.call(mary.token, 'POST', '/api/me/devices')).body;
    const tablet = (await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'iPad' })).setToken!;
    const device = (await h.call(mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
    await h.call(mary.token, 'POST', `/api/me/devices/${device.id}/approve`);

    const moved = (await join(tablet)).body;
    expect(moved.people).toHaveLength(1);
    expect((await told(pat.token))!.people.map((p) => p.id)).toEqual([moved.id]);
    expect((await still(mary.token, phone.id)).status).toBe(409);
    // Nor can it speak, or hang up, for the one that took over.
    expect((await still(mary.token, moved.id)).status).toBe(409);
    await h.call(mary.token, 'POST', `${path}/leave`, { id: moved.id });
    expect((await h.call(pat.token, 'GET', path)).body.people).toHaveLength(1);
    expect((await join(mary.token)).status).toBe(200);
  });

  it('dates it later than anything said before, so that it can’t be taken for old news', async () => {
    const { h, pat, mary, family, join, still, told } = await setup();
    const { id } = (await join(mary.token)).body;
    // All within the same moment.
    const on = (await still(mary.token, id, { mic: true })).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`);
    const last = (await told(mary.token))!;
    expect(last.people).toEqual([]);
    expect(last.at).toBeGreaterThan(on.at);
  });

  it('puts someone out at once when they leave the group or are put out of it', async () => {
    for (const how of ['removed', 'left'] as const) {
      const { h, pat, mary, dave, family, join, still, told, names } = await setup();
      const { id } = (await join(mary.token)).body;
      await join(dave.token);
      if (how === 'removed') await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`);
      else await h.call(mary.token, 'POST', `/api/groups/${family.id}/leave`);
      expect(names((await told(dave.token))!.people), how).toEqual(['Dave']);
      // Mary's phone is told she's out of it, and not who is still in.
      expect((await told(mary.token))!.people, how).toEqual([]);
      expect((await still(mary.token, id)).status, how).toBe(404);
      expect((await join(mary.token)).status, how).toBe(404);
    }
  });

  it('ends when the group closes', async () => {
    const { h, pat, mary, family, join, told } = await setup();
    await join(mary.token);
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/close`, { close: true });
    expect((await told(mary.token))!.people).toEqual([]);
    expect([...h.ports.talking.values()].flatMap((t) => t.people)).toEqual([]);
  });

  it('puts out a phone that has been cut off, or has lost the group to a new one', async () => {
    const { h, pat, mary, family, join, still, told } = await setup();
    const { id } = (await join(mary.token)).body;
    const { secret } = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`)).body;
    await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'New phone' });
    const [asked] = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/phones/${asked.phone}/confirm`);
    expect((await told(pat.token))!.people).toEqual([]);
    expect((await still(mary.token, id)).status).toBe(404);

    await join(pat.token);
    const { device } = (await h.call(pat.token, 'GET', '/api/me')).body;
    await h.call(pat.token, 'POST', `/api/me/devices/${device.id}/remove`);
    expect([...h.ports.talking.values()].flatMap((t) => t.people)).toEqual([]);
  });
});

describe('introducing two phones', () => {
  const offer = [{ try: 1, description: { type: 'offer', sdp: 'v=0' } }];

  it('passes on what one phone says to the one it’s for, and to nobody else', async () => {
    const { h, mary, pat, dave, path, join } = await setup();
    const a = (await join(mary.token)).body;
    const b = (await join(pat.token)).body;
    await join(dave.token);
    expect((await h.call(pat.token, 'POST', `${path}/signal`, { from: b.id, to: a.id, signals: offer })).status).toBe(200);
    const signals = async (token: string) => (await h.heardBy(token)).filter((m) => m.t === 'signal');
    expect(await signals(mary.token)).toEqual([{ t: 'signal', groupId: expect.any(String), from: b.id, to: a.id, signals: offer }]);
    expect(await signals(dave.token)).toEqual([]);
    expect(await signals(pat.token)).toEqual([]);
  });

  it('only for someone who is in it, speaking as themselves', async () => {
    const { h, mary, pat, dave, aoife, path, join } = await setup();
    const a = (await join(mary.token)).body;
    const b = (await join(pat.token)).body;
    const send = (token: string, from: string, to: string, signals: unknown = offer) => h.call(token, 'POST', `${path}/signal`, { from, to, signals });
    expect((await send(dave.token, b.id, a.id)).status).toBe(404);
    expect((await send(aoife.token, b.id, a.id)).status).toBe(404);
    expect((await send(mary.token, b.id, a.id)).status).toBe(404);
    expect((await send(pat.token, b.id, 'nobody')).status).toBe(404);
    for (const bad of [undefined, 'hello', {}, Array(100).fill({})]) expect((await send(pat.token, b.id, a.id, bad ?? null)).status).toBe(400);
    expect((await h.heardBy(mary.token)).filter((m) => m.t === 'signal')).toEqual([]);
  });

  it('writes nothing down', async () => {
    const { h, mary, pat, path, join, still } = await setup();
    let writes = 0;
    const { write } = h.ports.store;
    h.ports.store.write = (...args) => { writes++; return write.apply(h.ports.store, args); };
    const a = (await join(mary.token)).body;
    const b = (await join(pat.token)).body;
    await h.call(pat.token, 'POST', `${path}/signal`, { from: b.id, to: a.id, signals: offer });
    await still(pat.token, b.id, { mic: true });
    await recheckTalk(h.ports);
    await h.call(pat.token, 'POST', `${path}/leave`, { id: b.id });
    expect(writes).toBe(0);
  });
});

describe('help with connecting', () => {
  it('is whatever whoever runs the server chose, and none unless they did', () => {
    expect(iceServers({})(0)).toEqual([]);
    expect(iceServers({ stun: ['stun:stun.example:3478'] })(0)).toEqual([{ urls: ['stun:stun.example:3478'] }]);
  });

  it('gives a relay’s password that runs out, and that only this server could have made', () => {
    const relay = { relay: ['turns:turn.example:443?transport=tcp'], relaySecret: 'north' };
    const now = Date.UTC(2026, 11, 25);
    const [server] = iceServers(relay)(now);
    // The way coturn's shared secret works: the name says when it ends, and the password is the name signed with the secret.
    expect(Number(server!.username!.split(':')[0]) * 1000).toBe(now + 12 * 60 * MINUTE);
    expect(server!.credential).toMatch(/^[A-Za-z0-9+/]{27}=$/);
    expect(iceServers(relay)(now)[0]!.credential).toBe(server!.credential);
    expect(iceServers({ ...relay, relaySecret: 'south' })(now)[0]!.credential).not.toBe(server!.credential);
    expect(iceServers(relay)(now + MINUTE)[0]!.credential).not.toBe(server!.credential);
  });

  it('refuses an address that isn’t one', () => {
    for (const stun of ['https://stun.example', 'stun:', 'stun:a b', 'turn:relay.example', 'stun:stun.example:0', 'stun:stun.example:65536']) expect(() => iceServers({ stun: [stun] }), stun).toThrow();
    for (const relay of ['stun:stun.example', 'turn:relay.example:99999', 'turn:relay.example?transport=pigeon']) expect(() => iceServers({ relay: [relay], relaySecret: 'x' }), relay).toThrow();
    expect(() => iceServers({ relay: ['turn:relay.example'] })).toThrow();
  });
});
