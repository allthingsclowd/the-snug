/** Whole games of Shithead against the computer, on both phone sizes, with nothing ever off the screen. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { gameById, seededRng } from '../../../packages/engine/src/index.ts';
import type { shithead } from '../../../packages/engine/src/index.ts';

const SHOTS = 'test-results/screens';
const PHONES = { small: { width: 375, height: 635 }, large: { width: 440, height: 760 } };

async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(' | ')}`), `axe on ${label}`).toEqual([]);
}

async function open(browser: Browser, size: keyof typeof PHONES) {
  const context = await browser.newContext({ viewport: PHONES[size] });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install();
  return { page, errors };
}

/** Everything must fit, both ways, and every button in the hand must be somewhere a finger can reach. */
function checker(page: Page, name: string) {
  const seen = new Map<string, string>();
  const check = async (step: string) => {
    const bad = await page.evaluate(() => {
      const d = document.documentElement;
      const out: string[] = [];
      if (d.scrollHeight > window.innerHeight + 1) out.push(`${d.scrollHeight - window.innerHeight}px too tall`);
      if (d.scrollWidth > window.innerWidth + 1) out.push(`${d.scrollWidth - window.innerWidth}px too wide`);
      const middle = document.querySelector('.middle');
      if (middle && middle.scrollHeight > middle.clientHeight + 1) out.push(`middle over by ${middle.scrollHeight - middle.clientHeight}px`);
      for (const b of document.querySelectorAll('.your-hand button')) {
        const r = b.getBoundingClientRect();
        if (r.left < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) out.push(`off the screen: ${b.getAttribute('aria-label') ?? b.textContent}`);
        if (!b.matches('.card') && !b.querySelector('.card') && r.height < 44) out.push(`button only ${r.height}px high: ${b.textContent}`);
      }
      return out.join('; ');
    });
    if (bad && !seen.has(step)) {
      seen.set(step, bad);
      await page.screenshot({ path: `${SHOTS}/tall-${name}-${step}.png`, fullPage: true });
    }
  };
  return { seen, check };
}

