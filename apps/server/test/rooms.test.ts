/** Who may start a group, who may put someone out of one, and changing or deleting what was said. */
import { describe, expect, it } from 'vitest';
import { ownerInvite } from '../src/core/index.ts';
import { key } from '../src/core/model.ts';
import { harness } from './harness.ts';

/** Pat runs The Snug and the Family group. Mary runs one of her own that Pat isn't in, with Dave. */
async function setup() {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const mary = await h.person('Mary');
  const dave = await h.person('Dave');
  const family = await h.group('Family', pat, [mary]);
  const cousins = await h.group('Cousins', mary, [dave]);
  return { h, pat, mary, dave, family, cousins };
}

describe('starting a group', () => {
  it('is for anyone who has been let in somewhere, and nobody else', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { secret } = (await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, { name: 'Mary' })).body;
    const mary = (await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'iPhone' })).setToken!;
    const may = async () => (await h.call(mary, 'GET', '/api/me')).body.canStartGroups;
    expect(await may()).toBe(false);
    expect((await h.call(mary, 'POST', '/api/groups', { name: 'Cousins' })).status).toBe(403);
    const waiting = (await h.call(pat.token, 'GET', `/api/groups/${g.id}`)).body.members.find((m: any) => m.status === 'waiting');
    await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${waiting.memberId}/approve`);
    expect(await may()).toBe(true);
    const mine = await h.call(mary, 'POST', '/api/groups', { name: 'Cousins' });
    expect(mine.status).toBe(200);
    // It's hers: she can invite people to it, and Pat can't see inside.
    expect((await h.call(mary, 'POST', `/api/groups/${mine.body.id}/invites`, { name: 'Dave' })).status).toBe(200);
    expect((await h.call(pat.token, 'GET', `/api/groups/${mine.body.id}`)).status).toBe(404);
  });

  it('ends when you’re put out of every group', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    expect((await h.call(dave.token, 'GET', '/api/me')).body.canStartGroups).toBe(true);
    await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/members/${cousins.members.Dave}/remove`);
    expect((await h.call(dave.token, 'GET', '/api/me')).body.canStartGroups).toBe(false);
    expect((await h.call(dave.token, 'POST', '/api/groups', { name: 'Mine' })).status).toBe(403);
    void pat;
  });
});

describe('a phone that replaced a lost one', () => {
  async function replaced() {
    const s = await setup();
    const { h, pat, mary } = s;
    // Dave ends up in Bridge only, on a new phone.
    const g = await h.group('Bridge', pat, [s.dave]);
    const dave2 = (await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${g.members.Dave}/new-phone`)).body.secret;
    const phone = (await h.call(null, 'POST', `/api/invites/${dave2}/sit`, { device: 'New phone' })).setToken!;
    const [asked] = (await h.call(pat.token, 'GET', `/api/groups/${g.id}/phones`)).body;
    expect((await h.call(phone, 'POST', '/api/groups', { name: 'Too soon' })).status).toBe(403);
    await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${g.members.Dave}/phones/${asked.phone}/confirm`);
    await h.call(mary.token, 'POST', `/api/groups/${s.cousins.id}/members/${s.cousins.members.Dave}/remove`);
    return { ...s, phone, lost: s.dave.token };
  }

  it('can start a group, which the lost one can’t reach', async () => {
    const { h, phone, lost } = await replaced();
    expect((await h.call(phone, 'GET', '/api/me')).body.canStartGroups).toBe(true);
    const made = await h.call(phone, 'POST', '/api/groups', { name: 'Mine' });
    expect(made.status).toBe(200);
    expect((await h.call(phone, 'GET', `/api/groups/${made.body.id}`)).body.you.organiser).toBe(true);
    expect((await h.call(lost, 'GET', `/api/groups/${made.body.id}`)).status).toBe(404);
  });

  it('leaves the lost one unable to start any', async () => {
    const { h, lost } = await replaced();
    expect((await h.call(lost, 'GET', '/api/me')).body.canStartGroups).toBe(false);
    expect((await h.call(lost, 'POST', '/api/groups', { name: 'Finders keepers' })).status).toBe(403);
  });
});

