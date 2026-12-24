/** The name of the game stays at the top of the screen all through it. */
import { expect, test } from '@playwright/test';
import { GAMES } from '@snug/engine';
import { PHONES, SHOTS, together } from './family.ts';

test('every game shows its name at the top, beside the buttons, on a small phone', async ({ browser }) => {
  for (const game of GAMES) {
    const context = await browser.newContext({ viewport: PHONES.small });
    const page = await context.newPage();
    await page.goto('/#/solo');
    await page.getByRole('radio', { name: new RegExp(`^${game.name}`) }).check({ force: true });
    await page.getByRole('button', { name: 'Deal me in' }).click();
    // Past the coach, to where the Menu button shares the bar.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
    await expect(page.locator('.topbar h1'), game.id).toHaveText(game.name);
    const bar = await page.locator('.topbar').evaluate((e) => ({ tall: e.getBoundingClientRect().height, wide: document.documentElement.scrollWidth - window.innerWidth }));
    expect(bar.tall, `${game.id}: the bar is no taller than its buttons`).toBeLessThan(60);
    expect(bar.wide, game.id).toBeLessThanOrEqual(1);
    if (game.id === 'one-hundred-and-ten') await page.screenshot({ path: `${SHOTS}/title.png` });
    await context.close();
  }
});

test('two people at a table both see which game it is, and moving away clears it', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Go Fish/, /^Go Fish/);
  for (const page of pages) {
    await expect(page.locator('.topbar h1')).toHaveText('Go Fish');
    await page.goto('/#/groups');
    await expect(page.locator('.topbar h1')).not.toHaveText('Go Fish');
  }
});
