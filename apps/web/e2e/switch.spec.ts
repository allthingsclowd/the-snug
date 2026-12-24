/** Whole games of Switch against the computer, on both phone sizes, with nothing ever off the screen. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { gameById, seededRng } from '../../../packages/engine/src/index.ts';
import type { switchGame } from '../../../packages/engine/src/index.ts';
import { carryOn } from './family.ts';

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
  test(`a whole game of Switch fits on a ${size} iPhone`, async ({ browser }) => {
    const { page, errors } = await open(browser, size);
    const { seen, check } = checker(page, `switch-${size}`);
    const shot = shooter(page, `switch-${size}`);
    await begin(page, /^Switch/, 4);
    const hand = page.locator('.switch-hand button.card');
    for (let i = 0; i < 1500; i++) {
      if (await page.locator('.result').isVisible()) break;
      await page.clock.runFor(1900);
      await check('table');
      await carryOn(page);
      const prompt = page.getByText('Your turn. Pick a card.');
      if (await page.getByText('Which suit comes next?').isVisible()) {
        await shot('suit');
        await check('suit');
        await page.getByRole('button', { name: 'Hearts', exact: true }).click();
      } else if (await prompt.isVisible() || await page.getByText('It fits!').isVisible()) {
        await shot(await prompt.isVisible() ? 'turn' : 'drew');
        for (let c = 0; c < await hand.count(); c++) {
          if ((await hand.nth(c).getAttribute('aria-label'))!.includes('can’t')) continue;
          await hand.nth(c).click();
          break;
        }
        await check('picked');
        if (await page.getByRole('button', { name: /^Play (both|all)/ }).isVisible()) await shot('several');
        await page.locator('.actions button.primary').click();
      } else if (await page.locator('.actions button').first().isVisible()) {
        await check('pick-up');
        await shot((await page.locator('.actions button').first().textContent())!.replace(/\W+/g, '-').toLowerCase());
        await page.locator('.actions button').last().click();
      }
    }
    await expect(page.locator('.result h2')).toContainText(/won/);
    await check('over');
    await shot('over');
    expect(Object.fromEntries(seen)).toEqual({});
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`a hand of 20 or more in Switch fits on a ${size} iPhone`, async ({ browser }) => {
    const { page, errors } = await open(browser, size);
    const { seen, check } = checker(page, `switch-big-${size}`);
    for (const [n, players] of [[8, 6], [14, 2], [20, 5], [26, 4]] as const) {
      await page.goto('/#/solo');
      await page.evaluate(() => localStorage.clear());
      await lay(page, 'switch', players, (s: switchGame.State) => {
        s.turn = 0;
        const pool = [...s.stock, ...s.hands.slice(1).flatMap((h) => h.splice(1))];
        const suits = 'SHCD';
        s.hands[0] = [...s.hands[0]!, ...pool.splice(0, n - 7)].sort((a, b) => suits.indexOf(a.slice(-1)) - suits.indexOf(b.slice(-1)));
        s.stock = pool;
        if (n === 20) s.owed = { by: '2', count: 6 };
        // An ace has gone down and the suit was changed.
        if (n === 14) {
          s.stock = [...pool.filter((c) => !c.startsWith('A')), ...s.discard];
          const ace = [...pool, ...s.hands[0]].find((c) => c.startsWith('A'))!;
          s.hands[0] = s.hands[0].filter((c) => c !== ace);
          s.discard = [ace];
          s.suit = ace.endsWith('H') ? 'D' : 'H';
        }
      });
      await check(`${n}`);
      // How much of each card there is to tap, down its left side.
      const widths = await page.locator('.switch-hand .hand').first().locator('button.card').evaluateAll((all) => all.map((b, i) => {
        const left = b.getBoundingClientRect().left;
        return Math.round((all[i + 1]?.getBoundingClientRect().left ?? b.getBoundingClientRect().right) - left);
      }));
      console.log(`${size}, ${n} cards: at least ${Math.min(...widths)}px of each to tap`);
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(n <= 14 ? 40 : n <= 20 ? 33 : 24);
      if (n === 20) await axe(page, 'Switch');
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/switch-${size}-hand-${n}.png` });
    }
    expect(Object.fromEntries(seen)).toEqual({});
    expect(errors).toEqual([]);
    await page.context().close();
  });
}
