/** Gin Rummy and Rummy in a browser: whole games against the computer on two sizes of phone, never needing to scroll. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { rummy } from '@snug/engine';
import type { Card } from '@snug/engine';
import { carryOn, pointsAt } from './family.ts';

const SHOTS = 'test-results/screens';
const PHONES = [['large', { width: 440, height: 760 }], ['small', { width: 375, height: 635 }]] as const;

/** Anything that would make somebody scroll, or that has been squashed out of the space it was given. */
async function tooBig(page: Page): Promise<string> {
  let wrong = '';
  // A slow machine may take a few frames to refit the cards; what matters is that they do.
  for (let i = 0; i < 10; i++) if (!(wrong = await tooBigNow(page))) break;
  return wrong;
}
async function tooBigNow(page: Page): Promise<string> {
  // Sets and runs measure their space, then settle a frame later.
  await page.waitForTimeout(60);
  return page.evaluate(() => {
    // Cards still landing are drawn bigger for a moment.
    for (const a of document.getAnimations()) a.finish();
    const down = document.documentElement.scrollHeight - innerHeight;
    const across = document.documentElement.scrollWidth - innerWidth;
    if (down > 1 || across > 1) return `${down}px too tall, ${across}px too wide`;
    const spill = [...document.querySelectorAll<HTMLElement>('.middle, .rk-spread, .table')].find((e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2);
    if (spill) return `${spill.className} spills: ${spill.scrollWidth}x${spill.scrollHeight} in ${spill.clientWidth}x${spill.clientHeight}`;
    const thin = [...document.querySelectorAll('.actions button, .rk-sort, button.rk-pile')].find((b) => b.getBoundingClientRect().height < 44);
    return thin ? `a button is only ${thin.getBoundingClientRect().height}px high: ${thin.textContent}` : '';
  });
}

async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`), `axe on ${label}`).toEqual([]);
}

async function playThrough(page: Page, slug: string, name: 'Gin Rummy' | 'Rummy', computers: number) {
  await page.clock.install();
  await page.goto('/#/solo');
  await page.locator('.tile').filter({ has: page.getByText(name, { exact: true }) }).click();
  await page.getByRole('button', { name: String(computers), exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  const id = name.replace(' ', '');
  const wrong = new Map<string, string>();
  const shot = new Set<string>();
  const look = async (step: string, picture = false) => {
    const why = await tooBig(page);
    if (why && !wrong.has(step)) {
      wrong.set(step, why);
      await page.screenshot({ path: `${SHOTS}/tall-${slug}-${id}-${step}.png`, fullPage: true });
    }
    if (picture && !shot.has(step)) {
      shot.add(step);
      // Let the cards land first.
      await page.clock.runFor(500);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/${slug}-${id}-${step}.png` });
    }
  };
  const actions = page.locator('.actions button:enabled');
  let steps = 0;
  for (; steps < 1500; steps++) {
    if (await page.locator('.result').isVisible()) break;
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    if (await skip.isVisible()) { await look('coach'); await skip.click(); continue; }
    const words = await actions.allTextContents();
    const at = (re: RegExp) => words.findIndex((w) => re.test(w));
    if (at(/^(Knock|Gin)/) >= 0) { await look('knock', true); await actions.nth(at(/^(Knock|Gin)/)).click(); }
    else if (at(/^Lay down/) >= 0) { await look('lay-down', true); await actions.nth(at(/^Lay down/)).click(); }
    else if (at(/^Add/) >= 0) { await look('add', true); await actions.nth(at(/^Add/)).click(); }
    else if (at(/^Leave it/) >= 0) { await look('offer', true); await actions.nth(at(/^Leave it/)).click(); }
    else if (at(/^Take from the pack/) >= 0) {
      await look('draw', true);
      // Every other time, by tapping the pack itself.
      if (steps % 2) await page.locator('button.rk-pile').first().click();
      else await actions.nth(at(/^Take from the pack/)).click();
    } else if (await page.getByText('Pick a card to throw away.', { exact: true }).isVisible()) {
      await look('throw', true);
      if (!shot.has('axe')) { shot.add('axe'); await page.waitForTimeout(500); await axe(page, `${name} mid-game`); }
      // Throw the last loose card that may go.
      const loose = page.getByRole('group', { name: 'Your other cards' }).getByRole('button');
      const all = await loose.count() ? loose : page.locator('.rk-hand button.card');
      for (let i = await all.count() - 1; i >= 0; i--) {
        await all.nth(i).click();
        await look('picked', true);
        const go = page.getByRole('button', { name: /^Throw away/ });
        if (await go.isVisible()) { await go.click(); break; }
        await look('stays');
      }
    } else {
      await page.clock.runFor(1900);
      const shown = await page.locator('.rk-shown').count();
      if (shown) await look(await page.locator('.rk-sum').isVisible() ? 'sums' : shown > 1 ? 'laid' : 'knocked', true);
      else if (await page.locator('.rk-final').isVisible()) await look('bonus', true);
      else if (await page.locator('.rk-count').isVisible()) await look(await page.locator('.rk-count .won').count() ? 'counted' : 'count', true);
      else await look('watching');
      await carryOn(page);
    }
    await look('table');
  }
  await expect(page.locator('.result')).toBeVisible();
  await look('over', true);
  console.log(`${name} on the ${slug} phone: ${steps} steps`);
  expect(Object.fromEntries(wrong)).toEqual({});
}

