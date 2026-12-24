/** Solitaire on a phone: a whole game by touch, nothing scrolls, no tap is lost, and one player gets everything. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { fullDeck, RANKS, solitaire as sol } from '../../../packages/engine/src/index.ts';
import type { Card } from '../../../packages/engine/src/index.ts';

const SHOTS = 'test-results/screens';
const SIZES = { small: { width: 375, height: 635 }, large: { width: 440, height: 760 } };

async function open(browser: Browser, viewport: { width: number; height: number }, still = false) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { page, errors };
}
async function start(page: Page) {
  await page.goto('/#/solo');
  await page.getByRole('radio', { name: /^Solitaire/ }).check({ force: true });
  await expect(page.getByText('How many computer players?')).toHaveCount(0);
  await expect(page.getByText('How good should they be?')).toHaveCount(0);
}
async function dealMeIn(page: Page) {
  await page.getByRole('button', { name: 'Deal me in' }).click();
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await skip.or(page.locator('.klondike')).first().waitFor();
  if (await skip.isVisible()) await skip.click();
  await expect(page.locator('.klondike')).toBeVisible();
}
const tall = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth));
async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`), `axe on ${label}`).toEqual([]);
}
const saved = (page: Page): Promise<sol.State> => page.evaluate(() => JSON.parse(localStorage.getItem('snug-solo-game')!).state);
/** Lays the table out as the test wants it, and opens it as a game that was already under way. */
async function put(page: Page, state: sol.State) {
  await page.evaluate((s) => {
    localStorage.setItem('snug-coach', 'off');
    localStorage.setItem('snug-solo-game', JSON.stringify({ setup: { gameId: 'solitaire', computers: 0, level: 'gentle', tone: 'clean', options: {} }, state: s, seq: 5, names: ['You'], minded: false }));
  }, state);
  await page.goto('/#/solo/play');
  await page.reload();
  await expect(page.locator('.klondike')).toBeVisible();
}
const base = (): sol.State => ({ ...sol.layOut(fullDeck(), 1, 99), columns: Array.from({ length: 7 }, () => ({ down: [], up: [] })), stock: [], waste: [] });

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`whole games of Solitaire fit a ${size} iPhone, played by hints until one is won`, async ({ browser }) => {
    // The small one also asks for no movement.
    const { page, errors } = await open(browser, viewport, size === 'small');
    await start(page);
    await page.getByText('A deal that can be won').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/${size}-solitaire-setup.png` });
    await dealMeIn(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${size}-solitaire-deal.png` });
    const seen = new Set<string>();
    const check = async (what: string) => { const over = await tall(page); if (over > 1) seen.add(`${what}: ${over}px`); };
    const hint = page.getByRole('button', { name: 'Hint', exact: true });
    const finish = page.getByRole('button', { name: 'Finish it for me' });
    let steps = 0;
    let deals = 1;
    let stuckShot = false;
    for (; steps < 3000; steps++) {
      if (await page.locator('.kl-over').isVisible()) break;
      await check('table');
      if (await finish.isVisible()) {
        await page.screenshot({ path: `${SHOTS}/${size}-solitaire-finish.png` });
        await finish.click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/${size}-solitaire-finishing.png` });
        await expect(page.locator('.kl-over')).toBeVisible({ timeout: 90_000 });
        break;
      }
      if (await page.getByText(/Undo a few, or start a new deal/).isVisible()) {
        if (!stuckShot) await page.screenshot({ path: `${SHOTS}/${size}-solitaire-stuck.png` });
        stuckShot = true;
        await page.getByRole('button', { name: 'New deal' }).click();
        await check('new deal');
        await page.getByRole('button', { name: 'Yes, deal again' }).click();
        await expect(page.getByText(/^Tap a card to move it/)).toBeVisible();
        deals++;
        continue;
      }
      const before = (await saved(page)).log.length;
      await hint.click();
      await page.locator('.kl-card.hinted, .kl-stock.lit').first().waitFor();
      if (steps === 25) { await page.screenshot({ path: `${SHOTS}/${size}-solitaire-hint.png` }); await axe(page, 'Solitaire'); }
      const stock = page.locator('.kl-stock.lit');
      if (await stock.isVisible()) await stock.click();
      else {
        // Let a card that is still sliding arrive.
        await page.waitForTimeout(180);
        const target = page.locator('.kl-card.hinted');
        // -1 is home; otherwise the column the hint points at.
        const column = await page.locator('.kl-col').evaluateAll((els) => els.findIndex((e) => e.matches('.lit') || e.querySelector('.lit')));
        // The strip at the top is all that shows of a card with others on it.
        await target.click({ position: { x: 15, y: 8 }, force: true });
        await page.waitForTimeout(60);
        if ((await saved(page)).log.length === before) {
          // More than one place: take the one the hint meant.
          await check('picked');
          if (steps > 10) await page.screenshot({ path: `${SHOTS}/${size}-solitaire-pick.png` });
          await (column < 0 ? page.locator('.kl-home.lit button').last() : page.locator('.kl-col').nth(column).locator('button').last()).click({ force: true, timeout: 5000 });
        }
      }
      await expect.poll(async () => (await saved(page)).log.length, { intervals: [20, 50, 100] }).toBe(before + 1);
      if (steps === 60) await page.screenshot({ path: `${SHOTS}/${size}-solitaire-middle.png` });
    }
    await expect(page.getByRole('heading', { name: 'You won!' })).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/${size}-solitaire-won.png` });
    await check('over');
    await expect(page.locator('.kl-over')).toContainText(`Games played on this phone: ${deals}. Won: 1.`);
    console.log(`${size}: won after ${deals} deals and ${steps} steps`);
    expect([...seen]).toEqual([]);
    await page.getByRole('button', { name: 'Deal again' }).click();
    await expect(page.locator('.klondike')).toBeVisible();
    expect((await saved(page)).log).toEqual([]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`the longest possible column fits a ${size} iPhone, and every card in it can be read and tapped`, async ({ browser }) => {
    const { page } = await open(browser, viewport);
    await page.goto('/#/solo');
    const run = RANKS.slice().reverse().map((r, i) => `${r}${i % 2 ? 'H' : 'S'}` as Card);
    const rest = fullDeck().filter((c) => !run.includes(c));
    const s = base();
    s.columns[6] = { down: rest.splice(0, 6), up: run };
    for (let c = 0; c < 6; c++) s.columns[c] = { down: rest.splice(0, c), up: rest.splice(0, 1) };
    s.stock = rest;
    await put(page, s);
    await page.waitForTimeout(300);
    // A slow machine may still be fitting the cards to the screen.
    await expect.poll(() => tall(page), { timeout: 3_000 }).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/${size}-solitaire-longest.png` });
    const boxes = await page.locator('.kl-col').nth(6).locator('button.kl-card').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, right: r.right, w: r.width }; }));
    const felt = (await page.locator('.kl-cols').boundingBox())!;
    expect(boxes.at(-1)!.bottom).toBeLessThanOrEqual(felt.y + felt.height + 1);
    expect(boxes.at(-1)!.right).toBeLessThanOrEqual(viewport.width);
    const strips = boxes.slice(1).map((b, i) => b.top - boxes[i]!.top);
    console.log(`${size}: cards ${boxes[0]!.w.toFixed(1)}px wide, tightest strip ${Math.min(...strips).toFixed(1)}px`);
    expect(Math.min(...strips)).toBeGreaterThan(18);
    await page.context().close();
  });
}

test('a quick second tap on the pack turns another card, though the first is still sliding across it', async ({ browser }) => {
  const { page } = await open(browser, SIZES.large);
  await start(page);
  await dealMeIn(page);
  // As the first card sets off, a finger comes down on the pack, and so on the card.
  const touched = await page.evaluate(() => new Promise<string>((done) => {
    const stock = document.querySelector('.kl-stock') as HTMLElement;
    const { x, y } = stock.getBoundingClientRect();
    const at = { clientX: x + 20, clientY: y + 20 };
    const watch = new MutationObserver(() => {
      watch.disconnect();
      const under = document.elementFromPoint(at.clientX, at.clientY)!;
      under.dispatchEvent(new MouseEvent('click', { ...at, detail: 1, bubbles: true }));
      done(under.closest('button')!.className);
    });
    watch.observe(stock, { attributes: true, attributeFilter: ['aria-label'] });
    stock.click();
  }));
  expect(touched).toContain('kl-moving');
  await expect(page.getByRole('button', { name: /22 left/ })).toBeVisible();
  await page.context().close();
});

test('a tap in the instant the cards change is not lost', async ({ browser }) => {
  const { page } = await open(browser, SIZES.large);
  await start(page);
  await dealMeIn(page);
  await page.evaluate(() => {
    const stock = document.querySelector('.kl-stock') as HTMLElement;
    let more = 5;
    // Runs as soon as the new cards are in the page, before the app deals with the next tap waiting.
    new MutationObserver(() => { if (more-- > 0) stock.click(); }).observe(stock, { attributes: true, attributeFilter: ['aria-label'] });
    for (let i = 0; i < 10; i++) stock.click();
  });
  await expect.poll(async () => (await saved(page)).log.length).toBe(15);
  await page.waitForTimeout(300);
  expect((await saved(page)).log.length).toBe(15); // and none counted twice
  await page.context().close();
});

test('quick taps are never lost, a double tap does no harm, and undo goes right back', async ({ browser }) => {
  const { page } = await open(browser, SIZES.large);
  await start(page);
  await dealMeIn(page);
  // Ten taps before the screen can draw once.
  await page.evaluate(() => { for (let i = 0; i < 10; i++) (document.querySelector('.kl-stock') as HTMLElement).click(); });
  await expect.poll(async () => (await saved(page)).log.length).toBe(10);
  await expect(page.getByRole('button', { name: /14 left/ })).toBeVisible();
  // Real taps, as fast as they will go.
  const box = (await page.locator('.kl-stock').boundingBox())!;
  await page.evaluate(() => document.addEventListener('click', () => { const w = window as any; w.clicks = (w.clicks ?? 0) + 1; }, true));
  for (let i = 0; i < 6; i++) { await page.touchscreen.tap(box.x + 20, box.y + 20); await page.waitForTimeout(90); }
  // The browser itself may merge taps that come faster than a finger could; every click it reports must count.
  const clicks = await page.evaluate(() => (window as any).clicks as number);
  console.log(`6 quick touches made ${clicks} clicks`);
  expect(clicks).toBeGreaterThan(0);
  await expect.poll(async () => (await saved(page)).log.length).toBe(10 + clicks);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Undo')!; for (let i = 0; i < 20; i++) b.click(); });
  await expect.poll(async () => (await saved(page)).log.length).toBe(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  // Two aces, one on the other's face-down back: a double tap sends one home and leaves the next alone.
  const s = base();
  const rest = fullDeck().filter((c) => c !== 'AS' && c !== 'AH');
  s.columns[0] = { down: ['AH'], up: ['AS'] };
  s.stock = rest;
  await put(page, s);
  await page.locator('[data-card="AS"]').dblclick();
  await page.waitForTimeout(300);
  expect((await saved(page)).home).toEqual([0, 0, 0, 1]);
  await page.locator('[data-card="AH"]').click();
  await expect.poll(async () => (await saved(page)).home).toEqual([0, 0, 1, 1]);
  await page.context().close();
});

test('a choice of places lights up, a second tap puts the card down, and a card with nowhere to go says so', async ({ browser }) => {
  const { page } = await open(browser, SIZES.small);
  await page.goto('/#/solo');
  const s = base();
  s.columns[0] = { down: ['2C'], up: ['6S'] };
  s.columns[1] = { down: ['3C'], up: ['6C'] };
  s.columns[2] = { down: ['4C'], up: ['5H', '4S'] };
  s.stock = fullDeck().filter((c) => !['2C', '6S', '3C', '6C', '4C', '5H', '4S'].includes(c));
  await put(page, s);
  const five = page.locator('[data-card="5H"]');
  const tapFive = () => five.click({ position: { x: 15, y: 8 }, force: true });
  await tapFive();
  await expect(page.locator('.kl-card.lit')).toHaveCount(2);
  await expect(page.getByText('Where should the five of hearts go?')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/small-solitaire-choice.png` });
  await axe(page, 'choosing');
  await page.waitForTimeout(350);
  await tapFive();
  await expect(page.locator('.kl-card.lit')).toHaveCount(0);
  await page.locator('[data-card="6S"]').click();
  await expect(page.getByText('The six of spades can’t go anywhere just now.')).toBeVisible();
  await tapFive();
  await page.getByRole('button', { name: '6 of clubs: put the five of hearts here' }).click();
  await expect(page.locator('.kl-say')).toContainText('The five of hearts and one more card went on the six of clubs.');
  expect((await saved(page)).columns[1]!.up).toEqual(['6C', '5H', '4S']);
  await page.context().close();
});

