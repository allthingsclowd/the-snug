/** Bastard Brag in a browser: whole games against computers at both phone sizes, a full table of eight, and two people together. */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { brag, fullDeck, seededRng } from '@snug/engine';
import type { Card } from '@snug/engine';
import { PHONES, SHOTS, axe, carryOn, fitter, openSaved, solo, together } from './family.ts';
import type { Phone } from './family.ts';
import { House, someone } from './house.ts';

const row = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

/** Swaps one, swaps all three, and knocks or stays as they are, turn about, if it's this person's go. */
async function go(page: Page, turn: number): Promise<boolean> {
  const all = page.getByRole('button', { name: 'Swap all three' });
  if (!(await all.isVisible())) return false;
  const end = page.getByRole('button', { name: /^(Knock|Stay as you are)$/ });
  if (turn % 3 === 2 && await end.isVisible()) await end.click();
  else if (turn % 3 === 1) await all.click();
  else {
    await row(page, 'Yours').locator('button').first().click();
    await row(page, 'Middle').locator('button').last().click();
    await page.getByRole('button', { name: /^Swap the .+ for the .+$/ }).click();
  }
  return true;
}

/** Cards laid out by hand, in a game under way. */
function laid(players: number, hands: Card[][], middle: Card[], over: Partial<brag.State>): brag.State {
  const { state } = brag.bastardBrag.start({ players, options: {} }, seededRng(5));
  const used = new Set([...hands.flat(), ...middle]);
  return { ...state, hands, middle, stock: fullDeck().filter((c) => !used.has(c)), did: hands.map((h) => (h.length ? 'swapped' : null)), ...over };
}

