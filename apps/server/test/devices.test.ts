/** Devices: what each phone hears on the live channel, and what each may do. */
import { describe, expect, it } from 'vitest';
import type { LiveMessage } from '../src/core/index.ts';
import { harness } from './harness.ts';

const groupOf = (m: LiveMessage): string | null => ('groupId' in m ? m.groupId : null);

/** Mary is in Pat's Family and Dave's Bridge club, with a new phone and a tablet both waiting. */
async function setup() {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const dave = await h.person('Dave', { owner: true });
  const mary = await h.person('Mary');
  const family = await h.group('Family', pat, [mary]);
  const bridge = await h.group('Bridge club', dave, [mary]);
  const link = await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/new-phone`);
  const phone = (await h.call(null, 'POST', `/api/invites/${link.body.secret}/sit`, { device: 'New phone' })).setToken!;
  const own = await h.call(mary.token, 'POST', '/api/me/devices');
  const tablet = (await h.call(null, 'POST', `/api/invites/${own.body.secret}/sit`, { device: 'iPad' })).setToken!;
  /** Chat and a game in each group, with Mary at both tables. */
  async function busy(text: string) {
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/messages`, { text: `${text} in Family` });
    await h.call(dave.token, 'POST', `/api/groups/${bridge.id}/messages`, { text: `${text} in Bridge` });
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/games`, { gameId: 'twenty-five', seats: [family.members.Pat, family.members.Mary], pace: 'live' });
    await h.call(dave.token, 'POST', `/api/groups/${bridge.id}/games`, { gameId: 'twenty-five', seats: [bridge.members.Dave, bridge.members.Mary], pace: 'live' });
  }
  return { h, pat, dave, mary, family, bridge, phone, tablet, busy };
}

describe('live delivery is per device', () => {
  it('sends a waiting new phone and an unapproved tablet nothing from any group', async () => {
    const { h, phone, tablet, busy } = await setup();
    await busy('Hello');
    for (const token of [phone, tablet]) {
      const got = await h.heardBy(token);
      expect(got.filter((m) => groupOf(m) !== null)).toEqual([]);
      for (const m of got) expect(m).toEqual({ t: 'changed', groupId: null });
    }
  });

  it('stops the old phone hearing the group a new phone took, and keeps the others', async () => {
    const { h, pat, mary, family, bridge, phone, busy } = await setup();
    const waiting = (await h.call(pat.token, 'GET', `/api/groups/${family.id}/phones`)).body;
    await h.call(pat.token, 'POST', `/api/groups/${family.id}/members/${family.members.Mary}/phones/${waiting[0].phone}/confirm`);
    const oldBefore = (await h.heardBy(mary.token)).length;
    const newBefore = (await h.heardBy(phone)).length;
    await busy('After');

    const old = (await h.heardBy(mary.token)).slice(oldBefore);
    expect(old.filter((m) => groupOf(m) === family.id)).toEqual([]);
    expect(old.some((m) => m.t === 'message' && groupOf(m) === bridge.id)).toBe(true);
    expect(old.some((m) => m.t === 'frames' && groupOf(m) === bridge.id)).toBe(true);

    const fresh = (await h.heardBy(phone)).slice(newBefore);
    expect(fresh.filter((m) => groupOf(m) === bridge.id)).toEqual([]);
    expect(fresh.some((m) => m.t === 'message' && groupOf(m) === family.id)).toBe(true);
    expect(fresh.some((m) => m.t === 'frames' && groupOf(m) === family.id)).toBe(true);
  });
});
