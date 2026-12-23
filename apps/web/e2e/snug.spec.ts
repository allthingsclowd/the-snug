/**
 * Real use, in a browser: four people play a whole game of 25, one drops out and comes back; a slow game nudges whoever's
 * go it is; every main screen passes axe and holds together at phone and tablet sizes and at 200% text.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';

const SHOTS = 'test-results/screens';

async function panel(request: APIRequestContext, path: string, body?: unknown) {
  const res = body === undefined ? await request.get(path) : await request.post(path, { data: body, headers: { origin: 'http://localhost:8095' } });
  expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
  return res.json();
}

interface Person { personId: string; name: string }

async function setUp(request: APIRequestContext, names: string[], groupName: string) {
  const people: Person[] = [];
  for (const [i, name] of names.entries()) {
    const { personId } = await panel(request, '/test/api/people', { name, organiser: i === 0, timeZone: 'Europe/London' });
    people.push({ personId, name });
  }
  await panel(request, '/test/api/groups', { personId: people[0]!.personId, name: groupName });
  const state = await panel(request, '/test/api/state');
  const groupId = state.people.find((p: any) => p.personId === people[0]!.personId).groups.find((g: any) => g.name === groupName).id;
  for (const p of people.slice(1)) await panel(request, '/test/api/join', { personId: p.personId, groupId });
  return { people, groupId };
}

async function openAs(browser: Browser, request: APIRequestContext, person: Person, viewport = { width: 390, height: 844 }): Promise<Page> {
  const { url } = await panel(request, '/test/api/tab', { personId: person.personId });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${person.name}] page error: ${e.message}`));
  await page.goto(url);
  await page.waitForURL(/#\/(g\/|groups|$)/);
  return page;
}

async function axe(page: Page, label: string) {
  // Two copies of Playwright's types are installed; the page is the same object.
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const problems = results.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`);
  expect(problems, `axe on ${label}`).toEqual([]);
}

async function noSideways(page: Page, label: string) {
  const overflow = await page.evaluate(() => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    if (over <= 1) return '';
    // Name the innermost elements that stick out, so a failure says what to fix.
    const wide = [...document.querySelectorAll('main *, header *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && ![...e.children].some((c) => c.getBoundingClientRect().right > window.innerWidth + 1));
    return `${over}px: ` + wide.slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${e.className} "${(e.textContent ?? '').slice(0, 30)}"`).join('; ');
  });
  expect(overflow, `${label} scrolls sideways`).toBe('');
}

/** Takes one action for this person if it's their go. Returns true if they did something. */
async function act(page: Page): Promise<boolean> {
  if (await page.getByRole('button', { name: 'No', exact: true }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'No', exact: true }).click();
    return true;
  }
  if (!(await page.getByText('Your turn. Pick a card.').isVisible().catch(() => false))) return false;
  const cards = page.getByRole('region', { name: 'Your hand' }).locator('button.card');
  const n = await cards.count();
  for (let i = 0; i < n; i++) {
    await cards.nth(i).click();
    const play = page.getByRole('button', { name: /^Play the / });
    if (await play.isVisible().catch(() => false)) {
      await play.click();
      return true;
    }
  }
  return false;
}