for (const phone of Object.keys(PHONES) as Phone[]) {
  for (const computers of [4, 1]) {
    test(`a whole game of Bastard Brag against ${computers} fits a ${phone} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: PHONES[phone] });
      const page = await context.newPage();
      await page.clock.install();
      await solo(page, /^Bastard Brag/, computers);
      const { check, seen } = fitter(page);
      const shots = new Set<string>();
      const shoot = async (name: string) => {
        if (shots.has(name)) return;
        shots.add(name);
        await page.screenshot({ path: `${SHOTS}/brag-${phone}-${computers + 1}-${name}.png`, animations: 'disabled' });
      };
      let turn = 0;
      for (let i = 0; i < 2500 && !(await page.locator('.result').isVisible()); i++) {
        await check('table');
        if (await page.getByRole('button', { name: 'Swap all three' }).isVisible()) {
          await check('your-turn');
          await shoot(turn ? 'your-turn' : 'first-go');
          if (turn === 0) {
            await expect(page.getByRole('button', { name: 'Knock' })).toHaveCount(0);
            await expect(page.locator('.your-hand')).toContainText('No knocking on your first go');
            await axe(page, 'Bastard Brag, your turn');
          }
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

  test(`a knock is plain to see, and whoever is knocked out has time to read the cards, on a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    await openSaved(page, 'bastard-brag', laid(3, [['2C', '4D', '9H'], ['KC', 'KD', 'KH'], ['QC', 'QD', '8S']], ['5S', '7D', '3H'],
      { turn: 0, dealer: 2, knocked: 1, lives: [1, 3, 3], did: [null, 'knocked', 'swapped'], last: { t: 'keep', seat: 2 } }), ['You', 'Mary', 'Pat']);
    await expect(page.locator('.status-line')).toContainText('Mary knocked: last go');
    await expect(page.locator('.your-hand')).toContainText('nine high');
    await page.getByRole('button', { name: 'Stay as you are' }).click();
    const you = page.locator('.brag-round li').first();
    await expect(page.locator('.carry-on')).toBeVisible({ timeout: 15_000 });
    await expect(you).toContainText('out!');
    await expect(page.locator('.brag-round .card:not(.back)')).toHaveCount(9);
    await check('knocked-out');
    await page.screenshot({ path: `${SHOTS}/brag-${phone}-out.png` });
    await carryOn(page);
    await expect(page.getByText('You’re out. Watch how it ends!')).toBeVisible();
    await expect(you.locator('.card')).toHaveCount(0);
    await check('watching');
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });

  test(`eight at Bastard Brag fit a ${phone} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONES[phone] });
    const page = await context.newPage();
    const { check, seen } = fitter(page);
    const pack = fullDeck().filter((c) => !['QD', 'QH', 'QS', '10D', 'KD', '5D'].includes(c));
    // The longest names on the buttons, and the last player already out.
    const hands: Card[][] = [['QD', 'QH', '10D'], ...Array.from({ length: 6 }, (_, i) => pack.slice(i * 3, i * 3 + 3)), []];
    await openSaved(page, 'bastard-brag', laid(8, hands, ['QS', 'KD', '5D'], { turn: 0, dealer: 5, knocked: 1, lives: [3, 3, 2, 1, 3, 2, 1, 0], last: { t: 'keep', seat: 6 } }),
      ['You', 'Bartholomew', 'Mary', 'Pat', 'Dave', 'Aoife', 'Nora', 'Fionn']);
    await expect(page.locator('.brag-round li').last()).toContainText('out');
    await check('eight');
    await row(page, 'Yours').getByRole('button', { name: /^queen of diamonds/ }).click();
    await row(page, 'Middle').getByRole('button', { name: /^queen of spades/ }).click();
    await check('eight-picked');
    await page.screenshot({ path: `${SHOTS}/brag-${phone}-eight.png` });
    await page.getByRole('button', { name: 'Swap the queen of diamonds for the queen of spades' }).click();
    await expect(page.locator('.carry-on')).toBeVisible({ timeout: 25_000 });
    await check('eight-shown');
    await expect(page.locator('.brag-round .card:not(.back)')).toHaveCount(21);
    await page.screenshot({ path: `${SHOTS}/brag-${phone}-eight-shown.png` });
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });
}

/** Each player's words that run out of their own place, where they'd meet the next player's or leave the felt. */
const spills = (page: Page) => page.locator('.brag-round li').evaluateAll((all) => all.flatMap((li) => {
  // What's there only for a screen reader takes up no room.
  for (const e of li.querySelectorAll<HTMLElement>('.sr-only')) e.style.display = 'none';
  const box = li.getBoundingClientRect();
  return [...li.querySelectorAll('.who, .brag-line, .brag-note')].flatMap((e) => {
    const words = document.createRange();
    words.selectNodeContents(e);
    const r = e.classList.contains('who') ? e.getBoundingClientRect() : words.getBoundingClientRect();
    return r.width && (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5) ? [`${e.textContent} in ${Math.round(box.width)}px`] : [];
  });
}));

for (const [phone, viewport] of Object.entries({ ...PHONES, usual: { width: 390, height: 664 } })) {
  test(`what everyone did, and what they held, stays in their own place on a ${phone} iPhone, however many play`, async ({ browser }) => {
    // The widest words there are, for a hand and for a go.
    const hands: Card[][] = [['QD', 'QH', '4C'], ['7S', '8S', '9S'], ['10C', '10H', '2D'], ['QC', '8H', '3S'], ['6D', '6H', '6S'], ['JC', '10D', '9H'], ['QS', '9D', '2H'], ['JS', 'JD', 'JH']];
    const page = await (await browser.newContext({ viewport, reducedMotion: 'reduce' })).newPage();
    const { check, seen } = fitter(page);
    for (const players of [2, 3, 4, 5, 6, 7, 8]) {
      const at = `${phone}-${players}`;
      const state = laid(players, hands.slice(0, players), ['KD', '5D', 'AS'], {
        turn: 0, dealer: 1, knocked: 1, did: Array.from({ length: players }, (_, i) => (['swapped', 'knocked', 'all', 'swapped'] as const)[i % 4]!), last: { t: 'swap', seat: players - 1, give: 'KD', take: '2D' },
      });
      await page.goto('about:blank');
      await openSaved(page, 'bastard-brag', state, ['You', 'Bartholomew', 'Mary', 'Pat', 'Dave', 'Aoife', 'Nora', 'Fionn'].slice(0, players));
      await expect(page.getByRole('button', { name: 'Stay as you are' })).toBeVisible();
      await check(at);
      expect(await spills(page), at).toEqual([]);
      if (players === 4) await page.screenshot({ path: `${SHOTS}/brag-${phone}-four.png` });
      await page.getByRole('button', { name: 'Stay as you are' }).click();
      await expect(page.locator('.brag-fan')).toHaveCount(players, { timeout: 25_000 });
      await check(`${at}-shown`);
      expect(await spills(page), `${at} shown`).toEqual([]);
    }
    expect(Object.fromEntries(seen)).toEqual({});
    await page.context().close();
  });
}

test('someone whose cards are being minded still has their lives on show, at a full table on a small phone', async ({ browser, request }) => {
  const page = await someone(browser, request);
  const { check, seen } = fitter(page);
  await new House({ gameId: 'bastard-brag', players: 8, options: { lives: '5' }, seed: 2, minded: [1, 6] }).open(page);
  for (const at of [1, 6]) {
    const them = page.locator('.brag-round li').nth(at);
    await expect(them).toContainText('minded');
    await expect(them.locator('.lives')).toBeVisible();
  }
  await check('minded');
  expect(Object.fromEntries(seen)).toEqual({});
  await page.context().close();
});

test('two people play a whole game of Bastard Brag together', async ({ browser, request }) => {
  const pages = await together(browser, request, /^Start Bastard Brag/, /^Bastard Brag/);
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
  const ends = await Promise.all(pages.map((p) => p.locator('.result h2').textContent()));
  expect(ends.filter((t) => t!.startsWith('You won'))).toHaveLength(1);
  expect(turn).toBeGreaterThan(3);
});