describe('an organiser who has been put out', () => {
  it('can’t get back in with a link they kept, or a phone already waiting', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    const at = `/api/groups/${cousins.id}`;
    const newPhone = async () => (await h.call(mary.token, 'POST', `${at}/members/${cousins.members.Dave}/new-phone`)).body.secret;
    const [kept, opened] = [await newPhone(), await newPhone()];
    const join = (await h.call(mary.token, 'POST', `${at}/invites`, { name: 'Aoife', life: 'week' })).body.secret;
    await h.call(null, 'POST', `/api/invites/${opened}/sit`, { device: 'Mary’s other phone' });
    const [waiting] = (await h.call(mary.token, 'GET', `${at}/phones`)).body;
    await h.call(pat.token, 'POST', `${at}/members/${cousins.members.Mary}/remove`);
    for (const link of [kept, join]) {
      expect((await h.call(null, 'GET', `/api/invites/${link}`)).status).toBe(404);
      expect((await h.call(null, 'POST', `/api/invites/${link}/sit`, { device: 'x' })).status).toBe(404);
    }
    expect((await h.call(dave.token, 'GET', `${at}/phones`)).body).toEqual([]);
    expect((await h.call(dave.token, 'POST', `${at}/members/${cousins.members.Dave}/phones/${waiting.phone}/confirm`)).status).toBe(404);
    expect((await h.call(dave.token, 'GET', at)).status).toBe(200);
  });
});

