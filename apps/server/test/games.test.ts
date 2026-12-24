/** Games through the server: double taps, no peeking, minding hands, and slow play that respects the night. */
import { describe, expect, it } from 'vitest';
import { fullDeck, seededRng, gameById } from '@snug/engine';
import { isNight } from '../src/core/index.ts';
import { key } from '../src/core/model.ts';
import type { GameRecord } from '../src/core/model.ts';
import { harness } from './harness.ts';

type H = ReturnType<typeof harness>;

/** Chooses a move for a person from what their phone was sent, as a computer player would. */
function choose(view: any, seed: number) {
  return gameById(view.__game).think(view, 'gentle', seededRng(seed));
}

/** Plays every person's turns until the game ends, by HTTP, as their phones would. */
async function playOut(h: H, gameId: string, tokens: Record<number, string>, limit = 3000) {
  for (let i = 0; i < limit; i++) {
    const anyone = Object.values(tokens)[0]!;
    const t = (await h.call(anyone, 'GET', `/api/games/${gameId}`)).body;
    if (t.over) return t;
    const seat = t.view.turn as number | null;
    if (seat === null || !tokens[seat]) throw new Error('Stuck: nobody here can move');
    const mine = (await h.call(tokens[seat]!, 'GET', `/api/games/${gameId}`)).body;
    const res = await h.call(tokens[seat]!, 'POST', `/api/games/${gameId}/move`, { seq: mine.seq, move: choose({ ...mine.view, __game: mine.gameId }, i) });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
  }
  throw new Error('Never finished');
}

async function stored(h: H, gameId: string): Promise<GameRecord> {
  return (await h.ports.store.get<GameRecord>(key.game(gameId), 'STATE'))!.body;
}

describe('moves', () => {
  it('ignores a double tap: an old step number changes nothing', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
    const t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    const turnToken = t.view.turn === 0 ? pat.token : mary.token;
    const mine = (await h.call(turnToken, 'GET', `/api/games/${body.id}`)).body;
    const move = choose({ ...mine.view, __game: 'twenty-five' }, 1);
    const first = await h.call(turnToken, 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move });
    expect(first.body.stale).toBe(false);
    const after = await stored(h, body.id);
    const again = await h.call(turnToken, 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move });
    expect(again.status).toBe(200);
    expect(again.body.stale).toBe(true);
    expect((await stored(h, body.id)).seq).toBe(after.seq);
  });

  it('refuses a move out of turn or against the rules', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
    const t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    const [waiter, mover] = t.view.turn === 0 ? [mary, pat] : [pat, mary];
    const w = (await h.call(waiter.token, 'GET', `/api/games/${body.id}`)).body;
    expect((await h.call(waiter.token, 'POST', `/api/games/${body.id}/move`, { seq: w.seq, move: { t: 'play', card: w.view.you.hand[0] } })).status).toBe(409);
    const m = (await h.call(mover.token, 'POST', `/api/games/${body.id}/move`, { seq: w.seq, move: { t: 'play', card: 'not a card' } }));
    expect(m.status).toBe(400);
  });
});

