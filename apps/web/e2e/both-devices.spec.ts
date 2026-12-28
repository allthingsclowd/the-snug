/** One person on a phone and an iPad: getting the second one in, and moving a game between them. */
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { axe } from './family.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
const SHOTS = 'test-results/screens';

const poster = (request: APIRequestContext, origin: string) => async (path: string, data: unknown, token?: string) => {
  const res = await request.post(path, { data, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
  return res.json();
};
async function open(browser: Browser, userAgent: string, viewport: { width: number; height: number }) {
  const page = await (await browser.newContext({ userAgent, viewport, screen: viewport, hasTouch: true })).newPage();
  // Chromium says one touch point; an iPad says five.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); (window as { snugNoWait?: boolean }).snugNoWait = true; });
  return page;
}
const phone = (browser: Browser) => open(browser, IPHONE, { width: 393, height: 740 });
const ipad = (browser: Browser) => open(browser, IPAD, { width: 820, height: 1073 });
const noScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** Mary organises a group. Pat has joined it, really signed in on a phone. */
async function family(browser: Browser, request: APIRequestContext, baseURL: string, name: string) {
  const post = poster(request, baseURL);
  const { personId } = await post('/test/api/people', { name: 'Mary', organiser: true, timeZone: 'Europe/London' });
  const { id } = await post('/test/api/groups', { personId, name });
  const { url } = await post('/test/api/tab', { personId });
  const token = url.split('/').at(-1);
  const { secret } = await post(`/api/groups/${id}/invites`, { name: 'Pat' }, token);
  const pat = await phone(browser);
  await pat.goto(`/#/join/${secret}`);
  await pat.getByRole('button', { name: 'Sit down' }).click();
  await expect(pat.getByText('Waiting for the organiser to let you in')).toBeVisible();
  const waiting = (await (await request.get(`/api/groups/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()).members.find((m: any) => m.name === 'Pat');
  await post(`/api/groups/${id}/members/${waiting.memberId}/approve`, {}, token);
  await expect(pat).toHaveURL(new RegExp(`#/g/${id}$`));
  return { pat, id, token, url, memberId: waiting.memberId as string, post };
}

test('Pat adds an iPad with a code, and a game of Solitaire goes with them', async ({ browser, request, baseURL }) => {
  const { pat, id } = await family(browser, request, baseURL!, 'Both');
  const tablet = await ipad(browser);
  await tablet.goto('/');
  await expect(tablet.getByRole('heading', { name: 'Already play on your phone?' })).toBeVisible();
  await expect(tablet.getByText('tap “Use my iPad too”')).toBeVisible();
  await axe(tablet, 'the welcome on an iPad');
  await tablet.screenshot({ path: `${SHOTS}/both-welcome.png`, fullPage: true });
  await tablet.getByRole('link', { name: 'Show me how' }).click();
  await expect(tablet.getByText('Back on your phone, tap Yes, that’s my iPad.')).toBeVisible();
  await axe(tablet, 'how to add an iPad, on the iPad');
  await tablet.screenshot({ path: `${SHOTS}/both-how-ipad.png`, fullPage: true });

  // A game on the phone first.
  await pat.goto('/#/solo');
  await pat.getByRole('radio', { name: /^Solitaire/ }).check({ force: true });
  await pat.getByRole('button', { name: 'Deal me in' }).click();
  await pat.getByRole('button', { name: 'Skip', exact: true }).click();
  await pat.getByRole('button', { name: /turn over|deck|pack/i }).first().click();
  await expect.poll(async () => pat.evaluate(() => JSON.parse(localStorage.getItem('snug-solo-game')!).seq)).toBeGreaterThan(1);

  await pat.goto(`/#/g/${id}`);
  const made = pat.waitForResponse((r) => r.url().endsWith('/api/me/devices'));
  await pat.getByRole('link', { name: 'Use my iPad too' }).click();
  const { secret } = await (await made).json();
  await expect(pat.getByRole('img', { name: 'QR code for the link' })).toBeVisible();
  await noScroll(pat);
  await axe(pat, 'adding an iPad');
  await pat.screenshot({ path: `${SHOTS}/both-code.png`, fullPage: true });

  await tablet.goto(`/#/link/${secret}`);
  await expect(tablet.getByRole('heading', { name: 'Pat, play on this iPad too' })).toBeVisible();
  await tablet.screenshot({ path: `${SHOTS}/both-sit.png` });
  await tablet.getByRole('button', { name: 'Sit down' }).click();
  await expect(tablet.getByText('or wherever you already play, and tap')).toBeVisible();
  await tablet.screenshot({ path: `${SHOTS}/both-waiting.png` });

  const yes = pat.getByRole('button', { name: 'Yes, that’s my iPad' });
  await expect(yes).toBeVisible();
  await axe(pat, 'being asked');
  await pat.screenshot({ path: `${SHOTS}/both-asked.png` });
  await yes.click();
  await expect(pat.getByRole('heading', { name: 'Your iPad is ready' })).toBeVisible();
  await pat.screenshot({ path: `${SHOTS}/both-ready.png` });
  await pat.getByRole('button', { name: 'Carry on here' }).click();
  // Both are in the group, and neither is offered another.
  for (const page of [pat, tablet]) {
    await expect(page).toHaveURL(new RegExp(`#/g/${id}$`));
    await expect(page.getByRole('link', { name: /^Use my/ })).toHaveCount(0);
  }

  // The same game is on the iPad, which hasn't to be told the rules again, and each shows what the other does.
  await tablet.goto('/#/solo');
  await tablet.getByRole('button', { name: 'Carry on' }).click();
  await pat.goto('/#/solo/play');
  const seq = (page: Page) => page.evaluate(() => { const g = JSON.parse(localStorage.getItem('snug-solo-game')!); return `${g.id} ${g.seq}`; });
  for (const [one, other] of [[tablet, pat], [pat, tablet]] as const) {
    const before = await seq(one);
    await one.getByRole('button', { name: /turn over|deck|pack/i }).first().click();
    await expect.poll(() => seq(one)).not.toBe(before);
    const now = await seq(one);
    await expect.poll(() => seq(other)).toBe(now);
  }
  // Another game dealt on the phone takes the place of the one on the iPad's table.
  await pat.goto('/#/solo');
  await pat.getByRole('radio', { name: /^Switch/ }).check({ force: true });
  await pat.getByRole('button', { name: 'Deal me in' }).click();
  await pat.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(tablet.locator('.switch-table')).toBeVisible();
  await expect(tablet.getByRole('heading', { level: 1 })).toHaveText('Switch');
  // Cut off, it is out at once.
  await pat.goto('/#/settings');
  await expect(pat.getByText('iPad', { exact: true })).toBeVisible();
  await pat.getByRole('button', { name: 'Cut it off' }).click();
  await expect(tablet.getByRole('heading', { name: 'Welcome to The Snug' }).or(tablet.locator('.play'))).toBeVisible();
  await tablet.goto('/#/groups');
  await expect(tablet.getByRole('heading', { name: 'Welcome to The Snug' })).toBeVisible();
});

test('the organiser adds a tablet for Pat, who says yes in the middle of a game', async ({ browser, request, baseURL }) => {
  const { pat, id, url, token, memberId, post } = await family(browser, request, baseURL!, 'From afar');
  const mary = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await mary.goto(url);
  await expect(mary).toHaveURL(/#\/g\//);
  await mary.goto(`/#/g/${id}/people`);
  const made = mary.waitForResponse((r) => r.url().endsWith('/device'));
  await mary.getByRole('button', { name: 'Add a tablet for Pat' }).click();
  const { secret } = await (await made).json();
  await expect(mary.getByRole('heading', { name: 'A tablet for Pat' })).toBeVisible();
  expect(decodeURIComponent((await mary.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'))!)).toContain(`not on your phone, and tap “Sit down”. Then open The Snug on your phone and tap “Yes”: ${baseURL}/#/join/${secret}`);
  await axe(mary, 'a tablet for Pat');
  await mary.screenshot({ path: `${SHOTS}/both-organiser.png`, fullPage: true });

  const me = (await (await request.get(`/api/groups/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()).you.memberId;
  const { id: game } = await post(`/api/groups/${id}/games`, { gameId: 'twenty-five', seats: [me, memberId], pace: 'live' }, token);
  await pat.goto(`/#/game/${game}`);
  await pat.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(pat.locator('.play .hand')).toBeVisible();

  // Opened on the phone by mistake, it says so, and still works on the iPad.
  const wrong = await pat.context().newPage();
  await wrong.goto(`/#/join/${secret}`);
  await expect(wrong.getByText('You already play on this phone. Open the link on the other device')).toBeVisible();
  await wrong.close();

  const tablet = await ipad(browser);
  await tablet.goto(`/#/join/${secret}`);
  await tablet.getByRole('button', { name: 'Sit down' }).click();
  await pat.getByRole('button', { name: 'Yes, that’s my iPad' }).click();
  await pat.getByRole('button', { name: 'Carry on here' }).click();
  await expect(pat.locator('.play .hand')).toBeVisible();
  // The same game, with the same hand, and no talk of the rules.
  await tablet.goto(`/#/game/${game}`);
  await expect(tablet.locator('.play .hand')).toBeVisible();
  const hand = (page: Page) => page.locator('.hand .card').evaluateAll((all) => all.map((c) => c.getAttribute('aria-label')));
  expect(await hand(tablet)).toEqual(await hand(pat));
});

test('a device that isn’t Pat’s is turned away', async ({ browser, request, baseURL }) => {
  const { pat, id, token, memberId, post } = await family(browser, request, baseURL!, 'No thanks');
  const { secret } = await post(`/api/groups/${id}/members/${memberId}/device`, {}, token);
  const tablet = await ipad(browser);
  await tablet.goto(`/#/join/${secret}`);
  await tablet.getByRole('button', { name: 'Sit down' }).click();
  await pat.getByRole('button', { name: 'No, it isn’t mine' }).click();
  await expect(pat).toHaveURL(new RegExp(`#/g/${id}$`));
  await expect(pat.getByRole('link', { name: 'Use my iPad too' })).toBeVisible();
  await expect(tablet.getByRole('heading', { name: 'Welcome to The Snug' })).toBeVisible();
});

test('the page reads itself aloud, and stops when another device is touched', async ({ browser, request, baseURL }) => {
  const { pat, post, id, token, memberId } = await family(browser, request, baseURL!, 'Quiet');
  const { secret } = await post(`/api/groups/${id}/members/${memberId}/device`, {}, token);
  const tablet = await ipad(browser);
  await tablet.goto(`/#/join/${secret}`);
  await tablet.getByRole('button', { name: 'Sit down' }).click();
  await pat.getByRole('button', { name: 'Yes, that’s my iPad' }).click();
  await pat.getByRole('button', { name: 'Carry on here' }).click();
  await expect(tablet).toHaveURL(new RegExp(`#/g/${id}$`));
  for (const page of [pat, tablet]) {
    // A voice that goes on until it is stopped.
    await page.addInitScript(() => { speechSynthesis.speak = () => {}; });
    await page.reload();
  }
  await pat.goto('/#/both');
  await pat.getByRole('button', { name: 'Read it to me' }).click();
  await expect(pat.getByRole('button', { name: 'Pause' })).toBeVisible();
  await tablet.getByRole('heading', { name: 'Games', exact: true }).click();
  await expect(pat.getByRole('button', { name: 'Read it to me' })).toBeVisible();
});