test('four people play a whole game of 25, one drops out and comes back', async ({ browser, request }) => {
  const { people, groupId } = await setUp(request, ['Pat', 'Mary', 'Dave', 'Aoife'], 'Family');
  const pages = [];
  for (const p of people) pages.push(await openAs(browser, request, p));
  const [pat] = pages;

  // Pat has one group, so goes straight into it.
  await expect(pat!).toHaveURL(new RegExp(`#/g/${groupId}`));
  await pat!.getByRole('link', { name: 'Start a game' }).click();
  for (const name of ['Mary', 'Dave', 'Aoife']) await pat!.getByRole('checkbox', { name }).check();
  await pat!.getByRole('button', { name: /^Start Twenty-Five with 4 players$/ }).click();
  await expect(pat!).toHaveURL(/#\/game\//);
  const gameUrl = pat!.url();
  for (const page of pages.slice(1)) await page.goto(gameUrl);

  let dropped = false;
  let rounds = 0;
  for (; rounds < 600; rounds++) {
    if (await pat!.getByRole('heading', { name: /won/ }).isVisible().catch(() => false)) break;
    let acted = false;
    for (const page of pages) acted = (await act(page)) || acted;
    // Partway through, Mary's connection drops. She comes back by reloading, as a phone would after a tunnel.
    if (!dropped && rounds === 8) {
      await panel(request, '/test/api/drop', { personId: people[1]!.personId });
      await pages[1]!.reload();
      await expect(pages[1]!.getByRole('region', { name: /table/ })).toBeVisible();
      dropped = true;
    }
    if (!acted) await pat!.waitForTimeout(400);
  }
  expect(dropped).toBe(true);
  for (const page of pages) await expect(page.getByRole('heading', { name: /won/ })).toBeVisible({ timeout: 30_000 });

  // The dealer posts the result in the group chat, with its badge.
  await pages[2]!.goto(`/#/g/${groupId}`);
  await expect(pages[2]!.locator('.msg.dealer').last()).toContainText(/Twenty-Five: .+ won\./);
});

test('a slow game nudges whoever’s go it is, the next day', async ({ browser, request }) => {
  const { people, groupId } = await setUp(request, ['Pat', 'Mary'], 'Slow coaches');
  const pat = await openAs(browser, request, people[0]!);
  const mary = await openAs(browser, request, people[1]!);
  await pat.goto(`/#/g/${groupId}/new`);
  await pat.getByRole('checkbox', { name: 'Mary' }).check();
  await pat.getByRole('radio', { name: /Over a few days/ }).check();
  await pat.getByRole('button', { name: /^Start Twenty-Five/ }).click();
  await expect(pat).toHaveURL(/#\/game\//);
  await mary.goto(pat.url());
  await panel(request, '/test/api/skip', { ms: 86_400_000 });
  const nudge = /^Your go in Twenty-Five, in Slow coaches\.$/;
  await expect.poll(async () => (await pat.getByText(nudge).count()) + (await mary.getByText(nudge).count())).toBe(1);
});

test('every main screen passes axe and holds together on phones, tablets and at 200% text', async ({ browser, request }) => {
  const { people, groupId } = await setUp(request, ['Pat', 'Mary', 'Dave'], 'Cousins');
  // A second group, so the group list shows.
  await panel(request, '/test/api/groups', { personId: people[0]!.personId, name: 'The Lads' });
  const sizes = { iphone: { width: 390, height: 844 }, pixel: { width: 412, height: 915 }, ipad: { width: 820, height: 1180 } };
  const pat0 = await openAs(browser, request, people[0]!);
  await pat0.goto(`/#/g/${groupId}/new`);
  await pat0.getByRole('checkbox', { name: 'Mary' }).check();
  await pat0.getByRole('button', { name: /A gentle computer/ }).click();
  await pat0.getByRole('button', { name: /^Start Twenty-Five/ }).click();
  await expect(pat0).toHaveURL(/#\/game\//);
  const game = pat0.url().split('#')[1]!;
  await pat0.goto(`/#/g/${groupId}`);
  await pat0.getByLabel('Your message').fill('Kettle’s on at four. See example.com for the bus times.');
  await pat0.getByRole('button', { name: /^Send/ }).click();

  const screens: [string, string][] = [
    ['groups', '/#/groups'], ['group', `/#/g/${groupId}`], ['table', `/#${game}`], ['new-game', `/#/g/${groupId}/new`],
    ['people', `/#/g/${groupId}/people`], ['settings', '/#/settings'], ['rules', '/#/rules'], ['how', '/#/how/one-hundred-and-ten'], ['solo', '/#/solo'],
  ];
  for (const [device, viewport] of Object.entries(sizes)) {
    const page = await openAs(browser, request, people[0]!, viewport);
    for (const [name, path] of screens) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main')).not.toBeEmpty();
      await page.waitForTimeout(300);
      if (device === 'iphone') await axe(page, name);
      await noSideways(page, `${name} on ${device}`);
      await page.screenshot({ path: `${SHOTS}/${device}-${name}.png`, fullPage: true });
    }
    await page.context().close();
  }

  // 200% text on a phone.
  const big = await openAs(browser, request, people[0]!, sizes.iphone);
  for (const [name, path] of screens) {
    await big.goto(path);
    await big.waitForLoadState('networkidle');
    // Through the style object, which the content security policy allows; an injected <style> tag it would refuse.
    await big.evaluate(() => document.documentElement.style.setProperty('font-size', '40px', 'important'));
    await big.waitForTimeout(300);
    await noSideways(big, `${name} at 200% text`);
    await big.screenshot({ path: `${SHOTS}/iphone-200pc-${name}.png`, fullPage: true });
  }
});

test('outsiders get nothing, and the test panel is only for this Mac', async ({ request }) => {
  const res = await request.get('/api/groups/whatever');
  expect(res.status()).toBe(401);
  const post = await request.post('/api/groups', { data: { name: 'x' }, headers: { origin: 'https://evil.example' } });
  expect(post.status()).toBe(403);
  const fromWifi = await request.get('/test', { headers: { host: '192.168.1.20:8095' } });
  expect(fromWifi.status()).toBe(404);
});