test('coming back, the coach, giving up and ending the game all work for one player', async ({ browser }) => {
  const { page, errors } = await open(browser, SIZES.large);
  await start(page);
  await page.getByRole('radio', { name: /^Three cards/ }).check({ force: true });
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.locator('.coach')).toContainText('Welcome to Solitaire');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.locator('.kl-stock').click();
  await expect(page.locator('.kl-waste [data-card]')).toHaveCount(3);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/large-solitaire-three.png` });
  const before = await saved(page);
  await page.reload();
  await expect(page.locator('.kl-waste [data-card]')).toHaveCount(3);
  expect(await saved(page)).toEqual(before);

  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByText('What beats what')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hear the rules again' }).click();
  await expect(page.locator('.coach')).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.locator('.kl-waste [data-card]')).toHaveCount(3);

  await page.getByRole('button', { name: 'New deal' }).click();
  await page.screenshot({ path: `${SHOTS}/large-solitaire-new-deal.png` });
  await page.getByRole('button', { name: 'Keep playing this one' }).click();
  expect(await saved(page)).toEqual(before);
  await page.getByRole('button', { name: 'New deal' }).click();
  await page.getByRole('button', { name: 'Give up and stop here' }).click();
  await expect(page.getByRole('heading', { name: 'Not this time' })).toBeVisible();
  await expect(page.locator('.kl-over')).toContainText('Games played on this phone: 1. Won: 0.');
  await page.screenshot({ path: `${SHOTS}/large-solitaire-gave-up.png` });
  await page.reload();
  await expect(page.locator('.kl-over')).toContainText('Games played on this phone: 1. Won: 0.');
  // A finished game isn't offered to carry on with.
  await page.getByRole('button', { name: 'Choose another game' }).click();
  await expect(page.getByRole('button', { name: 'Deal me in' })).toBeVisible();
  await expect(page.getByText(/on the go/)).toHaveCount(0);

  await start(page);
  await dealMeIn(page);
  await page.locator('.kl-stock').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'End this game' }).click();
  await page.getByRole('button', { name: 'Yes, end it' }).click();
  await expect(page.getByRole('button', { name: 'Deal me in' })).toBeVisible();
  await expect(page.getByText(/on the go/)).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.context().close();
});