describe('no peeking', () => {
  it.each(['twenty-five', 'forty-five', 'one-hundred-and-ten'])('never sends a phone a card it may not see, through whole games of %s', async (gameId) => {
    const h = harness();
    const people = [await h.person('Pat', { owner: true }), await h.person('Mary'), await h.person('Dave')];
    const g = await h.group('Family', people[0]!, people.slice(1));
    const { body } = await h.call(people[0]!.token, 'POST', `/api/groups/${g.id}/games`, {
      gameId, seats: [g.members.Pat, g.members.Mary, g.members.Dave], pace: 'live',
    });
    const tokens = { 0: people[0]!.token, 1: people[1]!.token, 2: people[2]!.token };
    // After every batch, check what was just sent against the hands as they then stood.
    let seen = 0;
    const check = async () => {
      const rec = await stored(h, body.id);
      const state = rec.state as any;
      for (const s of h.sent.slice(seen)) {
        if (s.message.t !== 'frames') continue;
        const seat = people.findIndex((p) => p.personId === s.personId);
        for (const frame of s.message.frames as any[]) {
          expect(frame.view.you?.seat).toBe(seat);
          if (frame.view.dealNo !== state.dealNo) continue;
          const hidden = new Set<string>([...state.stock, ...state.kitty]);
          state.hands.forEach((hand: string[], i: number) => i !== seat && hand.forEach((c) => c !== state.turnUp && hidden.add(c)));
          if (state.thrown && state.thrown.seat !== seat) state.thrown.cards.forEach((c: string) => hidden.add(c));
          // The last deal's summary names its best trump, which everyone saw played, and may now be in a new hand.
          const text = JSON.stringify({ ...frame, view: { ...frame.view, lastDeal: null } });
          for (const c of fullDeck()) if (hidden.has(c)) expect(text, `seat ${seat} was sent ${c}`).not.toMatch(new RegExp(`"${c}"`));
        }
      }
      seen = h.sent.length;
    };
    for (let i = 0; i < 3000; i++) {
      await check();
      const t = (await h.call(tokens[0], 'GET', `/api/games/${body.id}`)).body;
      if (t.over) break;
      const seat = t.view.turn as 0 | 1 | 2;
      const mine = (await h.call(tokens[seat], 'GET', `/api/games/${body.id}`)).body;
      await h.call(tokens[seat], 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move: choose({ ...mine.view, __game: gameId }, i) });
    }
    expect((await stored(h, body.id)).seq).toBeGreaterThan(10);
    // The group summary never carries a hand either.
    const page = JSON.stringify((await h.call(tokens[1], 'GET', `/api/groups/${g.id}`)).body.games);
    expect(page).not.toMatch(/"hand"/);
  });

  it('posts the result in the group chat, as the dealer', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const g = await h.group('Family', pat);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', seats: [g.members.Pat, 'gentle', 'sharp'], pace: 'live' });
    await playOut(h, body.id, { 0: pat.token });
    const chat = (await h.call(pat.token, 'GET', `/api/groups/${g.id}/messages`)).body.messages;
    expect(chat.at(-1)).toMatchObject({ from: 'dealer', dealer: true });
    expect(chat.at(-1).text).toMatch(/^Twenty-Five: .+ won\.$/);
  });
});

describe('computer players', () => {
  it('are for one person on their own, never at a table of people', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    const mixed = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, g.members.Mary, 'gentle'], pace: 'live' });
    expect(mixed.status).toBe(400);
    expect(mixed.body.error).toBe('Computer players are for one person on their own');
    const alone = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, 'gentle', 'sharp'], pace: 'live' });
    expect(alone.status).toBe(200);
    const people = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
    expect(people.status).toBe(200);
  });
});

describe('minding a hand', () => {
  it('lets you hand yours to the computer at any time, and others only after you’ve been quiet a while', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
    let t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    // Make sure it's Mary's go.
    while (t.view.turn !== 1) {
      const mine = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
      await h.call(pat.token, 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move: choose({ ...mine.view, __game: 'forty-five' }, 3) });
      t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    }
    expect((await h.call(pat.token, 'POST', `/api/games/${body.id}/mind`, { seat: 1 })).status).toBe(409);
    await h.skip(91_000);
    expect((await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body.seats[1].canMind).toBe(true);
    expect((await h.call(pat.token, 'POST', `/api/games/${body.id}/mind`, { seat: 1 })).status).toBe(200);
    t = (await h.call(mary.token, 'GET', `/api/games/${body.id}`)).body;
    expect(t.seats[1].minded).toBe(true);
    expect(t.view.turn === 1).toBe(false); // the computer played for her
    expect((await h.call(mary.token, 'POST', `/api/games/${body.id}/take-back`)).status).toBe(200);
    expect((await h.call(mary.token, 'GET', `/api/games/${body.id}`)).body.seats[1].minded).toBe(false);
  });
});