describe('the owner of The Snug', () => {
  it('sees who is in every group, and nothing they say or play', async () => {
    const { h, pat, mary, cousins } = await setup();
    await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/messages`, { text: 'Between ourselves' });
    const res = await h.call(pat.token, 'GET', '/api/all-groups');
    expect(res.status).toBe(200);
    expect(res.body.map((g: any) => [g.name, g.members.map((m: any) => m.name)])).toEqual([['Cousins', ['Mary', 'Dave']], ['Family', ['Pat', 'Mary']]]);
    expect(JSON.stringify(res.body)).not.toMatch(/Between ourselves/);
    for (const p of [pat, mary]) expect(JSON.stringify(res.body)).not.toContain(p.personId);
    for (const path of ['', '/messages']) expect((await h.call(pat.token, 'GET', `/api/groups/${cousins.id}${path}`)).status).toBe(404);
  });

  it('finds groups made before the list of them was kept', async () => {
    const { h, pat, family } = await setup();
    const old = await h.ports.store.get(key.groups, `GROUP#${family.id}`);
    await h.ports.store.write([], [{ pk: old!.pk, sk: old!.sk, expect: old!.version }]);
    expect((await h.call(pat.token, 'GET', '/api/all-groups')).body.map((g: any) => g.name)).toContain('Family');
  });

  it('can put anyone out of any group, even one they aren’t in', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    const game = (await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/games`, { gameId: 'twenty-five', seats: [cousins.members.Mary, cousins.members.Dave], pace: 'live' })).body.id;
    expect((await h.call(pat.token, 'POST', `/api/groups/${cousins.id}/members/${cousins.members.Dave}/remove`)).status).toBe(200);
    expect((await h.call(dave.token, 'GET', `/api/groups/${cousins.id}`)).status).toBe(404);
    expect((await h.call(mary.token, 'GET', `/api/games/${game}`)).body.seats[1]).toMatchObject({ bot: true, memberId: null });
  });

  it('can put an organiser out: the group passes to whoever has been in it longest', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    await h.call(pat.token, 'POST', `/api/groups/${cousins.id}/members/${cousins.members.Mary}/remove`);
    expect((await h.call(mary.token, 'GET', `/api/groups/${cousins.id}`)).status).toBe(404);
    expect((await h.call(dave.token, 'GET', `/api/groups/${cousins.id}`)).body.you.organiser).toBe(true);
  });

  it('closes a group by putting out the last one in it, and its links stop working', async () => {
    const { h, pat, mary, cousins } = await setup();
    const { secret } = (await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/invites`, { name: 'Aoife' })).body;
    await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/messages`, { text: 'Anyone there?' });
    const out = (who: string, body?: object) => h.call(pat.token, 'POST', `/api/groups/${cousins.id}/members/${cousins.members[who]}/remove`, body);
    expect((await out('Dave')).status).toBe(200);
    // Not by surprise: Pat may have been looking at a page from before Dave went.
    expect((await out('Mary')).status).toBe(409);
    expect((await out('Mary', { close: true })).status).toBe(200);
    expect((await h.call(pat.token, 'GET', '/api/all-groups')).body.map((g: any) => g.name)).toEqual(['Family']);
    expect((await h.call(null, 'GET', `/api/invites/${secret}`)).status).toBe(404);
    expect(await h.ports.store.query(key.group(cousins.id), '')).toEqual([]);
    expect((await h.call(mary.token, 'GET', '/api/me')).body.groups.map((g: any) => g.name)).toEqual(['Family']);
  });

  it('is the only one with that power, and only on their own main phone', async () => {
    const { h, pat, mary, dave, family, cousins } = await setup();
    for (const p of [mary, dave]) expect((await h.call(p.token, 'GET', '/api/all-groups')).status).toBe(404);
    expect((await h.call(null, 'GET', '/api/all-groups')).status).toBe(401);
    expect((await h.call(dave.token, 'POST', `/api/groups/${cousins.id}/members/${cousins.members.Mary}/remove`)).status).toBe(403);
    expect((await h.call(dave.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`)).status).toBe(404);
    expect((await h.call(mary.token, 'POST', `/api/groups/${family.id}/members/${family.members.Pat}/remove`)).status).toBe(403);

    // Pat joins Mary's group. Mary can make a "new phone" link for him there, but not one that carries his powers.
    const { secret } = (await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/invites`, { name: 'Pat' })).body;
    await h.call(pat.token, 'POST', `/api/invites/${secret}/sit`, {});
    const patThere = (await h.call(mary.token, 'GET', `/api/groups/${cousins.id}`)).body.members.find((m: any) => m.name === 'Pat').memberId;
    await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/members/${patThere}/approve`);
    const link = (await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/members/${patThere}/new-phone`)).body.secret;
    const phone = (await h.call(null, 'POST', `/api/invites/${link}/sit`, { device: 'Another phone' })).setToken!;
    const [asked] = (await h.call(mary.token, 'GET', `/api/groups/${cousins.id}/phones`)).body;
    await h.call(mary.token, 'POST', `/api/groups/${cousins.id}/members/${patThere}/phones/${asked.phone}/confirm`);
    expect((await h.call(phone, 'GET', `/api/groups/${cousins.id}`)).body.you.canRemove).toBe(false);
    expect((await h.call(phone, 'GET', '/api/all-groups')).status).toBe(404);
    expect((await h.call(phone, 'POST', `/api/groups/${cousins.id}/members/${cousins.members.Dave}/remove`)).status).toBe(403);
    expect((await h.call(phone, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`)).status).toBe(404);
    expect((await h.call(phone, 'GET', '/api/me')).body).toMatchObject({ owner: false });
  });

  it('is told of a first group like any other, from the first-start link', async () => {
    const h = harness();
    const owner = (await h.call(null, 'POST', `/api/invites/${await ownerInvite(h.ports)}/sit`, { name: 'Pat' })).setToken!;
    expect((await h.call(owner, 'POST', '/api/groups', { name: 'Family' })).status).toBe(200);
    expect((await h.call(owner, 'GET', '/api/all-groups')).body).toHaveLength(1);
  });
});

