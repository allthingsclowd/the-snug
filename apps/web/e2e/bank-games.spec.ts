/** Pontoon and Texas Hold'em: whole games against computers at both phone sizes, full tables, and people playing people. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { gameById, seededRng } from '../../../packages/engine/src/index.ts';
import { carryOn, looks } from './family.ts';
import { House, someone } from './house.ts';

const SHOTS = 'test-results/screens';
test.use({ actionTimeout: 15_000 });
const SIZES = { small: { width: 375, height: 635 }, large: { width: 440, height: 760 } };

async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}: ${v.nodes[0]?.html.slice(0, 120)}`), `axe on ${label}`).toEqual([]);
}

/** Watches one game: that nothing outgrows the screen, or is cut off, after every step. */
function watcher(page: Page, slug: string) {
  const wrong = new Map<string, string>();
  const shots = new Set<string>();
  return {
    wrong,
    async shot(name: string) {
      if (shots.has(name)) return;
      shots.add(name);
      await page.screenshot({ path: `${SHOTS}/${slug}-${name}.png` });
    },
    async check(step: string) {
      const problem = await page.evaluate(() => {
        const d = document.documentElement;
        if (d.scrollHeight > innerHeight + 1) return `${d.scrollHeight - innerHeight}px too tall`;
        if (d.scrollWidth > innerWidth + 1) return `${d.scrollWidth - innerWidth}px too wide`;
        // The middle holds its own contents, and buttons are big enough with their words inside.
        const mid = document.querySelector('.middle');
        const box = mid?.getBoundingClientRect();
        for (const e of mid?.querySelectorAll('figure, p, .shared') ?? []) {
          const r = e.getBoundingClientRect();
          if (r.top < box!.top - 9 || r.bottom > box!.bottom + 9) return `${e.className || e.tagName} sticks out of the middle by ${Math.round(Math.max(box!.top - r.top, r.bottom - box!.bottom))}px`;
        }
        for (const b of document.querySelectorAll<HTMLElement>('.your-hand button')) {
          if (b.offsetHeight < 44 || b.offsetWidth < 44) return `button ${b.textContent} is ${b.offsetWidth}x${b.offsetHeight}`;
          if (b.scrollWidth > b.clientWidth + 1) return `button ${b.textContent} is cut off`;
        }
        for (const e of document.querySelectorAll<HTMLElement>('.middle figcaption, .your-hand p, .your-hand button')) {
          if (parseFloat(getComputedStyle(e).fontSize) < 14) return `${e.textContent} is only ${getComputedStyle(e).fontSize}`;
        }
        return '';
      });
      if (problem && !wrong.has(step)) {
        wrong.set(step, problem);
        await page.screenshot({ path: `${SHOTS}/wrong-${slug}-${step}.png` });
      }
    },
  };
}
type Watch = ReturnType<typeof watcher>;

const button = (page: Page, name: string | RegExp) => page.locator('.your-hand').getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });

/** One go at Pontoon, if it's yours. `n` varies the choices. */
async function pontoonGo(page: Page, w: Watch, n: number): Promise<void> {
  const stake = button(page, /^Stake /);
  if (await stake.isVisible()) {
    const change = button(page, n % 2 ? '1 chip more' : '1 chip less');
    if (await change.isEnabled()) await change.click();
    await w.check('stake');
    await w.shot('stake');
    await stake.click();
  } else if (await button(page, 'Split them').isVisible()) {
    await w.check('split');
    await w.shot('split');
    await button(page, 'Split them').click();
  } else if (await button(page, /^Stick on (1[7-9]|2)/).isVisible()) {
    await w.check('stick');
    await w.shot('stick');
    await button(page, /^Stick on/).click();
  } else if (await button(page, /^Buy a card/).isVisible() && n % 3 === 0) {
    if (await button(page, '1 chip more').isEnabled()) await button(page, '1 chip more').click();
    await w.check('buy');
    await w.shot('buy');
    await button(page, /^Buy a card/).click();
  } else if (await button(page, 'Twist').isVisible()) {
    await w.check('twist');
    await button(page, 'Twist').click();
  }
}

