/** Chase the Ace through the server, people only: nobody is sent a card they may not know, and the end is announced. */
import { expect, it } from 'vitest';
import { gameById, seededRng } from '@snug/engine';
import type { chaseTheAce } from '@snug/engine';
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
    gameId: 'chase-the-ace', seats: [g.members.Pat, g.members.Mary, g.members.Dave], pace: 'live',
  });
  const game = gameById('chase-the-ace');
  for (let i = 0; i < 2000; i++) {
    const seen = await Promise.all(tokens.map(async (t) => (await h.call(t, 'GET', `/api/games/${body.id}`)).body));
    const views = seen.map((t): chaseTheAce.View => t.view);
    if (seen[0]!.over) {
      const chat = (await h.call(pat.token, 'GET', `/api/groups/${g.id}/messages`)).body.messages;
      expect(chat.at(-1).text).toMatch(/ won\.$/);
      return;
    }
    for (const v of views) {
      // Your own card, one you know was taken from you, and any king turned up to stop a swap or cut by the dealer.
      const may = new Set(cardsIn([v.you!.card, v.you!.took, v.seats.map((s) => s.card), v.last]));
      expect(cardsIn(v).filter((c) => !may.has(c))).toEqual([]);
      for (const s of v.seats) if (s.card) expect(s.card).toMatch(/^K/);
      expect(cardsIn(v.last).every((c) => c.startsWith('"K'))).toBe(true);
      const { took } = v.you!;
      if (took) expect(views[took.seat]!.you!.card).toBe(took.card);
    }
    const seat = views[0]!.turn!;
    const res = await h.call(tokens[seat]!, 'POST', `/api/games/${body.id}/move`, { seq: seen[seat]!.seq, move: game.think(views[seat], 'gentle', seededRng(i)) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }
  throw new Error('Never finished');
});