describe('changing what you said', () => {
  const said = async (s: Awaited<ReturnType<typeof setup>>, who: 'pat' | 'mary', body: object) =>
    (await s.h.call(s[who].token, 'POST', `/api/groups/${s.family.id}/messages`, body)).body as { id: string; at: number };
  const texts = async (s: Awaited<ReturnType<typeof setup>>, thread = '') =>
    (await s.h.call(s.pat.token, 'GET', `/api/groups/${s.family.id}/messages${thread}`)).body.messages.map((m: any) => m.text);

  it('lets you change your own words, marked as changed, and tells everyone there', async () => {
    const s = await setup();
    const m = await said(s, 'mary', { text: 'Teh kettle is on' });
    const before = s.h.sent.length;
    const res = await s.h.call(s.mary.token, 'POST', `/api/groups/${s.family.id}/messages/${m.id}/edit`, { at: m.at, text: 'The kettle is on\u202E' });
    expect(res.body).toMatchObject({ id: m.id, at: m.at, text: 'The kettle is on', edited: true });
    expect(await texts(s)).toEqual(['The kettle is on']);
    expect(s.h.sent.slice(before).map((x) => [x.personId, x.message.t]).sort()).toEqual([[s.pat.personId, 'message'], [s.mary.personId, 'message']].sort());
    for (const text of ['', '   ', 'x'.repeat(1001)]) {
      expect((await s.h.call(s.mary.token, 'POST', `/api/groups/${s.family.id}/messages/${m.id}/edit`, { at: m.at, text })).status).toBe(400);
    }
  });

  it('lets you delete your own, and the organiser anyone’s, the dealer’s too', async () => {
    const s = await setup();
    const gone = (who: 'pat' | 'mary', m: { id: string; at: number }) => s.h.call(s[who].token, 'POST', `/api/groups/${s.family.id}/messages/${m.id}/delete`, { at: m.at });
    const one = await said(s, 'mary', { text: 'one' });
    const two = await said(s, 'mary', { quick: 'kettle' });
    const three = await said(s, 'pat', { text: 'three' });
    const before = s.h.sent.length;
    expect((await gone('mary', one)).status).toBe(200);
    expect(s.h.sent.slice(before).map((x) => x.message)).toEqual([{ t: 'message-gone', groupId: s.family.id, id: one.id }, { t: 'message-gone', groupId: s.family.id, id: one.id }]);
    expect((await gone('pat', two)).status).toBe(200);
    expect((await gone('mary', three)).status).toBe(403);
    expect(await texts(s)).toEqual(['three']);
    // Done already: deleting twice does no harm to anything else.
    expect((await gone('mary', one)).status).toBe(404);

    const dealer = { id: 'dealt1', at: s.h.now(), from: 'dealer', to: null, text: 'Pat won.', dealer: true };
    await s.h.ports.store.write([{ pk: key.group(s.family.id), sk: `MSG#${String(dealer.at).padStart(15, '0')}#dealt1`, body: dealer, expect: 0 }]);
    expect((await gone('mary', dealer)).status).toBe(403);
    expect((await s.h.call(s.pat.token, 'POST', `/api/groups/${s.family.id}/messages/dealt1/edit`, { at: dealer.at, text: 'Pat lost.' })).status).toBe(403);
    expect((await gone('pat', dealer)).status).toBe(200);
  });

  it('lets nobody put words in another’s mouth, not even the organiser', async () => {
    const s = await setup();
    const m = await said(s, 'mary', { text: 'I like tea' });
    expect((await s.h.call(s.pat.token, 'POST', `/api/groups/${s.family.id}/messages/${m.id}/edit`, { at: m.at, text: 'I like coffee' })).status).toBe(403);
    expect(await texts(s)).toEqual(['I like tea']);
  });

  it('keeps private messages to the two people: each may change only their own', async () => {
    const s = await setup();
    const { Pat, Mary } = s.family.members;
    const m = await said(s, 'mary', { to: Pat, text: 'Psst' });
    const path = `/api/groups/${s.family.id}/messages/${m.id}`;
    expect((await s.h.call(s.pat.token, 'POST', `${path}/delete`, { at: m.at, with: Mary })).status).toBe(403);
    expect((await s.h.call(s.mary.token, 'POST', `${path}/edit`, { at: m.at, with: Pat, text: 'Psst!' })).status).toBe(200);
    expect(await texts(s, `?with=${Mary}`)).toEqual(['Psst!']);
    // Without saying which conversation, it isn't found.
    expect((await s.h.call(s.mary.token, 'POST', `${path}/delete`, { at: m.at })).status).toBe(404);
    expect((await s.h.call(s.mary.token, 'POST', `${path}/delete`, { at: m.at, with: Pat })).status).toBe(200);
    expect(await texts(s, `?with=${Mary}`)).toEqual([]);
  });

  it('answers "not found" to outsiders and to nonsense', async () => {
    const s = await setup();
    const m = await said(s, 'mary', { text: 'Hello' });
    const path = `/api/groups/${s.family.id}/messages/${m.id}`;
    for (const act of ['edit', 'delete']) {
      expect((await s.h.call(s.dave.token, 'POST', `${path}/${act}`, { at: m.at, text: 'x' })).status).toBe(404);
      for (const at of [undefined, null, 'x', -1, 1.5, m.at + 1, 1e300]) expect((await s.h.call(s.mary.token, 'POST', `${path}/${act}`, { at, text: 'x' })).status, String(at)).toBe(404);
      expect((await s.h.call(s.mary.token, 'POST', `${path}/${act}`, { at: m.at, with: 'nobody', text: 'x' })).status).toBe(404);
    }
    expect(await texts(s)).toEqual(['Hello']);
  });
});

