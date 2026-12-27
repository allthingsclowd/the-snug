/** Coming back to a game that went on without you. */
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, WebSocketRoute } from '@playwright/test';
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

/** Your card has gone down, then the first of the others', and the rest are still to come, at the pace of a real game. */
async function midTrick(browser: Browser, request: APIRequestContext) {
  const page = await someone(browser, request);
  const live: { socket?: WebSocketRoute } = {};
  await page.routeWebSocket(/\/live$/, (socket) => {
    live.socket = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ t: 'ready' })));
  });
  await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = false; });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.reload();
  const house = new House({ gameId: 'twenty-five', players: 5, options: {}, seed: 3 });
  await house.open(page);
  await page.getByRole('region', { name: 'Your hand' }).locator('button.card:not(.dim)').first().click();
  await page.getByRole('button', { name: /^(No, p|P)lay the / }).click();
  await expect.poll(() => house.sent.length).toBe(1);

  const step = async () => Number(await page.locator('.play').getAttribute('data-step'));
  const shown = house.recent[0]!.seq;
  await expect(async () => {
    await page.clock.runFor(100);
    expect(await step()).toBe(shown);
  }).toPass({ intervals: [20] });
  expect(house.recent.length).toBeGreaterThan(3);
  return {
    page, house, step, shown,
    /** Something changes in the group, so the table looks again. */
    change: async () => live.socket!.send(JSON.stringify({ t: 'changed', groupId: null })),
    /** The connection drops, and a moment later it's back. */
    blink: async () => {
      await live.socket!.close();
      await page.clock.runFor(1100);
    },
    /** What the table offers to tell you. */
    missed: async () => {
      await page.getByRole('button', { name: 'Since your last go' }).click();
      return page.getByRole('dialog', { name: 'Since your last go' }).getByRole('listitem');
    },
  };
}

test('the others’ cards go on coming one by one while the table looks again, even after the connection drops', async ({ browser, request }) => {
  const { page, house, step, shown, change, blink } = await midTrick(browser, request);
  for (const [name, again] of [['Kit', change], ['Chris', blink]] as const) {
    house.names[1] = name;
    await again();
    await expect(page.locator('.seat').getByText(name), 'the table has looked again').toBeVisible();
    expect(await step(), name).toBe(shown);
  }
  const steps = [await step()];
  while (steps.at(-1)! < house.seq && steps.length < 200) {
    await page.clock.runFor(100);
    steps.push(await step());
  }
  expect([...new Set(steps)]).toEqual([shown, ...house.recent.slice(1).map((r) => r.seq)]);
  // You have seen it all, so there is nothing you missed.
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Since your last go' })).toHaveCount(0);
  await page.context().close();
});

test('if somebody has played since the connection dropped, you can read that, and all you had not been shown', async ({ browser, request }) => {
  const { page, house, step, shown, blink, missed } = await midTrick(browser, request);
  house.recent.push({ seq: ++house.seq, at: 0, facts: ['Mary is having a think.'], line: null });
  await blink();
  await expect.poll(step).toBe(house.seq);
  await expect(page.getByRole('button', { name: 'Since your last go' })).toBeVisible();
  await expect(await missed()).toHaveText(house.recent.filter((r) => r.seq > shown).flatMap((r) => r.facts));
  await page.context().close();
});

test('if you close the app while the others are still playing, you can read the rest when you come back', async ({ browser, request }) => {
  const { page, house, step, shown, missed } = await midTrick(browser, request);
  await page.reload();
  await expect.poll(step).toBe(house.seq);
  await expect(page.getByRole('button', { name: 'Since your last go' })).toBeVisible();
  await expect(await missed()).toHaveText(house.recent.filter((r) => r.seq > shown).flatMap((r) => r.facts));
  await page.context().close();
});

test('what somebody plays just as your phone gets back is not lost', async ({ browser, request }) => {
  const page = await someone(browser, request);
  let live!: WebSocketRoute;
  await page.routeWebSocket(/\/live$/, (socket) => {
    live = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ t: 'ready' })));
  });
  await page.reload();
  const house = new House({ gameId: 'twenty-five', players: 5, options: {}, seed: 3 });
  await house.open(page);
  const bubble = page.locator('.bubble');

  // The phone asks how things stand, and somebody plays before it hears.
  let asked = 0;
  house.names[1] = 'Kit';
  await page.route('**/api/games/**', async (route) => {
    const json = house.table();
    if (!asked++) {
      live.send(JSON.stringify({ t: 'frames', gameId: house.id, frames: [{ seq: ++house.seq, view: house.view, facts: ['Mary is having a think.'], line: null }] }));
      await expect(bubble).toHaveText('Mary is having a think.');
    }
    await route.fulfill({ json });
  });
  await live.close();
  await expect(page.locator('.seat').getByText('Kit')).toBeVisible();
  await expect(page.locator('.play')).toHaveAttribute('data-step', String(house.seq));
  await page.context().close();
});

test('a card played on an old screen shows you where the game stands now, and says nothing out of date', async ({ browser, request }) => {
  const page = await someone(browser, request);
  const house = new House({ gameId: 'twenty-five', players: 5, options: {}, seed: 3 });
  await house.open(page);
  const bubble = page.locator('.bubble');
  const play = async () => {
    await page.getByRole('region', { name: 'Your hand' }).locator('button.card:not(.dim)').first().click();
    await page.getByRole('button', { name: /^(No, p|P)lay the / }).click();
  };
  await play();
  await house.shown(page);
  await expect(bubble).toBeVisible();

  // Somebody minding your hand has played for you, and this phone hasn't heard.
  house.play(house.game.think(house.view, 'gentle', house.rng));
  const since = house.recent.flatMap((r) => r.facts);
  house.sent = [];
  await play();
  await house.shown(page);
  expect(house.sent).toEqual([]);
  await expect(bubble).toHaveCount(0);
  await page.getByRole('button', { name: 'Since your last go' }).click();
  await expect(page.getByRole('dialog', { name: 'Since your last go' }).getByRole('listitem')).toHaveText(since);
  await page.context().close();
});
