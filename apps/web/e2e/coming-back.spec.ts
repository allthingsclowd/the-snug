/** Coming back to a game that went on without you. */
import { expect, test } from '@playwright/test';
import type { WebSocketRoute } from '@playwright/test';
import { House, someone } from './house.ts';

test('what you missed is a tap away when you come back to a game, for as long as it is news', async ({ browser, request }) => {
  const page = await someone(browser, request);
  let live!: WebSocketRoute;
  await page.routeWebSocket(/\/live$/, (socket) => {
    live = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ t: 'ready' })));
  });
  await page.clock.install();
  await page.reload();
  // You're the last of ten to play, so there's plenty to have missed.
  const house = new House({ gameId: 'twenty-five', players: 10, options: {}, seed: 3 });
  const missed = house.recent.flatMap((r) => r.facts);
  expect(missed.length).toBeGreaterThan(1);
  await house.open(page);

  const button = page.getByRole('button', { name: 'Since your last go' });
  const list = page.getByRole('dialog', { name: 'Since your last go' });
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const bubble = page.locator('.bubble');
  /** Opens the list, reads it, and closes it. */
  const read = async (facts: string[]) => {
    await button.click();
    await expect(list.getByRole('listitem')).toHaveText(facts.slice(-12));
    await list.getByRole('button', { name: 'Close' }).click();
  };
  await expect(button, 'in the place of the bubble').toBeVisible();
  await expect(bubble).toHaveCount(0);
  await read(missed);

  // The table looks again every half a minute, and finds nothing new.
  await page.clock.runFor(31_000);
  await expect(button).toBeVisible();
  await read(missed);

  // Somebody plays, and that's the news. What you missed is in the menu.
  live.send(JSON.stringify({ t: 'frames', gameId: house.id, frames: [{ seq: ++house.seq, view: house.view, facts: ['Mary is having a think.'], line: null }] }));
  await expect(bubble).toHaveText('Mary is having a think.');
  await expect(button).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu' }).click();
  await read(missed);

  // The connection drops while the others play on. Back again, the old words are gone, as they're about another table.
  await live.close();
  house.recent = [{ seq: ++house.seq, at: 0, facts: ['Pat played the four of clubs.'], line: null }];
  await page.clock.runFor(5_000);
  await expect(bubble).toHaveCount(0);
  await read(['Pat played the four of clubs.']);

  // Once you have played, there is nothing you missed.
  await page.getByRole('region', { name: 'Your hand' }).locator('button.card:not(.dim)').first().click();
  await page.getByRole('button', { name: /^(No, p|P)lay the / }).click();
  await expect(bubble).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(menu).toBeVisible();
  await expect(button).toHaveCount(0);
  await page.context().close();
});
