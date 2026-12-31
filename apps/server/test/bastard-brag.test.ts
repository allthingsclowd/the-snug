/** Bastard Brag through the server, people only: nobody is sent a card they may not know, and the end is announced. */
import { expect, it } from 'vitest';
import { gameById, seededRng } from '@snug/engine';
import type { brag } from '@snug/engine';
import { harness } from './harness.ts';

const cardsIn = (value: unknown): string[] => JSON.stringify(value).match(/"(?:A|[2-9]|10|J|Q|K)[CDHS]"/g) ?? [];

it('is played to the end by three people', async () => {
  const h = harness();
  const pat = await h.person('Pat', { owner: true });
  const mary = await h.person('Mary');
  const dave = await h.person('Dave');
  const g = await h.group('Family', pat, [mary, dave]);
  const tokens = [pat.token, mary.token, dave.token];
  const { body } = await h.call(pat.token, 'POST', `/api/groups/${g.id}/games`, {
    gameId: 'bastard-brag', seats: [g.members.Pat, g.members.Mary, g.members.Dave], pace: 'live',
  });
  const game = gameById('bastard-brag');
  for (let i = 0; i < 2000; i++) {
    const seen = await Promise.all(tokens.map(async (t) => (await h.call(t, 'GET', `/api/games/${body.id}`)).body));
    const views = seen.map((t): brag.View => t.view);
    if (seen[0]!.over) {
      const chat = (await h.call(pat.token, 'GET', `/api/groups/${g.id}/messages`)).body.messages;
      expect(chat.at(-1).text).toMatch(/^Bastard Brag: .* won\.$/);
      return;
    }
    for (const v of views) {
      // Your own cards, the three in the middle, and what the last player was seen to take.
      const may = new Set(cardsIn([v.you!.hand, v.middle, v.last]));
      expect(cardsIn(v).filter((c) => !may.has(c))).toEqual([]);
      for (const s of v.seats) expect(s.hand).toBeNull();
    }
    const seat = views[0]!.turn!;
    const res = await h.call(tokens[seat]!, 'POST', `/api/games/${body.id}/move`, { seq: seen[seat]!.seq, move: game.think(views[seat], 'gentle', seededRng(i)) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }
  throw new Error('Never finished');
});