describe('an organiser who has had enough', () => {
  const at = (id: string) => `/api/groups/${id}`;

  it('can hand the group to someone in it, and then leave', async () => {
    const { h, mary, dave, cousins } = await setup();
    const kept = (await h.call(mary.token, 'POST', `${at(cousins.id)}/members/${cousins.members.Dave}/new-phone`)).body.secret;
    const invite = (await h.call(mary.token, 'POST', `${at(cousins.id)}/invites`, { name: 'Aoife', life: 'week' })).body.secret;
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/leave`, {})).status).toBe(403);
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/members/${cousins.members.Dave}/organiser`)).status).toBe(200);
    expect((await h.call(mary.token, 'GET', at(cousins.id))).body.you.organiser).toBe(false);
    const daves = (await h.call(dave.token, 'GET', at(cousins.id))).body;
    expect(daves.you.organiser).toBe(true);
    // Links Mary made stop working, and nobody is shown as awaited by one.
    expect(daves.invites).toEqual([]);
    for (const link of [kept, invite]) expect((await h.call(null, 'GET', `/api/invites/${link}`)).status).toBe(404);
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/leave`, {})).status).toBe(200);
    expect((await h.call(mary.token, 'GET', at(cousins.id))).status).toBe(404);
  });

  it('can’t hand it to someone who isn’t in it yet, or to themselves', async () => {
    const { h, mary, cousins } = await setup();
    const { secret } = (await h.call(mary.token, 'POST', `${at(cousins.id)}/invites`, { name: 'Aoife' })).body;
    await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'iPhone' });
    const waiting = (await h.call(mary.token, 'GET', at(cousins.id))).body.members.find((m: any) => m.status === 'waiting').memberId;
    for (const who of [waiting, cousins.members.Mary, 'nobody']) expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/members/${who}/organiser`)).status).toBe(404);
  });

  it('can close it for everyone, if that is what they meant', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    const game = (await h.call(mary.token, 'POST', `${at(cousins.id)}/games`, { gameId: 'twenty-five', seats: [cousins.members.Mary, cousins.members.Dave], pace: 'live' })).body.id;
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/close`, {})).status).toBe(400);
    const before = h.sent.length;
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/close`, { close: true })).status).toBe(200);
    expect(h.sent.slice(before).map((s) => s.personId).sort()).toEqual([mary.personId, dave.personId].sort());
    for (const p of [mary, dave]) for (const path of [at(cousins.id), `/api/games/${game}`]) expect((await h.call(p.token, 'GET', path)).status).toBe(404);
    expect((await h.call(dave.token, 'GET', '/api/me')).body.groups).toEqual([]);
    expect(await h.ports.store.query(key.group(cousins.id), '')).toEqual([]);
    expect((await h.call(pat.token, 'GET', '/api/all-groups')).body.map((g: any) => g.name)).toEqual(['Family']);
  });

  it('is the only one who can, but for whoever runs The Snug, who can close any', async () => {
    const { h, pat, mary, dave, family, cousins } = await setup();
    expect((await h.call(dave.token, 'POST', `${at(cousins.id)}/close`, { close: true })).status).toBe(403);
    expect((await h.call(dave.token, 'POST', `${at(cousins.id)}/members/${cousins.members.Dave}/organiser`)).status).toBe(403);
    expect((await h.call(dave.token, 'POST', `${at(family.id)}/close`, { close: true })).status).toBe(404);
    expect((await h.call(dave.token, 'POST', `${at(family.id)}/members/${family.members.Mary}/organiser`)).status).toBe(404);
    expect((await h.call(mary.token, 'POST', `${at(family.id)}/close`, { close: true })).status).toBe(403);
    expect((await h.call(pat.token, 'POST', `${at(cousins.id)}/close`, { close: true })).status).toBe(200);
    // One Pat is in too, which Pat couldn't empty by removing people.
    expect((await h.call(pat.token, 'POST', `${at(family.id)}/close`, { close: true })).status).toBe(200);
    expect((await h.call(pat.token, 'POST', `${at(family.id)}/close`, { close: true })).status).toBe(404);
  });
});

