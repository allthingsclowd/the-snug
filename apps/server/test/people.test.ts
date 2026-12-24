/** Nobody uninvited, and groups stay apart. */
import { describe, expect, it } from 'vitest';
import { QUICK_REPLIES } from '@snug/messages';
import { ownerInvite } from '../src/core/index.ts';
import { key } from '../src/core/model.ts';
import { hash } from '../src/core/people.ts';
import { HOST, harness } from './harness.ts';

describe('joining', () => {
  it('lets the owner in once, by the first-start link', async () => {
    const h = harness();
    const secret = (await ownerInvite(h.ports))!;
    expect(secret).toBeTruthy();
    const sit = await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'Mac' });
    expect(sit.status).toBe(200);
    expect(sit.setToken).toBeTruthy();
    expect(sit.body.token).toBeUndefined(); // only ever in the HttpOnly cookie
    const me = await h.call(sit.setToken!, 'GET', '/api/me');
    expect(me.body.owner).toBe(true);
    expect((await h.call(null, 'POST', `/api/invites/${secret}/sit`, {})).status).toBe(404);
    expect(await ownerInvite(h.ports)).toBeNull();
  });

  it('takes the owner’s name on the first-start link, and carries a new name into their groups', async () => {
    const h = harness();
    const secret = (await ownerInvite(h.ports))!;
    const owner = (await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device: 'Mac', name: '  Pat  ' })).setToken!;
    expect((await h.call(owner, 'GET', '/api/me')).body.name).toBe('Pat');
    const g = (await h.call(owner, 'POST', '/api/groups', { name: 'Family' })).body.id;
    expect((await h.call(owner, 'GET', `/api/groups/${g}`)).body.members.map((m: any) => m.name)).toEqual(['Pat']);
    expect((await h.call(owner, 'POST', '/api/me', { name: 'Patrick' })).status).toBe(200);
    expect((await h.call(owner, 'GET', `/api/groups/${g}`)).body.members.map((m: any) => m.name)).toEqual(['Patrick']);

    const other = harness();
    const s2 = (await ownerInvite(other.ports))!;
    const t2 = (await other.call(null, 'POST', `/api/invites/${s2}/sit`, { device: 'Mac' })).setToken!;
    expect((await other.call(t2, 'GET', '/api/me')).body.name).toBe('Owner');
  });

  it('uses an invite up only on "Sit down", then waits for the organiser', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, { name: 'Mary' });
    // A link preview or a second look doesn't spend it.
    for (let i = 0; i < 3; i++) expect((await h.call(null, 'GET', `/api/invites/${body.secret}`)).body).toMatchObject({ kind: 'join', name: 'Mary', group: 'Family', by: 'Pat' });
    const sit = await h.call(null, 'POST', `/api/invites/${body.secret}/sit`, { device: 'iPhone' });
    expect(sit.body.waiting).toBe(true);
    const mary = sit.setToken!;
    expect((await h.call(null, 'GET', `/api/invites/${body.secret}`)).status).toBe(404);
    expect((await h.call(mary, 'GET', `/api/groups/${g.id}`)).status).toBe(404);
    const me = await h.call(mary, 'GET', '/api/me');
    expect(me.body.groups).toEqual([expect.objectContaining({ name: 'Family', waiting: true })]);

    const page = await h.call(pat.token, 'GET', `/api/groups/${g.id}`);
    const waiting = page.body.members.find((m: any) => m.status === 'waiting');
    expect(waiting.name).toBe('Mary');
    expect((await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${waiting.memberId}/approve`)).status).toBe(200);
    expect((await h.call(mary, 'GET', `/api/groups/${g.id}`)).status).toBe(200);
  });

  it('keeps one person when a signed-in phone opens a second group’s invite', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const dave = await h.person('Dave', { owner: true });
    const family = await h.group('Family', pat);
    const bridge = await h.group('Bridge club', dave);
    const first = await h.call(pat.token, 'POST', `/api/groups/${family.id}/invites`, { name: 'Mary' });
    const mary = (await h.call(null, 'POST', `/api/invites/${first.body.secret}/sit`, { device: 'iPhone' })).setToken!;
    const waitingInFamily = (await h.call(pat.token, 'GET', `/api/groups/${family.id}`)).body.members.find((m: any) => m.status === 'waiting');
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${waitingInFamily.memberId}/approve`);

    const second = await h.call(dave.token, 'POST', `/api/groups/${bridge.id}/invites`, { name: 'Mary B' });
    const sit = await h.call(mary, 'POST', `/api/invites/${second.body.secret}/sit`, { device: 'iPhone' });
    expect(sit.status).toBe(200);
    expect(sit.body.waiting).toBe(true);
    expect(sit.setToken).toBeUndefined(); // the same cookie carries on
    const me = (await h.call(mary, 'GET', '/api/me')).body;
    expect(me.groups.map((g: any) => [g.name, g.waiting]).sort()).toEqual([['Bridge club', true], ['Family', false]]);
    expect(me.devices).toHaveLength(1);

    const waitingInBridge = (await h.call(dave.token, 'GET', `/api/groups/${bridge.id}`)).body.members.find((m: any) => m.status === 'waiting');
    expect(waitingInBridge.name).toBe('Mary B');
    await h.call(dave.token, 'POST', `/api/groups/${bridge.id}/members/${waitingInBridge.memberId}/approve`);
    expect((await h.call(mary, 'GET', `/api/groups/${bridge.id}`)).status).toBe(200);
    expect((await h.call(mary, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
  });

  it('refuses invites that have run out', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, { name: 'Mary' });
    await h.skip(8 * 86_400_000);
    expect((await h.call(null, 'POST', `/api/invites/${body.secret}/sit`, {})).status).toBe(404);
  });

  it('gives a link four minutes, or a week when asked, and says how long is left', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const make = async (body: object) => (await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, body)).body;
    const now = await make({ name: 'Mary' });
    const week = await make({ name: 'Dave', life: 'week' });
    expect([now.left, week.left]).toEqual([240_000, 7 * 86_400_000]);
    await h.skip(239_000);
    expect((await h.call(null, 'GET', `/api/invites/${now.secret}`)).body.left).toBe(1000);
    await h.skip(2_000);
    expect((await h.call(null, 'GET', `/api/invites/${now.secret}`)).status).toBe(404);
    expect((await h.call(null, 'POST', `/api/invites/${now.secret}/sit`, {})).status).toBe(404);
    expect((await h.call(null, 'POST', `/api/invites/${week.secret}/sit`, {})).status).toBe(200);
  });

  it('keeps a record of each link: who is awaited, whose ran out and who came, and never the link itself', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const make = async (body: object) => (await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, body)).body;
    const page = async (token = pat.token) => (await h.call(token, 'GET', `/api/groups/${g.id}`)).body;
    const states = async (token?: string) => Object.fromEntries((await page(token)).invites.map((i: any) => [i.name, i.state]));

    const aoife = (await h.call(null, 'POST', `/api/invites/${(await make({ name: 'Aoife' })).secret}/sit`, {})).setToken!;
    const waiting = (await page()).members.find((m: any) => m.status === 'waiting');
    await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${waiting.memberId}/approve`);
    const mary = await make({ name: 'Mary' });
    await h.skip(241_000);
    const dave = await make({ name: 'Dave' });
    expect(await states()).toEqual({ Aoife: 'joined', Mary: 'expired', Dave: 'awaiting' });
    // Everyone may see who is still to come, and no more than that.
    expect(await states(aoife)).toEqual({ Dave: 'awaiting' });
    expect(JSON.stringify(await page())).not.toContain(dave.secret);
    expect(JSON.stringify(await page())).not.toContain('hash');

    // A new link takes the old one's place, and a cancelled one stops working at once.
    const again = await make({ name: 'Mary', replaces: mary.id });
    expect((await page()).invites.filter((i: any) => i.name === 'Mary')).toHaveLength(1);
    expect((await h.call(aoife, 'POST', `/api/groups/${g.id}/invites/${again.id}/cancel`)).status).toBe(403);
    expect((await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites/${again.id}/cancel`)).status).toBe(200);
    expect((await h.call(null, 'POST', `/api/invites/${again.secret}/sit`, {})).status).toBe(404);
    expect(await states()).toEqual({ Aoife: 'joined', Dave: 'awaiting' });
  });

  it('does not use up a link opened on the phone of someone already in the group', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/invites`, { name: 'Mary' });
    expect((await h.call(pat.token, 'GET', `/api/invites/${body.secret}`)).body.already).toBe('Pat');
    const sit = await h.call(pat.token, 'POST', `/api/invites/${body.secret}/sit`, {});
    expect(sit.status).toBe(409);
    expect(sit.body.error).toContain('Mary’s phone');
    // Mary's own phone still can.
    expect((await h.call(null, 'GET', `/api/invites/${body.secret}`)).body.already).toBeNull();
    expect((await h.call(null, 'POST', `/api/invites/${body.secret}/sit`, {})).status).toBe(200);
  });

  it('never signs a phone out of the person it belongs to', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    const newPhone = (await h.call(pat.token, 'POST', `/api/groups/${g.id}/members/${g.members.Mary}/new-phone`)).body.secret;
    const own = (await h.call(pat.token, 'POST', '/api/me/devices')).body.secret;
    for (const secret of [newPhone, own]) {
      expect((await h.call(pat.token, 'GET', `/api/invites/${secret}`)).body.already).toBe('Pat');
      const sit = await h.call(pat.token, 'POST', `/api/invites/${secret}/sit`, {});
      expect([sit.status, sit.setToken]).toEqual([409, undefined]);
      expect((await h.call(null, 'POST', `/api/invites/${secret}/sit`, {})).status).toBe(200); // still good on the right phone
    }
    expect((await h.call(pat.token, 'GET', `/api/groups/${g.id}`)).status).toBe(200);
  });

  it('knows a replacement phone, and lets it into other groups as the same person', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const dave = await h.person('Dave', { owner: true });
    const mary = await h.person('Mary');
    const family = await h.group('Family', pat, [mary]);
    const bridge = await h.group('Bridge club', dave);
    const link = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`)).body.secret;
    const phone = (await h.call(null, 'POST', `/api/invites/${link}/sit`, {})).setToken!;
    const [waiting] = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/phones/${waiting.phone}/confirm`);
    const letIn = async (who: string, group: string) => {
      const m = (await h.call(who, 'GET', `/api/groups/${group}`)).body.members.find((x: any) => x.status === 'waiting');
      await h.call(who, 'POST', `/api/groups/${group}/members/${m.memberId}/approve`);
    };

    const forAoife = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/invites`, { name: 'Aoife' })).body.secret;
    expect((await h.call(phone, 'POST', `/api/invites/${forAoife}/sit`, {})).status).toBe(409);
    expect((await h.call(null, 'GET', `/api/invites/${forAoife}`)).status).toBe(200);

    const toBridge = (await h.call(dave.token, 'POST', `/api/groups/${bridge.id}/invites`, { name: 'Mary' })).body.secret;
    const sit = await h.call(phone, 'POST', `/api/invites/${toBridge}/sit`, {});
    expect([sit.status, sit.setToken]).toEqual([200, undefined]);
    await letIn(dave.token, bridge.id);
    for (const g of [family, bridge]) expect((await h.call(phone, 'GET', `/api/groups/${g.id}`)).status).toBe(200);

    // Out of the family, then asked back on the old phone: that phone gets in again.
    const m = (await h.call(pat.token, 'GET', `/api/groups/${family.id}`)).body.members.find((x: any) => x.name === 'Mary');
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${m.memberId}/remove`);
    const back = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/invites`, { name: 'Mary' })).body.secret;
    expect((await h.call(mary.token, 'POST', `/api/invites/${back}/sit`, {})).status).toBe(200);
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).status).toBe(404); // not before she's let in
    await letIn(pat.token, family.id);
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
  });

  it('tells a stranger nothing about which games exist', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { id } = (await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', pace: 'live', seats: [g.members.Pat, 'gentle'] })).body;
    expect((await h.call(pat.token, 'GET', `/api/games/${id}`)).status).toBe(200);
    for (const game of [id, 'made-up']) expect((await h.call(null, 'GET', `/api/games/${game}`)).status).toBe(401);
  });

  it('treats a garbled sign-in cookie as signed out', async () => {
    const h = harness();
    expect((await h.call(null, 'GET', '/api/me', undefined, { cookie: 'snug=%E0' })).status).toBe(401);
  });

  it('doesn’t let someone who is in no group start one', async () => {
    const h = harness();
    const dave = await h.person('Dave');
    expect((await h.call(dave.token, 'POST', '/api/groups', { name: 'Mine' })).status).toBe(403);
  });
});