for (const [slug, viewport] of PHONES) {
  test(`a whole game of Gin Rummy fits the ${slug} phone`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    await playThrough(page, slug, 'Gin Rummy', 1);
  });
  test(`a whole game of Rummy for four fits the ${slug} phone`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    await playThrough(page, slug, 'Rummy', 3);
  });

  test(`a crowded Rummy table fits the ${slug} phone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const runs = (text: string) => text.split(',').map((m) => m.trim().split(' ') as Card[]);
    const setUp = async (players: number, hand: string, melds: Card[][], shot: string, phase: rummy.Phase = 'play') => {
      const { state } = rummy.rummy.start({ players, options: {} }, { below: () => 0 });
      const mine = hand.split(' ') as Card[];
      const used = new Set([...mine, ...melds.flat()]);
      const rest = [...state.hands.flat(), ...state.stock, ...state.discards].filter((c) => !used.has(c));
      const hands = [mine, ...Array.from({ length: players - 1 }, () => rest.splice(0, phase === 'shown' ? 6 : 2))];
      const crowded: rummy.State = {
        ...state, phase, turn: 0, dealer: 1, hands, discards: rest.splice(0, 1), stock: rest,
        melds: melds.map((cards, id) => ({ id, kind: rummy.kindOf(cards), cards, by: id % players })), picked: hands.map(() => []), opened: hands.map(() => true),
        drawn: { card: mine[0]!, from: 'pack' }, last: { seat: 0, what: 'pack', cards: [] },
      };
      const names = ['You', 'Biddy (computer)', 'Seamus (computer)', 'Nora (computer)', 'Tadhg (computer)', 'Peig (computer)'].slice(0, players);
      const saved = { setup: { gameId: 'rummy', computers: players - 1, level: 'gentle', tone: 'clean', options: {} }, state: crowded, seq: 9, names, minded: false };
      await page.goto('/#/solo');
      await page.evaluate((s) => { localStorage.clear(); localStorage.setItem('snug-solo-game', s); }, JSON.stringify(saved));
      await page.reload();
      await page.getByRole('button', { name: 'Carry on' }).click();
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}/${slug}-Rummy-${shot}.png` });
      expect(await tooBig(page), shot).toBe('');
      // Every number on the table can be read: nothing is under 14px.
      expect(await page.evaluate(() => Math.min(14, ...[...document.querySelectorAll('.rk-spread .rank')].map((e) => parseFloat(getComputedStyle(e).fontSize)))), shot).toBeGreaterThanOrEqual(14);
    };
    await setUp(6, '7H KC 2S', runs('3C 4C 5C, 6C 7C 8C, 9C 10C JC, 3D 4D 5D, 6D 7D 8D, 9D 10D JD, 3H 4H 5H 6H, 9H 10H JH, 3S 4S 5S 6S, 7S 8S 9S'), 'crowded');
    await page.getByRole('button', { name: 'Add the seven of hearts to the run' }).click();
    await expect(page.getByText('You added the seven of hearts to the run of hearts.')).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/${slug}-Rummy-crowded-bubble.png` });
    expect(await tooBig(page), 'crowded, with something to say').toBe('');
    await pointsAt(page, /You added the seven of hearts/, page.locator('.rk-spread').getByRole('img', { name: '7 of hearts' }));
    await page.getByRole('button', { name: 'king of clubs' }).click();
    await page.getByRole('button', { name: 'Throw away the king of clubs' }).click();
    await pointsAt(page, /You threw away the king of clubs/, page.locator('.rk-piles').getByRole('img', { name: 'king of clubs' }));
    await setUp(6, '7H KC 2S', [], 'six-counted', 'shown');
    await setUp(2, 'KC KD QH QS 2S 2H 5S 8S 9S AC AD', runs('3C 4C 5C 6C 7C 8C 9C, 3D 4D 5D 6D, 7D 8D 9D 10D, 3H 4H 5H'), 'full-hand');
    await axe(page, 'a crowded table');
    // Picking three cards by hand, and being told what they make.
    await page.getByRole('button', { name: 'king of clubs', exact: true }).click();
    await page.getByRole('button', { name: 'king of diamonds', exact: true }).click();
    await expect(page.getByText('Pick three or more for a set or a run.')).toBeVisible();
    await page.getByRole('button', { name: 'Sort by number' }).click();
    await expect(page.getByRole('button', { name: 'Sort by suit' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${slug}-Rummy-by-number.png` });
    expect(await tooBig(page), 'sorted by number').toBe('');
    await context.close();
  });
}

