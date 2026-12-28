/** Pictures in the coach, and the quick guide that opens over a game without leaving it. */
import { expect, test } from '@playwright/test';
import { GAMES } from '@snug/engine';
import { PHONES, SHOTS, axe, together } from './family.ts';
import { IPADS } from './house.ts';

const pictured = (id: string) => ['twenty-five', 'texas-holdem', 'solitaire', 'who-am-i', 'pontoon', 'switch'].includes(id);

for (const game of GAMES) {
  test(`${game.name}: the coach shows pictures and never scrolls, and the guide opens over the game`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES.small });
    const page = await context.newPage();
    await page.goto('/#/solo');
    await page.getByRole('radio', { name: new RegExp(`^${game.name}`) }).check({ force: true });
    await page.getByRole('button', { name: 'Deal me in' }).click();
    // Until it opens, the long page of games to choose from is still there.
    await expect(page.locator('.coach')).toBeVisible();
    let pictures = 0;
    const next = page.getByRole('button', { name: 'Next', exact: true });
    for (let step = 1; ; step++) {
      if (await page.locator('.coach .picture').count()) {
        pictures++;
        if (pictured(game.id)) await page.screenshot({ path: `${SHOTS}/coach-${game.id}-${step}.png` });
      }
      for (const size of [IPADS.upright[0]!, IPADS.sideways[0]!, PHONES.small]) {
        await page.setViewportSize(size);
        const over = await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth]);
        expect.soft(over[0], `step ${step} is too tall at ${size.width} wide`).toBeLessThanOrEqual(1);
        expect.soft(over[1], `step ${step} is too wide at ${size.width} wide`).toBeLessThanOrEqual(1);
      }
      if (!(await next.isVisible())) break;
      await next.click();
    }
    expect(pictures).toBeGreaterThan(1);
    await axe(page, `${game.id} coach`);
    await page.getByRole('button', { name: 'Got it, let’s play' }).click();

    const address = page.url();
    await page.getByRole('button', { name: 'Quick guide' }).click();
    const guide = page.getByRole('dialog', { name: 'Quick guide' });
    await expect(guide.locator('.picture').first()).toBeVisible();
    expect(await guide.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await axe(page, `${game.id} guide`);
    await page.screenshot({ path: `${SHOTS}/guide-${game.id}.png` });
    await guide.getByRole('button', { name: 'Close' }).click();
    await expect(guide).toHaveCount(0);
    expect(page.url()).toBe(address);

    // The whole tutorial again, and back to the same game.
    await page.getByRole('button', { name: 'Quick guide' }).click();
    await guide.getByRole('button', { name: 'Walk me through it again' }).click();
    await expect(page.locator('.coach')).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.locator('.coach')).toHaveCount(0);
    expect(page.url()).toBe(address);
    await context.close();
  });
}

test('in Twenty-Five the guide shows the trumps of this deal, and marks only your own cards', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Twenty-Five/, /^Twenty-Five/);
  for (const page of pages) {
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    if (await skip.isVisible()) await skip.click();
    await expect(page.locator('.your-hand .card').first()).toBeVisible();
    const hand = await page.locator('.your-hand .hand .card').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!.split(',')[0]!));
    await page.getByRole('button', { name: 'Quick guide' }).click();
    const guide = page.getByRole('dialog', { name: 'Quick guide' });
    await expect(guide.getByRole('heading', { name: /are trumps now/ })).toBeVisible();
    const marked = await guide.locator('.held .card').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!));
    expect(marked.sort()).toEqual(hand.sort());
    await guide.getByRole('button', { name: 'Close' }).click();
  }
});
