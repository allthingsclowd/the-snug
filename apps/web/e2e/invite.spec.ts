/** Getting in for the first time, as it really happens: a link, one tap on "Sit down", and the organiser lets them in. */
import { expect, test } from '@playwright/test';
import { axe } from './family.ts';

test('an invited person sits down, waits, and is let in without touching the page again', async ({ browser, request, baseURL }) => {
  const panel = async (path: string, body: unknown) => {
    const res = await request.post(path, { data: body, headers: { origin: baseURL! } });
    expect(res.ok(), path).toBe(true);
    return res.json();
  };
  const { personId } = await panel('/test/api/people', { name: 'Mary', organiser: true, timeZone: 'Europe/London' });
  const group = await panel('/test/api/groups', { personId, name: 'Invited' });
  const { url } = await panel('/test/api/tab', { personId });

  const mary = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await mary.goto(url);
  await mary.getByRole('link', { name: 'People (1)' }).click();
  await mary.getByLabel('Invite someone by name').fill('Pat');
  const made = mary.waitForResponse((r) => r.url().endsWith('/invites') && r.request().method() === 'POST');
  await mary.getByRole('button', { name: 'Make an invite link' }).click();
  const { secret } = await (await made).json();
  // Ready to send from Mary's own WhatsApp or messages, and she can see who she's waiting for.
  const link = `${baseURL}/#/join/${secret}`;
  for (const [button, start] of [['WhatsApp', 'https://wa.me/?text='], ['Text message', 'sms:?&body=']] as const) {
    const href = (await mary.getByRole('link', { name: button }).getAttribute('href'))!;
    expect(href.startsWith(start)).toBe(true);
    expect(decodeURIComponent(href.slice(start.length))).toBe(`Pat, you’re invited to play cards in The Snug. Open this in the next 4 minutes and tap “Sit down”: ${link}`);
  }
  await expect(mary.getByText(/^Awaiting Pat: [34]:\d\d left\.$/)).toBeVisible();
  await axe(mary, 'an invite');
  expect(await mary.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await mary.screenshot({ path: 'test-results/screens/invite-link.png', fullPage: true });

  const pat = await (await browser.newContext({ viewport: { width: 430, height: 932 } })).newPage();
  // Pat's message opened somewhere else, so Pat pastes it in.
  await pat.goto('/');
  const box = pat.getByLabel('Your invite link');
  await box.fill('Hello there');
  await pat.getByRole('button', { name: 'Open my invite' }).click();
  await expect(pat.getByRole('alert')).toContainText('There’s no invite link in that');
  await axe(pat, 'pasting something else');
  await box.fill(`Pat, you’re invited to play cards in The Snug. Open this and tap “Sit down”: ${link}`);
  await expect(pat.getByRole('alert')).toBeHidden();
  await pat.screenshot({ path: 'test-results/screens/invite-paste.png', fullPage: true });
  await pat.getByRole('button', { name: 'Open my invite' }).click();
  await expect(pat.getByRole('heading', { name: 'Pat, you’re invited' })).toBeVisible();
  await expect(pat.getByRole('timer')).toHaveText(/^[34]:\d\d$/);
  await axe(pat, 'being invited');
  await pat.screenshot({ path: 'test-results/screens/invite-join.png' });
  await pat.getByRole('button', { name: 'Sit down' }).click();

  // The page moves on by itself, and the used-up link is gone from the address bar.
  await expect(pat.getByRole('button', { name: 'Sit down' })).toBeHidden();
  await expect(pat.getByText('Waiting for the organiser to let you in')).toBeVisible();
  expect(pat.url()).not.toContain(secret);

  // The link's card goes once it's used, and the record says so.
  await expect(mary.getByRole('heading', { name: 'An invite for Pat' })).toBeHidden();
  await expect(mary.getByRole('listitem').filter({ hasText: 'Pat · Used' })).toBeVisible();
  await mary.getByRole('button', { name: 'Let Pat in' }).click();
  await expect(pat).toHaveURL(new RegExp(`#/g/${group.id}$`));
  await expect(pat.getByRole('heading', { name: 'Invited' })).toBeVisible();
});

test('someone let in before their phone was listening doesn’t wait for ever', async ({ browser, request, baseURL }) => {
  const post = async (path: string, body: unknown, token?: string) => {
    const res = await request.post(path, { data: body, headers: { origin: baseURL!, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    expect(res.ok(), path).toBe(true);
    return res.json();
  };
  const { personId } = await post('/test/api/people', { name: 'Mary', organiser: true, timeZone: 'Europe/London' });
  const { id } = await post('/test/api/groups', { personId, name: 'Quick off the mark' });
  const token = (await post('/test/api/tab', { personId })).url.split('/').at(-1);
  const { secret } = await post(`/api/groups/${id}/invites`, { name: 'Pat' }, token);

  const pat = await (await browser.newContext()).newPage();
  // On a slow connection the live channel takes a moment to open.
  await pat.addInitScript(() => {
    const { send } = WebSocket.prototype;
    const opened = new Promise<void>((done) => { (window as any).openAtLast = done; });
    WebSocket.prototype.send = function (data) { void opened.then(() => send.call(this, data)); };
  });
  await pat.goto(`/#/join/${secret}`);
  await pat.getByRole('button', { name: 'Sit down' }).click();
  await expect(pat.getByText('Waiting for the organiser to let you in')).toBeVisible();
  const { members } = await (await request.get(`/api/groups/${id}`, { headers: { authorization: `Bearer ${token}` } })).json();
  await post(`/api/groups/${id}/members/${members.find((m: any) => m.name === 'Pat').memberId}/approve`, {}, token);
  await pat.evaluate(() => (window as any).openAtLast());
  await expect(pat).toHaveURL(new RegExp(`#/g/${id}$`));
});

test('the table shows who is awaited; a link opened on the wrong phone is not used up, and runs out after four minutes', async ({ browser, request, baseURL }) => {
  const panel = async (path: string, body: unknown) => (await request.post(path, { data: body, headers: { origin: baseURL! } })).json();
  const { personId } = await panel('/test/api/people', { name: 'Mary', organiser: true, timeZone: 'Europe/London' });
  await panel('/test/api/groups', { personId, name: 'Awaited' });
  const { url } = await panel('/test/api/tab', { personId });
  const mary = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await mary.goto(url);
  await mary.getByRole('link', { name: 'People (1)' }).click();
  await mary.getByLabel('Invite someone by name').fill('Dave');
  const made = mary.waitForResponse((r) => r.url().endsWith('/invites') && r.request().method() === 'POST');
  await mary.getByRole('button', { name: 'Make an invite link' }).click();
  const { secret } = await (await made).json();

  await mary.getByRole('link', { name: 'Back' }).click();
  await expect(mary.getByText(/Awaiting Dave · [34]:\d\d left/)).toBeVisible();
  await mary.getByRole('link', { name: 'Start a game' }).click();
  await expect(mary.getByText(/Awaiting Dave · [34]:\d\d left/)).toBeVisible();
  await axe(mary, 'starting a game while someone is awaited');
  await mary.screenshot({ path: 'test-results/screens/invite-awaiting.png', fullPage: true });

  // Mary taps the link meant for Dave.
  await mary.evaluate((s) => { location.hash = `#/join/${s}`; }, secret);
  await expect(mary.getByRole('heading', { name: 'This link is for Dave' })).toBeVisible();
  await expect(mary.getByRole('button', { name: 'Sit down' })).toHaveCount(0);

  // Dave opens it, and is too slow.
  const dave = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await dave.clock.install();
  await dave.goto(`/#/join/${secret}`);
  await expect(dave.getByRole('button', { name: 'Sit down' })).toBeVisible();
  await dave.clock.runFor(241_000);
  await expect(dave.getByRole('heading', { name: 'That link has run out' })).toBeVisible();
  await axe(dave, 'a link that has run out');
  await dave.getByRole('link', { name: 'Back to the front door' }).click();

  // Pasting one that was never any good leads back to the box too.
  await dave.getByLabel('Your invite link').fill(`${baseURL}/#/join/${'x'.repeat(43)}`);
  await dave.getByRole('button', { name: 'Open my invite' }).click();
  await expect(dave.getByRole('heading', { name: 'That link doesn’t work' })).toBeVisible();
  await dave.getByRole('link', { name: 'Back to the front door' }).click();
  await expect(dave.getByLabel('Your invite link')).toBeVisible();
});