test('two people on two phones take turns at Gin Rummy, and neither sees the other’s cards', async ({ browser, request, baseURL }) => {
  const panel = async (path: string, data?: unknown) => {
    const res = data === undefined ? await request.get(path) : await request.post(path, { data, headers: { origin: baseURL! } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const ids: string[] = [];
  for (const [i, name] of ['Pat', 'Mary'].entries()) ids.push((await panel('/test/api/people', { name, organiser: i === 0, timeZone: 'Europe/London' })).personId);
  await panel('/test/api/groups', { personId: ids[0], name: 'Rummy night' });
  const state = await panel('/test/api/state');
  const groupId = state.people.find((p: any) => p.personId === ids[0]).groups.find((g: any) => g.name === 'Rummy night').id;
  await panel('/test/api/join', { personId: ids[1], groupId });
  const pages: Page[] = [];
  for (const personId of ids) {
    const page = await (await browser.newContext({ viewport: { width: 375, height: 635 } })).newPage();
    await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = true; });
    await page.goto((await panel('/test/api/tab', { personId })).url);
    await page.waitForURL(/#\/(g\/|groups|$)/);
    pages.push(page);
  }
  const [pat, mary] = pages as [Page, Page];
  await pat.goto(`/#/g/${groupId}`);
  await pat.getByRole('link', { name: 'Start a game' }).click();
  await pat.getByRole('radio', { name: /^Gin Rummy/ }).check({ force: true });
  await pat.getByRole('checkbox', { name: 'Mary' }).check();
  await pat.getByRole('button', { name: /^Start Gin Rummy with 2 players$/ }).click();
  await expect(pat).toHaveURL(/#\/game\//);
  await mary.goto(pat.url());
  for (const page of pages) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  const held = (page: Page) => page.locator('.rk-hand button.card').evaluateAll((all) => all.map((c) => c.getAttribute('aria-label')!));
  const [a, b] = [await held(pat), await held(mary)];
  expect([a.length, b.length]).toEqual([10, 10]);
  expect(a.filter((c) => b.includes(c))).toEqual([]);

  // Take from the pack, throw the last card, knock when you can: sixty turns or a knock, whichever comes first.
  const finished = () => pat.locator('.rk-shown').first().isVisible();
  for (let i = 0; i < 60 && !(await finished()); i++) {
    for (const page of pages) {
      const button = (name: RegExp) => page.locator('.actions').getByRole('button', { name });
      if (await button(/^(Knock|Gin)/).isVisible()) await button(/^(Knock|Gin)/).click();
      else if (await button(/^Leave it/).isVisible()) await button(/^Leave it/).click();
      else if (await button(/^Take from the pack/).isVisible()) await button(/^Take from the pack/).click();
      else if (await page.getByText('Pick a card to throw away.', { exact: true }).isVisible()) {
        const loose = page.getByRole('group', { name: 'Your other cards' }).getByRole('button');
        await (await loose.count() ? loose : page.locator('.rk-hand button.card')).last().click();
        await button(/^Throw away/).click();
      } else await page.waitForTimeout(150);
      // The cards are sized again after each step, so give them a moment. A spill that stays is a fault.
      await expect.poll(() => tooBig(page), { timeout: 2000 }).toBe('');
      if (i === 6) await page.screenshot({ path: `${SHOTS}/two-phones-${page === pat ? 'pat' : 'mary'}.png` });
    }
  }
  for (const page of pages) await expect(page.getByRole('region', { name: /Gin Rummy table/ })).toBeVisible();
});
