/** Chase the Ace in a browser: whole games against computers at both phone sizes, a full table of eight, and two people together. */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { chaseTheAce, seededRng } from '@snug/engine';
import { PHONES, SHOTS, axe, carryOn, fitter, openSaved, solo, together } from './family.ts';
import type { Phone } from './family.ts';

/** Keeps or swaps, if it's this person's go. */
async function go(page: Page, turn: number): Promise<boolean> {
  const choices = page.locator('.ace-choice button');
  const n = await choices.count();
  if (!n) return false;
  await choices.nth(turn % n).click();
  return true;
}

for (const phone of Object.keys(PHONES) as Phone[]) {
  for (const computers of [4, 1]) {
    test(`a whole game of Chase the Ace against ${computers} fits a ${phone} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: PHONES[phone] });
      const page = await context.newPage();
      await page.clock.install();
      await solo(page, /^Chase the Ace/, computers);
      const { check, seen } = fitter(page);
      const shots = new Set<string>();
      const shoot = async (name: string) => {
        if (shots.has(name)) return;
        shots.add(name);
        await page.screenshot({ path: `${SHOTS}/ace-${phone}-${computers + 1}-${name}.png`, animations: 'disabled' });
      };
      let turn = 0;
      for (let i = 0; i < 1500 && !(await page.locator('.result').isVisible()); i++) {
        await check('table');
        if (await page.locator('.ace-choice').isVisible()) {
          await check('your-turn');
          await shoot('your-turn');
          if (turn === 0) await axe(page, 'Chase the Ace, your turn');
          await go(page, turn++);
        } else if (await page.locator('.carry-on').isVisible()) {
          await check('shown');
          await shoot('shown');
          await carryOn(page);
        }
        await page.clock.runFor(1900);
      }
      await expect(page.locator('.result h2')).toHaveText(/won/);
      await expect(page.locator('.result')).toContainText(/It took \d+ rounds?\./);
      await check('over');
      await shoot('over');
      expect(turn).toBeGreaterThan(0);
      expect(Object.fromEntries(seen)).toEqual({});
      await context.close();
    });
  }

  test(`a dealer's king is seen, and whoever is knocked out has time to read the cards, on a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    const { state } = chaseTheAce.chaseTheAce.start({ players: 3, options: { dealerKing: 'life' } }, seededRng(5));
    const hands = ['6C', '2D', '5H'] as chaseTheAce.State['hands'];
    const laid: chaseTheAce.State = { ...state, turn: 0, dealer: 0, hands, stock: ['KS', '3C'], lives: [1, 3, 3], did: [null, 'kept', 'kept'], last: { t: 'keep', seat: 2 } };
    await openSaved(page, 'chase-the-ace', laid, ['You', 'Mary', 'Pat']);
    await page.getByRole('button', { name: 'Swap with the pack' }).click();
    await expect(page.locator('.ace-round .card:not(.back)')).toHaveAccessibleName('king of spades');
    const you = page.locator('.ace-round li').first();
    await expect(page.locator('.carry-on')).toBeVisible({ timeout: 15_000 });
    await expect(you).toContainText('out!');
    await check('knocked-out');
    await page.screenshot({ path: `${SHOTS}/ace-${phone}-out.png` });
    await carryOn(page);
    await expect(page.getByText('You’re out. Watch how it ends!')).toBeVisible();
    await expect(you.locator('.card')).toHaveCount(0);
    await check('watching');
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });

  test(`eight at Chase the Ace fit a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    const { state } = chaseTheAce.chaseTheAce.start({ players: 8, options: { lives: '5' } }, seededRng(5));
    // You are about to swap with the longest name, after being swapped with; the last player is already out.
    const hands = ['4C', '9D', 'KH', '5S', '2D', 'QC', '8H', null] as chaseTheAce.State['hands'];
    const laid: chaseTheAce.State = {
      ...state, turn: 0, dealer: 5, hands, stock: state.stock.concat(state.hands.filter((c) => c !== null)).filter((c) => !hands.includes(c)),
      lives: [5, 4, 3, 2, 1, 5, 5, 0], took: [{ seat: 6, card: '8H' }, null, null, null, null, null, null, null],
      did: [null, null, null, null, null, null, 'swapped', null], last: { t: 'swap', seat: 6, to: 0 },
    };
    await openSaved(page, 'chase-the-ace', laid, ['You', 'Bartholomew', 'Mary', 'Pat', 'Dave', 'Aoife', 'Nora', 'Fionn']);
    await expect(page.getByText('Nora took your eight of hearts.')).toBeVisible();
    await expect(page.locator('.ace-round li').last()).toContainText('out');
    await check('eight');
    await page.screenshot({ path: `${SHOTS}/ace-${phone}-eight.png` });
    await page.getByRole('button', { name: 'Swap with Bartholomew' }).click();
    await page.waitForTimeout(500);
    await check('eight-swapped');
    // Four computers have their go, and then everyone's card is turned up.
    await expect(page.locator('.carry-on')).toBeVisible({ timeout: 25_000 });
    await check('eight-shown');
    await expect(page.locator('.ace-round .card:not(.back)')).toHaveCount(7);
    await page.screenshot({ path: `${SHOTS}/ace-${phone}-eight-shown.png` });
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });
}

test('two people play a whole game of Chase the Ace together', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Chase the Ace/, /^Chase the Ace/);
  for (const page of pages) await page.clock.install();
  let turn = 0;
  for (let i = 0; i < 1200 && !(await pages[0]!.locator('.result').isVisible()); i++) {
    for (const page of pages) {
      await carryOn(page);
      if (await go(page, turn)) turn++;
    }
    for (const page of pages) await page.clock.runFor(1900);
    await pages[0]!.waitForTimeout(20);
  }
  for (const page of pages) {
    for (let i = 0; i < 20 && !(await page.locator('.result').isVisible()); i++) {
      await carryOn(page);
      await page.clock.runFor(3100);
    }
    await expect(page.locator('.result h2')).toHaveText(/won/);
  }
  // Exactly one of the two won.
  const ends = await Promise.all(pages.map((p) => p.locator('.result h2').textContent()));
  expect(ends.filter((t) => t!.startsWith('You won'))).toHaveLength(1);
  expect(turn).toBeGreaterThan(3);
});
