/** Changing and deleting messages, starting a group, handing it over, closing it, and the page where whoever runs The Snug can remove people. */
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { PHONES, SHOTS, axe } from './family.ts';

/** Pat runs The Snug; Mary is in the group. Each is on their own phone. */
async function twoPhones(browser: Browser, request: APIRequestContext, name: string): Promise<{ pat: Page; mary: Page; groupId: string }> {
  const origin = new URL((await request.get('/test')).url()).origin;
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data, headers: { origin } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const [p, m] = [await post('/test/api/people', { name: 'Pat', organiser: true, timeZone: 'Europe/London' }), await post('/test/api/people', { name: 'Mary', timeZone: 'Europe/London' })];
  await post('/test/api/groups', { personId: p.personId, name });
  const state = await (await request.get('/test/api/state')).json();
  const groupId = state.people.find((x: any) => x.personId === p.personId).groups.find((g: any) => g.name === name).id;
  await post('/test/api/join', { personId: m.personId, groupId });
  const open = async (personId: string) => {
    const page = await (await browser.newContext({ viewport: PHONES.small })).newPage();
    await page.goto((await post('/test/api/tab', { personId })).url);
    await page.waitForURL(/#\/(g\/|groups|$)/);
    await page.goto(`/#/g/${groupId}`);
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();
    return page;
  };
  return { pat: await open(p.personId), mary: await open(m.personId), groupId };
}

const say = async (page: Page, text: string) => {
  await page.getByLabel('Your message').fill(text);
  await page.getByRole('button', { name: /^Send/ }).click();
};
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test('you can change and delete your own messages, and the organiser anyone’s, on both phones at once', async ({ browser, request }) => {
  const { pat, mary } = await twoPhones(browser, request, 'Parlour');
  await say(mary, 'Teh kettle is on');
  await say(mary, 'Second thoughts');
  await say(pat, 'Lovely');
  const seen = (page: Page, text: string) => page.locator('.msg').filter({ hasText: text });
  await expect(seen(pat, 'Second thoughts')).toBeVisible();
  await expect(seen(mary, 'Lovely')).toBeVisible();

  // Nobody can change someone else's words, and only the organiser can delete them.
  await expect(seen(mary, 'Lovely').getByRole('button')).toHaveCount(1);
  await expect(seen(pat, 'Second thoughts').getByRole('button', { name: /^Change/ })).toHaveCount(0);

  await seen(mary, 'Teh kettle').getByRole('button', { name: /^Change/ }).click();
  await axe(mary, 'changing a message');
  await fits(mary);
  await mary.screenshot({ path: `${SHOTS}/chat-change.png` });
  await mary.getByLabel('Change your message').fill('The kettle is on');
  await mary.getByRole('button', { name: 'Save' }).click();
  for (const page of [mary, pat]) {
    await expect(seen(page, 'The kettle is on')).toContainText('changed');
    await expect(seen(page, 'Teh kettle')).toHaveCount(0);
  }

  // Thinking better of it leaves the message there.
  await seen(mary, 'Second thoughts').getByRole('button', { name: /^Delete/ }).click();
  await mary.getByRole('button', { name: 'Keep it' }).click();
  await expect(seen(mary, 'Second thoughts')).toBeVisible();
  await seen(mary, 'Second thoughts').getByRole('button', { name: /^Delete/ }).click();
  await axe(mary, 'deleting a message');
  await mary.screenshot({ path: `${SHOTS}/chat-delete.png` });
  await mary.getByRole('button', { name: 'Yes, delete it' }).click();
  for (const page of [mary, pat]) await expect(seen(page, 'Second thoughts')).toHaveCount(0);

  await seen(pat, 'The kettle is on').getByRole('button', { name: /^Delete/ }).click();
  await pat.getByRole('button', { name: 'Yes, delete it' }).click();
  for (const page of [mary, pat]) await expect(seen(page, 'The kettle is on')).toHaveCount(0);
  await expect(seen(mary, 'Lovely')).toBeVisible();
});

test('someone who has been let in starts their own group, and whoever runs The Snug can put them out of it', async ({ browser, request }) => {
  const { pat, mary } = await twoPhones(browser, request, 'Front room');
  await mary.goto('/#/groups');
  await expect(mary.getByRole('link', { name: 'Everyone’s groups' })).toHaveCount(0);
  await mary.getByRole('button', { name: '+ New group' }).click();
  await mary.getByLabel('What shall we call the group?').fill('Mary’s table');
  await axe(mary, 'a new group');
  await mary.getByRole('button', { name: 'Make the group' }).click();
  await expect(mary).toHaveURL(/#\/g\//);
  await expect(mary.getByRole('link', { name: 'Group settings' })).toBeVisible();

  await pat.goto('/#/groups');
  await expect(pat.getByText('Mary’s table')).toHaveCount(0);
  await pat.getByRole('link', { name: 'Everyone’s groups' }).click();
  const table = pat.getByRole('region', { name: 'Mary’s table' });
  await expect(table).toContainText('Organiser');
  await axe(pat, 'everyone’s groups');
  await table.getByRole('button', { name: 'Remove Mary from Mary’s table' }).click();
  await expect(table).toContainText('the group will close');
  await fits(pat);
  await pat.screenshot({ path: `${SHOTS}/everyones-groups.png` });
  await table.getByRole('button', { name: 'Yes, remove Mary' }).click();
  await expect(table).toHaveCount(0);
  await mary.goto('/#/groups');
  await expect(mary.getByText('Front room').first()).toBeVisible();
  await expect(mary.getByText('Mary’s table')).toHaveCount(0);
});

test('an organiser hands the group over and leaves, and the new one closes it', async ({ browser, request }) => {
  const { pat, mary, groupId } = await twoPhones(browser, request, 'Back room');
  await mary.goto(`/#/g/${groupId}/people`);
  await expect(mary.getByText('Finished with this group?')).toHaveCount(0);
  await pat.goto(`/#/g/${groupId}/people`);
  await expect(pat.getByRole('button', { name: 'Leave this group' })).toHaveCount(0);
  await pat.getByText('Finished with this group?').click();
  await pat.getByRole('button', { name: 'Hand the group to Mary' }).click();
  await axe(pat, 'handing a group over');
  await fits(pat);
  await pat.screenshot({ path: `${SHOTS}/hand-over.png`, fullPage: true });
  await pat.getByRole('button', { name: 'Yes, hand it to Mary' }).click();
  await expect(pat.getByRole('button', { name: 'Leave this group' })).toBeVisible();

  // Mary's page changes by itself. Pat still has the group open when she closes it.
  await mary.getByText('Finished with this group?').click();
  await mary.getByRole('button', { name: 'Close Back room' }).click();
  await expect(mary.getByText('This closes Back room for everyone in it: Pat, Mary.')).toBeVisible();
  await axe(mary, 'closing a group');
  await fits(mary);
  await mary.screenshot({ path: `${SHOTS}/close-group.png`, fullPage: true });
  await mary.getByRole('button', { name: 'Yes, close Back room' }).click();
  await expect(mary).toHaveURL(/#\/groups/);
  await expect(mary.getByText('Back room')).toHaveCount(0);
  await expect(pat.getByText('This group has closed, or you’re no longer in it.')).toBeVisible();
});

test('whoever runs The Snug can close a group they are in themselves', async ({ browser, request }) => {
  const { pat } = await twoPhones(browser, request, 'Snuggery');
  await pat.goto('/#/everyone');
  const room = pat.getByRole('region', { name: 'Snuggery' });
  await room.getByRole('button', { name: 'Close Snuggery' }).click();
  await axe(pat, 'closing from everyone’s groups');
  await room.getByRole('button', { name: 'Keep it' }).click();
  await room.getByRole('button', { name: 'Close Snuggery' }).click();
  await room.getByRole('button', { name: 'Yes, close Snuggery' }).click();
  await expect(room).toHaveCount(0);
});

test('someone at a table is told when its group closes', async ({ browser, request }) => {
  const { pat, mary, groupId } = await twoPhones(browser, request, 'Card room');
  await pat.goto(`/#/g/${groupId}/new`);
  await pat.getByRole('radio', { name: /^Go Fish/ }).check({ force: true });
  await pat.getByRole('checkbox', { name: 'Mary' }).check();
  await pat.getByRole('button', { name: /^Start Go Fish/ }).click();
  await expect(pat).toHaveURL(/#\/game\//);
  await mary.goto(pat.url());
  await mary.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(mary.getByRole('button', { name: 'Menu' })).toBeVisible();
  await pat.goto(`/#/g/${groupId}/people`);
  await pat.getByText('Finished with this group?').click();
  await pat.getByRole('button', { name: 'Close Card room' }).click();
  await pat.getByRole('button', { name: 'Yes, close Card room' }).click();
  await expect(mary.getByText('This game isn’t here any more.')).toBeVisible();
  await axe(mary, 'a game that has gone');
  await mary.getByRole('link', { name: 'Go to your groups' }).click();
  await expect(mary.getByRole('button', { name: '+ New group' })).toBeVisible();
});

test('going straight from one table to another starts afresh there', async ({ browser, request }) => {
  const { pat, mary, groupId } = await twoPhones(browser, request, 'Two tables');
  const start = async (tile: RegExp) => {
    await pat.goto(`/#/g/${groupId}/new`);
    await pat.getByRole('radio', { name: tile }).check({ force: true });
    await pat.getByRole('checkbox', { name: 'Mary' }).check();
    await pat.getByRole('button', { name: /^Start / }).click();
    await expect(pat).toHaveURL(/#\/game\//);
    return pat.url();
  };
  const tables = [await start(/^Go Fish/), await start(/^Old Maid/)];
  // As "Go to the table" does, when it's her go at the other one. Each game new to her has its lesson.
  for (const table of tables) {
    await mary.goto(table);
    await mary.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(mary.getByRole('button', { name: 'Menu' })).toBeVisible();
  }
});
