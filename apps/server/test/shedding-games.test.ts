/** Shithead and Switch through the server, people only: nobody is sent a card they may not see, and the end is announced. */
import { describe, expect, it } from 'vitest';
import { gameById, seededRng } from '@snug/engine';
import { harness } from './harness.ts';

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g) ?? [];

describe.each([['shithead', /holding cards, and loses/], ['switch', / won\.$/]] as const)('%s', (gameId, ending) => {
  it('is played to the end by three people', async () => {
    const h = harness();
    const pat = await h.person('Pat', { owner: true });
    const mary = await h.person('Mary');
    const dave = await h.person('Dave');
    const g = await h.group('Family', pat, [mary, dave]);
    const tokens = [pat.token, mary.token, dave.token];
    const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId, seats: [g.members.Pat, g.members.Mary, g.members.Dave], pace: 'live' });
    const game = gameById(gameId);
    for (let i = 0; i < 2000; i++) {
      const seen = await Promise.all(tokens.map(async (t) => (await h.call(t, 'GET', `/api/games/${body.id}`)).body));
      // A hand is only ever in its owner's view, so no card in one hand shows in another's.
      const hands = seen.map((t) => cardsIn(t.view.you.hand));
      expect(new Set(hands.flat()).size).toBe(hands.flat().length);
      seen.forEach((t, a) => hands.forEach((hand, b) => { if (a !== b) expect(cardsIn(t.view).filter((c) => hand.includes(c))).toEqual([]); }));
      if (seen[0]!.over) {
        const chat = (await h.call(pat.token, 'GET', `/api/groups/${g.id}/messages`)).body.messages;
        expect(chat.at(-1).text).toMatch(ending);
        return;
      }
      const seat = seen[0]!.view.turn as number;
      const mine = seen[seat]!;
      const res = await h.call(tokens[seat]!, 'POST', `/api/games/${body.id}/move`, { seq: mine.seq, move: game.think(mine.view, 'gentle', seededRng(i)) });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    throw new Error('Never finished');
  });
});

it('uses the clean name everywhere once kids are in the room', async () => {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const mary = await h.person('Mary');
  const g = await h.group('Family', pat, [mary]);
  const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, { gameId: 'shithead', seats: [g.members.Pat, g.members.Mary], pace: 'live' });
  const everywhere = async () => JSON.stringify([
    (await h.call(mary.token, 'GET', `/api/games/${body.id}`)).body.name,
    (await h.call(mary.token, 'GET', `/api/groups/${g.id}`)).body.games.map((x: { name: string }) => x.name),
    (await h.call(mary.token, 'GET', '/api/groups')).body,
  ]);
  expect(await everywhere()).toContain('Shithead');
  expect((await h.call(mary.token, 'POST', `/api/groups/${g.id}/kids`)).status).toBe(200);
  const after = await everywhere();
  expect(after).toContain('Palace');
  expect(after).not.toMatch(/shit/i);
});