describe('nobody uninvited', () => {
  async function setup() {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const dave = await h.person('Dave');
    const family = await h.group('Family', pat, [mary]);
    const lads = await h.group('The Lads', pat, [dave]);
    const game = await h.call(pat.token, 'POST', `/api/groups/${family.id}/games`, { gameId: 'twenty-five', seats: [family.members.Pat, family.members.Mary], pace: 'slow' });
    await h.call(mary.token, 'POST', `/api/groups/${family.id}/messages`, { text: 'Hello all' });
    return { h, pat, mary, dave, family, lads, gameId: game.body.id as string };
  }

  it('answers "not found" to an outsider, a stranger and someone from another group, for everything', async () => {
    const { h, dave, family, gameId } = await setup();
    const stranger = 'x'.repeat(43);
    const paths = [
      ['GET', `/api/groups/${family.id}`], ['GET', `/api/groups/${family.id}/messages`], ['GET', `/api/games/${gameId}`],
      ['POST', `/api/groups/${family.id}/messages`], ['POST', `/api/groups/${family.id}/invites`], ['POST', `/api/groups/${family.id}/games`],
      ['POST', `/api/games/${gameId}/move`], ['POST', `/api/games/${gameId}/mind`], ['POST', `/api/groups/${family.id}/kids`],
      ['GET', `/api/groups/${family.id}/phones`],
    ] as const;
    for (const [method, path] of paths) {
      const asDave = await h.call(dave.token, method, path, { text: 'hi', name: 'x', seq: 1, seats: [], gameId: 'twenty-five' });
      expect(asDave.status, `${method} ${path} as Dave`).toBe(404);
      const asStranger = await h.call(stranger, method, path, { text: 'hi' });
      expect([401, 404], `${method} ${path} as a stranger`).toContain(asStranger.status);
      expect(JSON.stringify(asDave.body)).not.toMatch(/Family|Mary|Hello/);
    }
    expect(h.sent.filter((s) => s.personId === dave.personId).some((s) => JSON.stringify(s).match(/Family|Mary|Hello/))).toBe(false);
  });

  it('shuts a removed member out at once, and gives their seat to the computer', async () => {
    const { h, pat, mary, family, gameId } = await setup();
    const before = h.sent.length;
    expect((await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`)).status).toBe(200);
    for (const path of [`/api/groups/${family.id}`, `/api/games/${gameId}`, `/api/groups/${family.id}/messages`]) {
      expect((await h.call(mary.token, 'GET', path)).status).toBe(404);
    }
    const table = await h.call(pat.token, 'GET', `/api/games/${gameId}`);
    expect(table.body.seats[1]).toMatchObject({ bot: true, memberId: null });
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/messages`, { text: 'Secret plans' });
    expect(h.sent.slice(before).filter((s) => s.personId === mary.personId).some((s) => JSON.stringify(s).includes('Secret plans'))).toBe(false);
    expect((await h.call(mary.token, 'GET', '/api/me')).body.groups).toEqual([]);
  });

  it('refuses a POST from another site', async () => {
    const { h, pat, family } = await setup();
    const res = await h.call(pat.token, 'POST', `/api/groups/${family.id}/messages`, { text: 'hi' }, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    const none = await h.call(pat.token, 'POST', `/api/groups/${family.id}/messages`, { text: 'hi' }, { origin: '' });
    expect(none.status).toBe(403);
    void HOST;
  });

  it('never sends a person id, only member ids, and different ones in every group', async () => {
    const { h, pat, family, lads } = await setup();
    expect(family.members.Pat).not.toBe(lads.members.Pat);
    const page = JSON.stringify((await h.call(pat.token, 'GET', `/api/groups/${family.id}`)).body);
    expect(page).not.toContain(pat.personId);
    for (const s of h.sent) expect(JSON.stringify(s.message)).not.toContain(pat.personId);
  });
});

describe('groups stay apart', () => {
  it('keeps turns, chats, scores and notices from crossing between three groups', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const dave = await h.person('Dave');
    const aoife = await h.person('Aoife');
    const a = await h.group('Family', pat, [mary]);
    const b = await h.group('The Lads', pat, [dave]);
    const c = await h.group('Cousins', pat, [aoife]);
    for (const [g, other] of [[a, 'Mary'], [b, 'Dave'], [c, 'Aoife']] as const) {
      await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, g.members[other]], pace: 'live' });
      await h.call(pat.token, 'POST', `/api/groups/${g.id}/messages`, { text: `Only for ${other}` });
    }
    const names = { Mary: mary, Dave: dave, Aoife: aoife };
    for (const [name, p] of Object.entries(names)) {
      const theirs = JSON.stringify(h.sent.filter((s) => s.personId === p.personId));
      for (const other of Object.keys(names).filter((n) => n !== name)) {
        expect(theirs, `${name} saw something of ${other}`).not.toContain(other);
      }
      const me = (await h.call(p.token, 'GET', '/api/me')).body;
      expect(me.groups).toHaveLength(1);
    }
    expect((await h.call(pat.token, 'GET', '/api/me')).body.groups).toHaveLength(3);
  });
});