/** One go at Texas Hold'em, if it's yours. Bold after a while, so the game ends. */
async function holdemGo(page: Page, w: Watch, n: number): Promise<void> {
  const raise = button(page, /^(Raise|Bet)…$/);
  if (await raise.isVisible() && (n % 7 === 3 || n > 40)) {
    await raise.click();
    await w.check('raise');
    await button(page, 'Half pot').click();
    await w.check('raise-half');
    await w.shot('raise');
    if (n > 40) await button(page, 'All in').click();
    await button(page, /^(Raise to|Bet|All in:) ?\d/).click();
  } else if (await button(page, 'Check').isVisible()) {
    await w.check('check');
    await w.shot('check');
    await button(page, 'Check').click();
  } else if (await button(page, /^Call /).isVisible()) {
    await w.check('call');
    await w.shot('call');
    await button(page, /^Call /).click();
  }
}

async function playOut(page: Page, w: Watch, go: typeof pontoonGo, steps = 1500, axeName = ''): Promise<void> {
  let goes = 0;
  let checked = !axeName;
  for (let i = 0; i < steps; i++) {
    if (await page.locator('.result').isVisible()) return;
    await page.clock.runFor(1900);
    await w.check('table');
    if (await button(page, 'Skip').isVisible().catch(() => false)) { await button(page, 'Skip').click(); continue; }
    if (await page.locator('.holdem-mid.showing .winner, .holdem-you .used').first().isVisible()) { await w.check('showdown'); await w.shot('showdown'); }
    else if (await page.locator('.holdem-mid .shared .card').count() >= 4) await w.shot('board');
    if (await page.locator('.bubble.won').isVisible()) await w.shot('won');
    if (await page.locator('.own.several').isVisible()) { await w.check('several'); await w.shot('several'); }
    if (await carryOn(page)) continue;
    if (!(await page.locator('.actions button').first().isVisible())) continue;
    if (!checked && goes >= 3) { checked = true; await axe(page, axeName); }
    await go(page, w, goes++);
  }
}

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const [game, go] of [[/^Pontoon/, pontoonGo], [/^Texas Hold/, holdemGo]] as const) {
    const id = game === undefined ? '' : String(game).includes('Pontoon') ? 'pontoon' : 'holdem';
    test(`a whole game of ${id} fits on a ${size} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      page.on('pageerror', (e) => { throw e; });
      await page.clock.install();
      const w = watcher(page, `${id}-${size}`);
      await page.goto('/#/solo');
      await page.getByRole('radio', { name: game }).check({ force: true });
      await page.getByRole('button', { name: '4', exact: true }).click();
      await page.getByRole('button', { name: 'Deal me in' }).click();
      await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
      await w.check('coach');
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await playOut(page, w, go, 1500, `${id} mid-game`);
      await expect(page.locator('.result')).toBeVisible();
      await w.check('over');
      await w.shot('over');
      expect(Object.fromEntries(w.wrong)).toEqual({});
      await context.close();
    });
  }

  for (const [gameId, players, go] of [['pontoon', 7, pontoonGo], ['texas-holdem', 8, holdemGo], ['pontoon', 2, pontoonGo], ['texas-holdem', 2, holdemGo]] as const) {
    test(`${gameId} with ${players} at the table fits on a ${size} iPhone`, async ({ browser }) => {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.clock.install();
      const { state } = gameById(gameId).start({ players, options: {} }, seededRng(11));
      const names = ['You', 'Biddy', 'Seamus', 'Bernadette', 'Tadhg', 'Christopher', 'Fionn', 'Maeve'].slice(0, players).map((n, i) => (i ? `${n} (computer)` : n));
      const saved = { setup: { gameId, computers: players - 1, level: 'gentle', tone: 'clean', options: {} }, state, seq: 1, names, minded: false };
      await page.goto('/#/solo');
      await page.evaluate((s) => localStorage.setItem('snug-solo-game', s), JSON.stringify(saved));
      await page.reload();
      await page.getByRole('button', { name: 'Carry on' }).click();
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      const w = watcher(page, `${gameId}-${players}-${size}`);
      await playOut(page, w, go, 170);
      expect(Object.fromEntries(w.wrong)).toEqual({});
      await context.close();
    });
  }
}

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`splitting into four hands at a full Pontoon table fits on a ${size} iPhone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.clock.install();
    const { state } = gameById('pontoon').start({ players: 7, options: {} }, seededRng(11));
    // You sit on the banker's left with a pair of eights; the other two are next off the pack, then small cards to draw.
    const mine = ['8H', '8C'];
    const next = ['8S', '2C', '8D', '3C', '2D', '2H', '2S', '3D', '3H', '3S', '4C', '4D', '4H', '4S'];
    const rest = ['5C', '6D', '7H', '9S', '10C', 'JD', '6H', '5S', '9D', '7C', '10S', 'QH'];
    const hands = state.hands.map((hs: any[], i: number) => [{ ...hs[0], cards: i ? [rest[i - 1], rest[i + 5]] : mine, up: [false, false], stake: 5, first: 5 }]);
    const rigged = { ...state, bank: 6, nextBank: 6, phase: 'play', due: null, turn: 0, at: 0, hands, stock: next };
    const names = ['You', 'Biddy', 'Seamus', 'Bernadette', 'Tadhg', 'Christopher', 'Fionn'].map((n, i) => (i ? `${n} (computer)` : n));
    await page.goto('/#/solo');
    await page.evaluate((v) => localStorage.setItem('snug-solo-game', v), JSON.stringify({ setup: { gameId: 'pontoon', computers: 6, level: 'gentle', tone: 'clean', options: {} }, state: rigged, seq: 1, names, minded: false }));
    await page.reload();
    await page.getByRole('button', { name: 'Carry on' }).click();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    const w = watcher(page, `split-${size}`);
    for (let i = 0; i < 3; i++) {
      await page.clock.runFor(1900);
      await button(page, 'Split them').click();
      await page.clock.runFor(1900);
      await w.check(`split-${i}`);
    }
    await expect(page.locator('.own.several figure')).toHaveCount(4);
    for (let i = 0; i < 3; i++) {
      await button(page, 'Twist').click();
      await page.clock.runFor(1900);
      await w.check(`twist-${i}`);
    }
    await page.clock.runFor(1000);
    await w.shot('four-hands');
    expect(Object.fromEntries(w.wrong)).toEqual({});
    await context.close();
  });
}

