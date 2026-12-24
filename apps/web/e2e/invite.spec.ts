/** Getting in for the first time, as it really happens: a link, one tap on "Sit down", and the organiser lets them in. */
import { expect, test } from '@playwright/test';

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

  const pat = await (await browser.newContext({ viewport: { width: 430, height: 932 } })).newPage();
  await pat.goto(`/#/join/${secret}`);
  await expect(pat.getByRole('heading', { name: 'Pat, you’re invited' })).toBeVisible();
  await pat.getByRole('button', { name: 'Sit down' }).click();

  // The page moves on by itself, and the used-up link is gone from the address bar.
  await expect(pat.getByRole('button', { name: 'Sit down' })).toBeHidden();
  await expect(pat.getByText('Waiting for the organiser to let you in')).toBeVisible();
  expect(pat.url()).not.toContain(secret);

  await mary.getByRole('button', { name: 'Let Pat in' }).click();
  await expect(pat).toHaveURL(new RegExp(`#/g/${group.id}$`));
  await expect(pat.getByRole('heading', { name: 'Invited' })).toBeVisible();
});