const shooter = (page: Page, name: string) => {
  const taken = new Set<string>();
  return async (what: string) => {
    if (taken.has(what)) return;
    taken.add(what);
    // Let anything still moving come to rest.
    await page.clock.runFor(500);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/${name}-${what}.png` });
  };
};

async function begin(page: Page, game: RegExp, computers: number) {
  await page.goto('/#/solo');
  await page.getByRole('radio', { name: game }).check({ force: true });
  await page.getByRole('button', { name: String(computers), exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
}

/** Puts a game laid out by hand on the table, as if it had been played that far. */
async function lay(page: Page, gameId: string, players: number, change: (state: any) => void) {
  const { state } = gameById(gameId).start({ players, options: {} }, seededRng(4));
  change(state);
  const saved = {
    setup: { gameId, computers: players - 1, level: 'gentle', tone: 'clean', options: {} }, state, seq: 5, minded: false,
    names: ['You', 'Biddy (computer)', 'Seamus (computer)', 'Nora (computer)', 'Tadhg (computer)', 'Peig (computer)'].slice(0, players),
  };
  await page.goto('/#/solo');
  await page.evaluate((s) => localStorage.setItem('snug-solo-game', s), JSON.stringify(saved));
  await page.reload();
  await page.getByRole('button', { name: 'Carry on' }).click();
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await skip.or(page.getByLabel('Your hand')).first().waitFor();
  if (await skip.isVisible()) await skip.click();
  await page.clock.runFor(2000);
}

for (const size of ['small', 'large'] as const) {
  test(`a whole game of Shithead fits on a ${size} iPhone`, async ({ browser }) => {
    const { page, errors } = await open(browser, size);
    const { seen, check } = checker(page, `shed-${size}`);
    const shot = shooter(page, `shed-${size}`);
    await begin(page, /^(Shithead|Palace)/, 4);
    const hand = page.locator('.shed-hand button');
    let swapped = false;
    for (let i = 0; i < 1500; i++) {
      if (await page.locator('.result').isVisible()) break;
      await page.clock.runFor(1900);
      await check('table');
      if (await page.getByRole('button', { name: 'I’m ready' }).isVisible()) {
        await check('swap');
        if (!swapped) {
          swapped = true;
          await page.locator('.shed-swap .hand').nth(0).locator('button').first().click();
          await check('swap-picked');
          for (let c = 0; c < 3; c++) {
            await page.locator('.shed-swap .hand').nth(1).locator('button').nth(c).click();
            if (await page.getByRole('button', { name: /^Swap the / }).isVisible()) break;
          }
          await shot('swap');
          await check('swap-two');
          const swap = page.getByRole('button', { name: /^Swap the / });
          if (await swap.isVisible()) await swap.click();
        } else await page.getByRole('button', { name: 'I’m ready' }).click();
      } else if (await page.getByText('Your turn. Pick a card.').isVisible()) {
        await shot('turn');
        for (let c = 0; c < await hand.count(); c++) {
          if ((await hand.nth(c).getAttribute('aria-label'))!.includes('can’t')) continue;
          await hand.nth(c).click();
          break;
        }
        await check('picked');
        if (await page.getByRole('button', { name: /^Play (both|all)/ }).isVisible()) await shot('several');
        await page.locator('.actions button.primary').click();
      } else if (await page.getByText('Pick a card to turn over.').isVisible()) {
        await shot('blind');
        await check('blind');
        await hand.first().click();
        await page.getByRole('button', { name: 'Turn it over and play it' }).click();
      } else if (await page.getByText(/Pick one to take up/).isVisible()) {
        await shot('table-pick-up');
        await check('table-pick-up');
        await hand.first().click();
        await page.getByRole('button', { name: /^Take the / }).click();
      } else if (await page.getByRole('button', { name: /^Nothing fits/ }).isVisible()) {
        await check('nothing-fits');
        await page.getByRole('button', { name: /^Nothing fits/ }).click();
      }
    }
    await expect(page.locator('.result')).toBeVisible();
    await expect(page.locator('.result h2')).toContainText(/last one holding cards/);
    await check('over');
    await shot('over');
    expect(Object.fromEntries(seen)).toEqual({});
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`a big hand of Shithead, and blind cards, fit on a ${size} iPhone`, async ({ browser }) => {
    const { page, errors } = await open(browser, size);
    const { seen, check } = checker(page, `shed-big-${size}`);
    // Every rank there is, some of them twice or more.
    await lay(page, 'shithead', 5, (s: shithead.State) => {
      s.phase = 'play';
      s.turn = 0;
      s.hands[0]!.push(...s.stock.splice(0));
      s.pile = s.up[2]!.splice(0);
      for (const seat of [1, 3]) s.hands[0]!.push(...s.hands[seat]!.splice(1));
      s.hands[0]!.sort();
    });
    await check('big');
    await axe(page, 'Shithead');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/shed-${size}-big.png` });
    await page.locator('.shed-hand .several button').last().click();
    await check('big-picked');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/shed-${size}-big-picked.png` });
    // The biggest hand of all, with the bubble talking as the others play.
    await page.locator('.shed-hand .several button').last().click();
    await page.getByRole('button', { name: 'Pick up pile' }).click();
    for (let i = 0; i < 12; i++) {
      await page.clock.runFor(1900);
      await check('big-waiting');
      if (i === 1) await page.screenshot({ path: `${SHOTS}/shed-${size}-big-waiting.png` });
    }
    await page.evaluate(() => localStorage.clear());
    await page.goto('/#/solo');
    await lay(page, 'shithead', 3, (s: shithead.State) => {
      s.phase = 'play';
      s.turn = 0;
      s.burnt = [...s.hands[0]!.splice(0), ...s.up[0]!.splice(0), ...s.stock.splice(0)];
      s.pile = s.hands[1]!.splice(0);
      s.hands[1] = [s.burnt.pop()!];
    });
    await check('blind');
    await page.locator('.shed-hand button').nth(1).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/shed-${size}-blind-picked.png` });
    await page.getByRole('button', { name: 'Turn it over and play it' }).click();
    await page.clock.runFor(100);
    await expect(page.locator('.bubble')).toContainText('You turned over');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/shed-${size}-turned.png` });
    expect(Object.fromEntries(seen)).toEqual({});
    expect(errors).toEqual([]);
    await page.context().close();
  });
}