describe('a slow game over three pretend days', () => {
  it('reminds people only in their own daytime, at most twice a turn, and nobody forfeits', async () => {
    // Noon in London on Christmas Eve is 11pm in Sydney.
    const h = harness(Date.UTC(2026, 11, 24, 12, 0));
    const pat = await h.person('Pat', { owner: true, timeZone: 'Europe/London' });
    const aoife = await h.person('Aoife', { timeZone: 'Australia/Sydney' });
    const g = await h.group('Cousins', pat, [aoife]);
    const people = { [pat.personId]: { tz: 'Europe/London', token: pat.token }, [aoife.personId]: { tz: 'Australia/Sydney', token: aoife.token } };
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', seats: [g.members.Pat, g.members.Aoife], pace: 'slow' });
    const nudges: { personId: string; at: number }[] = [];
    let seen = 0;
    const collect = () => {
      for (const s of h.sent.slice(seen)) if (s.message.t === 'nudge') nudges.push({ personId: s.personId, at: h.now() });
      seen = h.sent.length;
    };
    // Over three days, each person plays only at 7pm their own time, whenever it's their go then.
    const end = h.now() + 3 * 86_400_000;
    while (h.now() < end) {
      await h.skip(3_600_000);
      collect();
      const t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
      if (t.over) break;
      const seat = t.view.turn as number;
      const who = seat === 0 ? pat : aoife;
      const hour = new Intl.DateTimeFormat('en-GB', { timeZone: people[who.personId]!.tz, hour: 'numeric', hourCycle: 'h23' }).format(h.now());
      if (Number(hour) === 19) {
        const mine = (await h.call(who.token, 'GET', `/api/games/${body.id}`)).body;
        await h.call(who.token, 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move: choose({ ...mine.view, __game: 'twenty-five' }, h.now()) });
      }
    }
    expect(nudges.length).toBeGreaterThan(0);
    for (const n of nudges) {
      expect(isNight(n.at, { timeZone: people[n.personId]!.tz, quietFrom: 21, quietUntil: 9 }), `nudge at ${new Date(n.at).toISOString()}`).toBe(false);
    }
    const rec = await stored(h, body.id);
    expect(rec.seats.every((s) => !s.bot)).toBe(true);
  });

  it('sends no reminders to someone whose dial is set to Quiet', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('Family', pat, [mary]);
    await h.call(mary.token, 'POST', '/api/me', { settings: { dial: 'quiet' } });
    await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'twenty-five', seats: [g.members.Mary, g.members.Pat], pace: 'slow' });
    await h.skip(3 * 86_400_000);
    expect(h.sent.some((s) => s.personId === mary.personId && s.message.t === 'nudge')).toBe(false);
  });
});

describe('the dealer’s tone', () => {
  it('turns clean for everyone the moment someone says kids are in the room', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const g = await h.group('The Lads', pat, [mary]);
    await h.call(pat.token, 'POST', `/api/groups/${g.id}`, { tone: 'rude' });
    expect((await h.call(mary.token, 'POST', `/api/groups/${g.id}/kids`)).status).toBe(200);
    expect((await h.call(pat.token, 'GET', `/api/groups/${g.id}`)).body.group.kids).toBe(true);
    // Only the organiser can switch it back off.
    expect((await h.call(mary.token, 'POST', `/api/groups/${g.id}`, { kids: false })).status).toBe(403);
  });
});

describe('minding someone else’s hand', () => {
  it('is only for someone at the table', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const dave = await h.person('Dave');
    const g = await h.group('Family', pat, [mary, dave]);
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'forty-five', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
    let t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    while (t.view.turn !== 1) {
      await h.call(pat.token, 'POST', `/api/games/${body.id}/move`, { seq: t.seq, move: choose({ ...t.view, __game: 'forty-five' }, 3) });
      t = (await h.call(pat.token, 'GET', `/api/games/${body.id}`)).body;
    }
    await h.skip(5 * 60_000);
    expect((await h.call(dave.token, 'POST', `/api/games/${body.id}/mind`, { seat: 1 })).status).toBe(409);
    expect((await h.call(pat.token, 'POST', `/api/games/${body.id}/mind`, { seat: 1 })).status).toBe(200);
  });
});