// ---------- People ----------

async function panel(request: APIRequestContext, path: string, body: unknown, origin: string) {
  const res = body === undefined ? await request.get(path) : await request.post(path, { data: body, headers: { origin } });
  expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
  return res.json();
}

async function openAs(browser: Browser, request: APIRequestContext, personId: string, origin: string): Promise<Page> {
  const { url } = await panel(request, '/test/api/tab', { personId }, origin);
  const page = await (await browser.newContext({ viewport: SIZES.large })).newPage();
  await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = true; });
  await page.goto(url);
  await page.waitForURL(/#\/(g\/|groups|$)/);
  return page;
}

test('two people play each game over the network', async ({ browser, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const ids: string[] = [];
  for (const [i, name] of ['Mary', 'Pat'].entries()) {
    ids.push((await panel(request, '/test/api/people', { name, organiser: i === 0, timeZone: 'Europe/London' }, origin)).personId);
  }
  await panel(request, '/test/api/groups', { personId: ids[0], name: 'Card night' }, origin);
  const { people } = await panel(request, '/test/api/state', undefined, origin);
  const groupId = people.find((p: any) => p.personId === ids[0]).groups.find((g: any) => g.name === 'Card night').id;
  await panel(request, '/test/api/join', { personId: ids[1], groupId }, origin);
  const pages = [await openAs(browser, request, ids[0]!, origin), await openAs(browser, request, ids[1]!, origin)];

  for (const [name, go] of [['Pontoon', pontoonGo], ['Texas Hold’em', holdemGo]] as const) {
    await pages[0]!.goto(`/#/g/${groupId}/new`);
    await pages[0]!.getByRole('radio', { name: new RegExp(`^${name}`) }).check({ force: true });
    await pages[0]!.getByRole('checkbox', { name: 'Pat' }).check();
    await pages[0]!.getByRole('button', { name: new RegExp(`^Start ${name}`) }).click();
    await expect(pages[0]!).toHaveURL(/#\/game\//);
    await pages[1]!.goto(pages[0]!.url());
    const goes = [0, 0];
    const watches = pages.map((p, i) => watcher(p, `people-${name.slice(0, 5)}-${i}`));
    const until = Date.now() + 90_000;
    while (Date.now() < until && Math.min(...goes) < 5) {
      for (const [i, page] of pages.entries()) {
        const skip = page.getByRole('button', { name: 'Skip', exact: true });
        if (await skip.isVisible()) { await skip.click(); continue; }
        if (await carryOn(page)) continue;
        if (!(await page.locator('.actions button:enabled').first().isVisible())) continue;
        await go(page, watches[i]!, goes[i]!++);
        await watches[i]!.check('people');
      }
      await pages[0]!.waitForTimeout(300);
    }
    expect(Math.min(...goes), `${name}: both people took several goes`).toBeGreaterThanOrEqual(5);
    expect(watches.map((w) => Object.fromEntries(w.wrong))).toEqual([{}, {}]);
  }
});

test('the hands face up at Texas Hold’em can be read on a small phone, however much there is to say', async ({ browser, request }) => {
  const page = await someone(browser, request);
  const open = async (seed: number, chips: number[], put: number[]) => {
    const arrange = (s: any) => {
      const holes: string[][] = s.holes.map((h: string[]) => [...h]);
      const piles = [...holes, [...s.stock] as string[]];
      // Christopher and Seamus are as good as each other, so they share what they win.
      for (const [seat, cards] of [[1, ['AS', 'KD']], [6, ['AD', 'KS']]] as const) {
        cards.forEach((card, i) => {
          const from = piles.find((p) => p.includes(card))!;
          from[from.indexOf(card)] = holes[seat]![i]!;
          holes[seat]![i] = card;
        });
      }
      return { ...s, holes, stock: piles.at(-1), chips, bets: put, put, level: Math.max(...put), folded: put.map((_, i) => i > 0 && chips[i]! > 0) };
    };
    await new House({ gameId: 'texas-holdem', players: 8, options: {}, seed, arrange }).open(page);
    await looks(page);
  };
  const seen = async (others: number) => {
    await page.getByRole('button', { name: /^Call/ }).click();
    await expect.poll(async () => { all.push(...(await looks(page))); return all.map((l) => l.says).join(' '); }).toMatch(/share a side pot.*Why/);
    expect(all.some((l) => l.narrowest < 999), 'cards were shown').toBe(true);
    expect(Math.min(...all.map((l) => l.narrowest)), `the narrowest card, with ${others} others face up`).toBeGreaterThanOrEqual(24);
    expect(Math.max(...all.map((l) => l.tall)), 'too tall by').toBeLessThanOrEqual(1);
  };
  let all: Awaited<ReturnType<typeof looks>> = [];
  // Everyone has their last chips in already, so when you call, all eight hands are turned over.
  await open(7, [1000, 0, 0, 0, 0, 0, 0, 0], [0, 20, 10, 20, 20, 20, 20, 20]);
  await seen(7);
  all = [];
  // Only three are left in, and you with less than the others: the longest there is to say.
  await open(2, [250, 0, 1000, 1000, 1000, 1000, 0, 1000], [0, 500, 20, 20, 20, 20, 500, 20]);
  await seen(2);
  await page.context().close();
});