describe('a new phone', () => {
  it('reaches only the organiser’s group, and the old phone loses that group alone', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const dave = await h.person('Dave', { owner: true });
    const mary = await h.person('Mary');
    const family = await h.group('Family', pat, [mary]);
    const lads = await h.group('Bridge club', dave, [mary]);
    const link = await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`);
    const sit = await h.call(null, 'POST', `/api/invites/${link.body.secret}/sit`, { device: 'New phone' });
    const phone = sit.setToken!;
    expect((await h.call(phone, 'GET', `/api/groups/${family.id}`)).status).toBe(404); // not until Pat confirms
    const waiting = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    expect(waiting).toHaveLength(1);
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/phones/${waiting[0].phone}/confirm`);
    expect((await h.call(phone, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
    // The organiser of one group can never reach Mary's other groups this way.
    expect((await h.call(phone, 'GET', `/api/groups/${lads.id}`)).status).toBe(404);
    expect((await h.call(phone, 'GET', '/api/me')).body.groups.map((g: any) => g.name)).toEqual(['Family']);
    expect((await h.call(phone, 'POST', '/api/me/devices')).status).toBe(403);
    // The old phone keeps the other group and loses this one.
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).status).toBe(404);
    expect((await h.call(mary.token, 'GET', `/api/groups/${lads.id}`)).status).toBe(200);
  });

  it('lets a person add their own second device, approved from the first', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const family = await h.group('Family', pat, [mary]);
    const link = await h.call(mary.token, 'POST', '/api/me/devices');
    const tablet = (await h.call(null, 'POST', `/api/invites/${link.body.secret}/sit`, { device: 'iPad' })).setToken!;
    expect((await h.call(tablet, 'GET', `/api/groups/${family.id}`)).status).toBe(404);
    const pending = (await h.call(mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
    await h.call(mary.token, 'POST', `/api/me/devices/${pending.id}/approve`);
    expect((await h.call(tablet, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
    // Lost: cut off in one tap.
    await h.call(mary.token, 'POST', `/api/me/devices/${pending.id}/remove`);
    expect((await h.call(tablet, 'GET', '/api/me')).status).toBe(401);
    expect(await h.ports.store.get(key.token(hash(tablet)), 'DEVICE')).toBeNull();
  });
});

describe('chat', () => {
  it('delivers a private message to the two people only, and shows links as text', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const dave = await h.person('Dave');
    const g = await h.group('Family', pat, [mary, dave]);
    await h.call(pat.token, 'POST', `/api/groups/${g.id}/messages`, { to: g.members.Mary, text: 'Psst: example.com' });
    expect(h.sent.filter((s) => s.message.t === 'message').map((s) => s.personId).sort()).toEqual([pat.personId, mary.personId].sort());
    const thread = await h.call(mary.token, 'GET', `/api/groups/${g.id}/messages?with=${g.members.Pat}`);
    expect(thread.body.messages.map((m: any) => m.text)).toEqual(['Psst: example.com']);
    const daves = await h.call(dave.token, 'GET', `/api/groups/${g.id}/messages?with=${g.members.Pat}`);
    expect(daves.body.messages).toEqual([]);
    expect((await h.call(pat.token, 'POST', `/api/groups/${g.id}/messages`, { text: 'x'.repeat(1001) })).status).toBe(400);
    expect((await h.call(mary.token, 'POST', `/api/groups/${g.id}/read`, { with: g.members.Pat })).status).toBe(200);
    for (const junk of ['x'.repeat(5000), g.members.Mary, 'nobody']) {
      expect((await h.call(mary.token, 'POST', `/api/groups/${g.id}/read`, { with: junk })).status).toBe(404);
    }
    expect((await h.call(pat.token, 'POST', `/api/groups/${g.id}/messages`, { quick: 'kettle' })).body.text).toBe(QUICK_REPLIES.find((q) => q.id === 'kettle')!.text);
  });
});
