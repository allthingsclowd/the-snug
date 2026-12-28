/** Go Fish in a browser: whole games against computers at both phone sizes, a full table of six, and two people together. */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goFish, seededRng } from '@snug/engine';
import { PHONES, SHOTS, axe, fitter, looks, openSaved, solo, together } from './family.ts';
import type { Phone } from './family.ts';
import { House, someone } from './house.ts';

/** Asks somebody for something, if it's this person's go. */
async function ask(page: Page, turn: number): Promise<boolean> {
  if (!(await page.getByText('Your turn. Tap a card to ask for.').isVisible())) return false;
  const stacks = page.locator('.kin-stack');
  await stacks.nth(turn % (await stacks.count())).click();
  const asks = page.getByRole('button', { name: /^Ask .+ for / });
  await asks.nth(turn % (await asks.count())).click();
  return true;
}

for (const phone of Object.keys(PHONES) as Phone[]) {
  for (const computers of [4, 1]) {
    test(`a whole game of Go Fish against ${computers} fits a ${phone} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: PHONES[phone] });
      const page = await context.newPage();
      await page.clock.install();
      await solo(page, /^Go Fish/, computers);
      const { check, seen } = fitter(page);
      const shots = new Set<string>();
      const shoot = async (name: string) => {
        if (shots.has(name)) return;
        shots.add(name);
        await page.screenshot({ path: `${SHOTS}/fish-${phone}-${computers + 1}-${name}.png`, animations: 'disabled' });
      };
      let turn = 0;
      for (let i = 0; i < 1500 && !(await page.locator('.result').isVisible()); i++) {
        await check('table');
        const said = await page.evaluate(() => document.querySelector('.bubble')?.textContent ?? '');
        const kind = / asked /.test(said) ? 'asked' : / gave /.test(said) ? 'gave' : /Go fish/.test(said) ? 'go-fish' : /made a book/.test(said) ? 'book' : /You fished a /.test(said) ? 'you-drew' : / fished a /.test(said) ? 'drew' : 'other';
        if (turn > 3 || kind === 'you-drew') await shoot(kind);
        if (await page.getByText('Your turn. Tap a card to ask for.').isVisible()) {
          await check('your-turn');
          if (turn === 6) {
            await shoot('your-turn');
            await page.locator('.kin-stack').first().click();
            await check('picked');
            await shoot('picked');
            await axe(page, 'Go Fish, picked');
            await page.locator('.kin-stack').first().click();
          }
          await ask(page, turn++);
        }
        await page.clock.runFor(1900);
      }
      await expect(page.locator('.result')).toBeVisible();
      await expect(page.locator('.result h2')).toHaveText(/won|tied/);
      await check('over');
      await shoot('over');
      expect(Object.fromEntries(seen)).toEqual({});
      await context.close();
    });
  }

  test(`six at Go Fish, and a very full hand, fit a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    const base = goFish.goFish.start({ players: 6, options: {} }, seededRng(3)).state;
    // You hold one or two of every rank: the widest hand there is.
    const mine = ['AC', '2C', '3C', '4C', '5C', '6C', '7C', '8C', '9C', '10C', 'JC', 'QC', 'KC', '7H', '10H', 'KH', 'KD'] as const;
    const rest = [...base.hands.flat(), ...base.pool].filter((c) => !(mine as readonly string[]).includes(c));
    const hands = [[...mine], ...[0, 1, 2, 3, 4].map((i) => rest.slice(i * 5, i * 5 + 5))];
    const state: goFish.State = { ...base, phase: 'ask', turn: 0, hands, pool: rest.slice(25), last: { t: 'drew', seat: 5, rank: '9', card: null } };
    await openSaved(page, 'go-fish', state, ['You', 'Bartholomew', 'Mary', 'Pat', 'Dave', 'Aoife']);
    await check('six');
    await page.getByRole('button', { name: /king of hearts/ }).click();
    await page.waitForTimeout(500);
    await check('six-picked');
    await page.screenshot({ path: `${SHOTS}/fish-${phone}-six.png` });
    // And while the others play, with the longest lines the bubble has.
    await page.getByRole('button', { name: 'Ask Bartholomew for kings' }).click();
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(1000);
      await check(`six-playing-${i}`);
    }
    await page.screenshot({ path: `${SHOTS}/fish-${phone}-six-playing.png` });
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });
}

test('two people play a whole game of Go Fish together', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Go Fish/, /^Go Fish/);
  for (const page of pages) await page.clock.install();
  let turn = 0;
  for (let i = 0; i < 1200 && !(await pages[0]!.locator('.result').isVisible()); i++) {
    for (const page of pages) if (await ask(page, turn)) turn++;
    for (const page of pages) await page.clock.runFor(1900);
    await pages[0]!.waitForTimeout(20);
  }
  for (const page of pages) {
    for (let i = 0; i < 20 && !(await page.locator('.result').isVisible()); i++) await page.clock.runFor(3100);
    await expect(page.locator('.result h2')).toHaveText(/won|tied/);
  }
  expect(turn).toBeGreaterThan(5);
});

test('while you choose what to ask for next, the cards on the table stay big enough to read', async ({ browser, request }) => {
  const page = await someone(browser, request);
  for (const players of [2, 3, 4, 5, 6]) {
    const hands = [['QC', '2S', '5C', '8C', '8H', 'AC', '10S'], ['QH', '3C'], ['3D', '4C'], ['4D', '6C'], ['6D', '7C'], ['7D', '9C']].slice(0, players);
    const house = new House({ gameId: 'go-fish', players, options: {}, seed: 1, arrange: (state) => (
      { ...state, turn: 0, hands, pool: [...state.hands.flat(), ...state.pool].filter((c) => !hands.flat().includes(c)) }
    ) });
    await house.open(page);
    await page.getByRole('button', { name: /queen of clubs/ }).click();
    await page.getByRole('button', { name: 'Ask Christopher for queens' }).click();
    await house.shown(page);
    await expect(page.locator('.bubble')).toContainText('Christopher gave you one queen. Ask again!');
    await page.getByRole('button', { name: /5 of clubs/ }).click();
    await expect(page.getByRole('button', { name: 'Ask Christopher for fives' })).toBeVisible();
    const small = (await looks(page)).filter((l) => l.narrowest < 24 || l.tall > 1).map((l) => `${l.narrowest}px wide, ${l.tall}px too tall`);
    expect(small, `${players} players`).toEqual([]);
  }
  await page.context().close();
});
