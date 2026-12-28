/** One person on two devices: how the second one gets in, what follows them there, and staying signed in. */
import { describe, expect, it } from 'vitest';
import { DAY } from '../src/core/model.ts';
import { harness } from './harness.ts';

type Harness = ReturnType<typeof harness>;
const sit = async (h: Harness, secret: string, device = 'iPad') => (await h.call(null, 'POST', `/api/invites/${secret}/sit`, { device })).setToken!;

/** Pat runs Family, with Mary in it on her phone. */
async function setup() {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const mary = await h.person('Mary');
  const family = await h.group('Family', pat, [mary]);
  const addTablet = (token = pat.token, member = family.members.Mary) => h.call(token, 'POST', `/api/groups/${family.id}/members/${member}/device`, {});
  return { h, pat, mary, family, addTablet };
}

/** Mary's phone, with an iPad she has added herself. */
async function both() {
  const s = await setup();
  const { h, mary } = s;
  const token = await sit(h, (await h.call(mary.token, 'POST', '/api/me/devices')).body.secret);
  const waiting = (await h.call(mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
  await h.call(mary.token, 'POST', `/api/me/devices/${waiting.id}/approve`, {});
  return { ...s, ipad: { token, id: waiting.id as string } };
}

describe('a tablet the organiser adds for somebody', () => {
  it('gets in only when they say so on their own phone, which keeps working', async () => {
    const { h, pat, mary, family, addTablet } = await setup();
    const { status, body } = await addTablet();
    expect(status).toBe(200);
    expect(body.left).toBe(7 * DAY);
    expect((await h.call(null, 'GET', `/api/invites/${body.secret}`)).body).toMatchObject({ kind: 'device', name: 'Mary', by: 'Pat' });
    const ipad = await sit(h, body.secret);
    expect((await h.call(ipad, 'GET', `/api/groups/${family.id}`)).status).toBe(404);
    // Pat made the link, but only Mary's phone can say yes.
    const waiting = (await h.call(mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
    expect(waiting).toMatchObject({ label: 'iPad', main: true });
    expect((await h.call(pat.token, 'POST', `/api/me/devices/${waiting.id}/approve`, {})).status).toBe(404);
    expect((await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body).toEqual([]);
    await h.call(mary.token, 'POST', `/api/me/devices/${waiting.id}/approve`, {});
    for (const token of [ipad, mary.token]) expect((await h.call(token, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
  });
  it('can be made only by the organiser, and only while Mary is in the group and Pat runs it', async () => {
    const { h, pat, mary, family, addTablet } = await setup();
    expect((await addTablet(mary.token)).status).toBe(403);
    const { secret } = (await addTablet()).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/remove`, {});
    expect((await h.call(null, 'GET', `/api/invites/${secret}`)).status).toBe(404);
    expect((await addTablet()).status).toBe(404);
  });
  it('gets nowhere once whoever made the link no longer runs the group', async () => {
    const { h, pat, mary, family, addTablet } = await setup();
    const dave = await h.person('Dave', { owner: true });
    const club = await h.group('Club', dave, [mary, pat]);
    const { secret } = (await h.call(dave.token, 'POST', `/api/groups/${club.id}/members/${club.members.Mary}/device`, {})).body;
    const sly = await sit(h, secret);
    const asking = async () => (await h.call(mary.token, 'GET', '/api/me')).body.devices.find((d: any) => d.pending);
    const { id, by } = await asking();
    expect(by).toBe('Dave');
    await h.call(pat.token, 'POST', `/api/groups/${club.id}/members/${club.members.Dave}/remove`, {});
    expect(await asking()).toBeUndefined();
    expect((await h.call(mary.token, 'POST', `/api/me/devices/${id}/approve`, {})).status).toBe(404);
    expect((await h.call(sly, 'GET', `/api/groups/${family.id}`)).status).toBe(404);
    // One that is still asked for by somebody who does run it says who that is, and her own says nobody.
    await sit(h, (await addTablet()).body.secret);
    expect((await asking()).by).toBe('Pat');
    await h.call(mary.token, 'POST', `/api/me/devices/${(await asking()).id}/remove`, {});
    await sit(h, (await h.call(mary.token, 'POST', '/api/me/devices')).body.secret);
    expect((await asking()).by).toBeNull();
  });
  it('is never made for whoever runs The Snug', async () => {
    const { h, pat, mary } = await setup();
    const club = await h.group('Club', mary, [pat]);
    const res = await h.call(mary.token, 'POST', `/api/groups/${club.id}/members/${club.members.Pat}/device`, {});
    expect(res).toMatchObject({ status: 409, body: { error: expect.stringMatching(/Pat runs The Snug/) } });
  });
  it('isn’t made when no phone of theirs could say yes', async () => {
    const { h, pat, family, addTablet } = await setup();
    const link = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`)).body;
    await sit(h, link.secret, 'New phone');
    const [phone] = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${phone.memberId}/phones/${phone.phone}/confirm`);
    expect(await addTablet()).toMatchObject({ status: 409, body: { error: expect.stringMatching(/let in as a new phone/) } });
  });
});

describe('what follows somebody to their other device', () => {
  const game = (id: string, seq: number) => ({ id, seq, setup: { gameId: 'solitaire' }, state: { made: 'up' } });
  const sent = (over: object) => ({ rev: 0, at: 1000, game: null, tally: { played: 0, won: 0 }, coached: [], ...over });
  const save = (h: Harness, token: string, over: object) => h.call(token, 'POST', '/api/me/progress', sent(over));
  const read = async (h: Harness, token: string) => (await h.call(token, 'GET', '/api/me/progress')).body;

  it('is the game they were playing, and it goes on from there', async () => {
    const { h, mary, ipad, pat } = await both();
    expect(await read(h, ipad.token)).toEqual({ rev: 0, at: 0, game: null, others: { played: 0, won: 0 }, coached: [] });
    expect((await save(h, mary.token, { game: game('a', 5) })).body).toMatchObject({ rev: 1, game: game('a', 5) });
    expect(await read(h, ipad.token)).toMatchObject({ rev: 1, game: game('a', 5) });
    expect((await save(h, ipad.token, { rev: 1, game: game('a', 9), at: 2000 })).body.rev).toBe(2);
    expect((await read(h, mary.token)).game.seq).toBe(9);
    // The other device hears of it at once, and nobody else hears anything.
    expect((await h.heardBy(ipad.token)).filter((m) => m.t === 'progress')).toEqual([{ t: 'progress', rev: 1 }, { t: 'progress', rev: 2 }]);
    expect((await h.heardBy(pat.token)).filter((m) => m.t === 'progress')).toEqual([]);
    expect(await read(h, pat.token)).toMatchObject({ rev: 0, game: null });
  });
  it('keeps the further on of two copies of one game, whichever clock is ahead', async () => {
    const { h, mary, ipad } = await both();
    await save(h, mary.token, { game: game('a', 20) });
    expect((await save(h, ipad.token, { game: game('a', 7), at: 9000 })).body.game.seq).toBe(20);
    expect((await save(h, ipad.token, { game: game('a', 25), at: 1 })).body.game.seq).toBe(25);
  });
  it('keeps the one played last of two different games, and doesn’t ask', async () => {
    const { h, mary, ipad } = await both();
    await save(h, mary.token, { game: game('a', 5), at: 1000 });
    expect((await save(h, ipad.token, { game: game('b', 50), at: 900 })).body.game.id).toBe('a');
    expect((await save(h, ipad.token, { game: game('b', 2), at: 1100 })).body.game.id).toBe('b');
    // A new iPad with nothing on it takes nothing away.
    expect((await save(h, ipad.token, { at: 0 })).body.game.id).toBe('b');
  });
  it('never lets having no game wipe one out when a device is added', async () => {
    const { h, mary, ipad } = await both();
    await save(h, mary.token, { game: null, at: 5000 });
    // From before anybody kept when it was played.
    expect((await save(h, ipad.token, { game: game('old', 30), at: 1 })).body.game?.id).toBe('old');
    expect((await save(h, mary.token, { rev: 1, game: null, at: 9000 })).body.game?.id).toBe('old');
    // Put away on one that had it, it is put away.
    expect((await save(h, mary.token, { rev: 3, game: null, at: 9001 })).body.game).toBeNull();
  });
  it('doesn’t let a clock set to next year win for ever', async () => {
    const { h, mary, ipad } = await both();
    await save(h, mary.token, { game: game('a', 5), at: h.now() + 365 * DAY });
    await h.skip(1000);
    expect((await save(h, ipad.token, { game: game('b', 2), at: h.now() })).body.game.id).toBe('b');
  });
  it('adds up the games of Solitaire from each device, and what the coach has covered', async () => {
    const { h, mary, ipad } = await both();
    await save(h, mary.token, { tally: { played: 4, won: 1 }, coached: ['rummy'] });
    const there = (await save(h, ipad.token, { rev: 1, tally: { played: 2, won: 1 }, coached: ['switch'] })).body;
    expect(there).toMatchObject({ others: { played: 4, won: 1 }, coached: ['rummy', 'switch'] });
    await save(h, ipad.token, { rev: 2, tally: { played: 3, won: 1 } });
    expect(await read(h, mary.token)).toMatchObject({ others: { played: 3, won: 1 }, coached: ['rummy', 'switch'] });
  });
  it('is only for their own devices, let in, and signed in', async () => {
    const { h, mary, ipad } = await both();
    await h.call(mary.token, 'POST', `/api/me/devices/${ipad.id}/remove`, {});
    expect((await save(h, ipad.token, {})).status).toBe(401);
    const waiting = await sit(h, (await h.call(mary.token, 'POST', '/api/me/devices')).body.secret);
    for (const method of ['GET', 'POST']) expect((await h.call(waiting, method, '/api/me/progress', sent({}))).status).toBe(403);
    expect((await h.call(null, 'GET', '/api/me/progress')).status).toBe(401);
  });
  it('refuses nonsense', async () => {
    const { h, mary } = await setup();
    for (const over of [{ game: 'x' }, { game: { id: 'a', seq: 'five' } }, { game: { ...game('a', 1), id: '' } }, { rev: -1 }, { at: 'now' }, { tally: { played: -1, won: 0 } }, { coached: 'all' }, { coached: Array(99).fill('x') }]) {
      expect((await save(h, mary.token, over)).status, JSON.stringify(over)).toBe(400);
    }
    expect((await read(h, mary.token)).rev).toBe(0);
  });
});

describe('a new phone, for somebody with an iPad as well', () => {
  it('takes the group from the old phone and leaves it on the iPad', async () => {
    const { h, pat, mary, family, ipad } = await both();
    const { secret } = (await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`)).body;
    await sit(h, secret, 'iPhone');
    const [phone] = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${phone.memberId}/phones/${phone.phone}/confirm`);
    expect((await h.call(mary.token, 'GET', `/api/groups/${family.id}`)).status).toBe(404);
    expect((await h.call(ipad.token, 'GET', `/api/groups/${family.id}`)).status).toBe(200);
  });
});

describe('two devices open at once', () => {
  it('hear nothing from one that hasn’t been let in, and it hears nothing of them', async () => {
    const { h, mary } = await both();
    const waiting = await sit(h, (await h.call(mary.token, 'POST', '/api/me/devices')).body.secret);
    expect((await h.call(waiting, 'POST', '/api/me/here', {})).status).toBe(403);
    await h.call(mary.token, 'POST', '/api/me/here', {});
    await h.call(mary.token, 'POST', '/api/me/progress', { rev: 0, at: 1, game: null, tally: { played: 1, won: 0 }, coached: [] });
    expect((await h.heardBy(waiting)).filter((m) => m.t !== 'changed')).toEqual([]);
  });
  it('each hear which was touched last', async () => {
    const { h, mary, ipad } = await both();
    await h.call(ipad.token, 'POST', '/api/me/here', {});
    for (const token of [ipad.token, mary.token]) expect((await h.heardBy(token)).filter((m) => m.t === 'here')).toEqual([{ t: 'here', device: ipad.id }]);
  });
});

describe('staying signed in', () => {
  it('is renewed each time The Snug opens, for a browser but not for a test tab', async () => {
    const { h, mary } = await setup();
    const open = () => h.call(null, 'GET', '/api/me', undefined, { cookie: `snug=${mary.token}` });
    expect(await open()).toMatchObject({ status: 200, setToken: mary.token });
    expect((await h.call(mary.token, 'GET', '/api/me')).setToken).toBeUndefined();
    expect((await h.call(null, 'GET', '/api/me', undefined, { cookie: 'snug=not-a-token-anybody-was-given' })).setToken).toBeUndefined();
    // When it was last here is kept to the day.
    const first = (await open()).body.devices[0].lastSeen;
    await h.skip(DAY + 1);
    await open();
    expect((await open()).body.devices[0].lastSeen).toBe(first + DAY + 1);
  });
});
