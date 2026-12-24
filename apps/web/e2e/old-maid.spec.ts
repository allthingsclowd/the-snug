/** Old Maid in a browser: whole games against computers at both phone sizes, a full table of eight, and two people together. */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { oldMaid, seededRng } from '@snug/engine';
import { PHONES, SHOTS, axe, fitter, openSaved, solo, together } from './family.ts';
import type { Phone } from './family.ts';

/** Takes a card, if it's this person's go and the cards are held out. */
async function take(page: Page, turn: number): Promise<boolean> {
  const fan = page.locator('.maid-fan button');
  const n = await fan.count();
  if (!n) return false;
  await fan.nth((turn * 5) % n).click();
  await page.getByRole('button', { name: /^Take card \d+ from / }).click();
  return true;
}

for (const phone of Object.keys(PHONES) as Phone[]) {
  for (const computers of [4, 1]) {
    test(`a whole game of Old Maid against ${computers} fits a ${phone} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: PHONES[phone] });
      const page = await context.newPage();
      await page.clock.install();
      await solo(page, /^Old Maid/, computers);
      const { check, seen } = fitter(page);
      const shots = new Set<string>();
      const shoot = async (name: string) => {
        if (shots.has(name)) return;
        shots.add(name);
        await page.screenshot({ path: `${SHOTS}/maid-${phone}-${computers + 1}-${name}.png`, animations: 'disabled' });
      };
      let turn = 0;
      for (let i = 0; i < 1500 && !(await page.locator('.result').isVisible()); i++) {
        await check('table');
        const said = await page.evaluate(() => document.querySelector('.bubble')?.textContent ?? '');
        await shoot(!said ? 'deal' : / put down \w+ pairs?\./.test(said) ? 'pairs' : /You took|from you/.test(said) ? 'your-card' : / took /.test(said) ? 'took' : /put down a pair of/.test(said) ? 'pair' : /safe/.test(said) ? 'safe' : 'no-pair');
        if (await page.locator('.maid-fan').isVisible()) {
          await check('your-turn');
          if (turn === 0) {
            // The last one: there may be only one card held out.
            await page.locator('.maid-fan button').last().click();
            await check('picked');
            await shoot('picked');
            await axe(page, 'Old Maid, picked');
            await page.locator('.maid-fan button').last().click();
          }
          await take(page, turn++);
        }
        await page.clock.runFor(1900);
      }
      await expect(page.locator('.result')).toBeVisible();
      await expect(page.locator('.result h2')).toHaveText(/left with the Old Maid/);
      await expect(page.locator('.result')).not.toContainText('Final scores');
      await check('over');
      await shoot('over');
      expect(Object.fromEntries(seen)).toEqual({});
      await context.close();
    });
  }

  test(`eight at Old Maid fit a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    const rng = seededRng(5);
    let { state } = oldMaid.oldMaid.start({ players: 8, options: {} }, rng);
    while (state.phase === 'pairs') ({ state } = oldMaid.oldMaid.dealerActs(state, rng));
    // Your go, and the last player is already out.
    state = { ...state, turn: 0, fan: [...state.hands[1]!], hands: state.hands.map((h, i) => (i === 7 ? [] : h)) };
    await openSaved(page, 'old-maid', state, ['You', 'Bartholomew', 'Mary', 'Pat', 'Dave', 'Aoife', 'Nora', 'Fionn']);
    await expect(page.locator('.maid-fan')).toBeVisible();
    await expect(page.locator('.seat').last()).toContainText('out, safe');
    await page.locator('.maid-fan button').first().click();
    await page.waitForTimeout(500);
    await check('eight');
    await page.screenshot({ path: `${SHOTS}/maid-${phone}-eight.png` });
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });
}

test('two people play a whole game of Old Maid together', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Old Maid/, /^Old Maid/);
  for (const page of pages) await page.clock.install();
  let turn = 0;
  for (let i = 0; i < 1200 && !(await pages[0]!.locator('.result').isVisible()); i++) {
    for (const page of pages) if (await take(page, turn)) turn++;
    for (const page of pages) await page.clock.runFor(1900);
    await pages[0]!.waitForTimeout(20);
  }
  for (const page of pages) {
    for (let i = 0; i < 20 && !(await page.locator('.result').isVisible()); i++) await page.clock.runFor(3100);
    await expect(page.locator('.result h2')).toHaveText(/left with the Old Maid/);
  }
  // Exactly one of the two was left with her.
  const mine = await Promise.all(pages.map((p) => p.locator('.result h2').textContent()));
  expect(mine.filter((t) => t!.startsWith('You were'))).toHaveLength(1);
});