describe('what a closed or handed-over group leaves behind', () => {
  const at = (id: string) => `/api/groups/${id}`;
  const may = async (h: any, token: string) => (await h.call(token, 'GET', '/api/me')).body.canStartGroups;

  it('leaves its people free to start another, but not someone who was put out', async () => {
    const { h, pat, mary, dave, cousins } = await setup();
    await h.call(mary.token, 'POST', `${at(cousins.id)}/close`, { close: true });
    expect(await may(h, dave.token)).toBe(true);
    const next = await h.call(dave.token, 'POST', '/api/groups', { name: 'Again' });
    expect(next.status).toBe(200);
    const [me] = (await h.call(dave.token, 'GET', at(next.body.id))).body.members;
    await h.call(pat.token, 'POST', `${at(next.body.id)}/members/${me.memberId}/remove`, { close: true });
    expect(await may(h, dave.token)).toBe(false);
  });

  it('leaves someone who walked out of their only group free to start one', async () => {
    const { h, dave, cousins } = await setup();
    expect((await h.call(dave.token, 'POST', `${at(cousins.id)}/leave`, {})).status).toBe(200);
    expect(await may(h, dave.token)).toBe(true);
  });

  it('doesn’t give a lost phone that freedom: only the one that replaced it', async () => {
    const { h, mary, dave, cousins } = await setup();
    const link = (await h.call(mary.token, 'POST', `${at(cousins.id)}/members/${cousins.members.Dave}/new-phone`)).body.secret;
    const phone = (await h.call(null, 'POST', `/api/invites/${link}/sit`, { device: 'New phone' })).setToken!;
    const [asked] = (await h.call(mary.token, 'GET', `${at(cousins.id)}/phones`)).body;
    await h.call(mary.token, 'POST', `${at(cousins.id)}/members/${cousins.members.Dave}/phones/${asked.phone}/confirm`);
    await h.call(mary.token, 'POST', `${at(cousins.id)}/close`, { close: true });
    expect(await may(h, dave.token)).toBe(false);
    expect(await may(h, phone)).toBe(true);
  });

  it('isn’t closed by someone who stopped being its organiser as they asked', async () => {
    const { h, mary, dave, cousins } = await setup();
    // Dave becomes the organiser between Mary's first check and her write.
    const real = h.ports.store.get.bind(h.ports.store);
    let looks = 0;
    h.ports.store.get = (async (pk: string, sk: string) => {
      const item = await real(pk, sk);
      if (pk === key.group(cousins.id) && sk === 'INFO' && ++looks === 1) {
        await h.ports.store.write([{ pk, sk, expect: item!.version, body: { ...(item!.body as object), organiser: dave.personId } }]);
      }
      return item;
    }) as typeof h.ports.store.get;
    expect((await h.call(mary.token, 'POST', `${at(cousins.id)}/close`, { close: true })).status).toBe(403);
    h.ports.store.get = real;
    expect((await h.call(dave.token, 'GET', at(cousins.id))).status).toBe(200);
  });
});
