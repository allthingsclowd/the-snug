/** Voice chat between real browsers, each with a made-up microphone that murmurs. What counts is the sound that arrives. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { GAMES } from '@snug/engine';
import { arrived, axe, PHONES, SHOTS } from './family.ts';

/** Two seconds of something like talking: four low hums a second with a breath between. The browser's own beep is too short. */
function murmur(): string {
  const rate = 48_000;
  const wav = Buffer.alloc(44 + 2 * rate * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < 2 * rate; i++) {
    const t = i / rate;
    const swell = Math.max(0, Math.sin(2 * Math.PI * 4 * t));
    const pitch = 130 + 25 * Math.sin(2 * Math.PI * t);
    const hum = [1, 2, 3, 5, 8].reduce((sum, n) => sum + Math.sin(2 * Math.PI * pitch * n * t) / n, 0);
    wav.writeInt16LE(Math.round(9000 * swell * hum / 2), 44 + i * 2);
  }
  const dir = path(import.meta.dirname, '../../../test-results/made-up');
  mkdirSync(dir, { recursive: true });
  const file = path(dir, `murmur-${process.pid}.wav`);
  writeFileSync(file, wav);
  return file;
}
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${murmur()}`] } });

// A browser has only sixteen microphones to give at a time, and the seventeenth is silent. So each test puts its phones away.
test.afterEach(async ({ browser }) => { for (const context of browser.contexts()) await context.close(); });

interface Member { name: string; token: string; memberId: string }
interface Phone extends Member { page: Page }

/** Keeps hold of the page's connections, microphones and meters, so a test can look at them. */
function watch() {
  const w = window as any;
  w.pcs = [];
  w.mics = [];
  w.meters = [];
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real {
    constructor(config?: RTCConfiguration) { super(config); w.pcs.push(this); }
  } as typeof RTCPeerConnection;
  const RealContext = window.AudioContext;
  window.AudioContext = class extends RealContext {
    constructor(options?: AudioContextOptions) { super(options); w.meters.push(this); }
  };
  const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (want) => {
    if (w.refuse) throw new DOMException('Refused', 'NotAllowedError');
    if (w.slow) await new Promise((done) => setTimeout(done, w.slow));
    const stream = await ask(want);
    w.mics.push(...stream.getTracks());
    return stream;
  };
}

/** Everyone in one group, each on their own phone and on the group's page. The first runs it. `others` are in it too, without a phone. */
async function phones(browser: Browser, request: APIRequestContext, group: string, { names = ['Pat', 'Mary'], others = [] as string[], talk = true } = {}) {
  const origin = new URL((await request.get('/test')).url()).origin;
  const post = async (path: string, data: unknown, token?: string) => {
    const res = await request.post(path, { data, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const person = async (name: string, organiser = false): Promise<string> => (await post('/test/api/people', { name, organiser, timeZone: 'Europe/London' })).personId;
  const ids: string[] = [];
  for (const [i, name] of names.entries()) ids.push(await person(name, i === 0));
  await post('/test/api/groups', { personId: ids[0], name: group });
  const state = await (await request.get('/test/api/state')).json();
  const groupId: string = state.people.find((p: any) => p.personId === ids[0]).groups.find((g: any) => g.name === group).id;
  const letIn = async (name: string, personId: string) => {
    const { memberId } = await post('/test/api/join', { personId, groupId });
    const { url } = await post('/test/api/tab', { personId });
    return { name, memberId: memberId as string, url: url as string, token: (url as string).split('/').at(-1)! };
  };
  const all: Phone[] = [];
  for (const [i, personId] of ids.entries()) {
    const { url, ...member } = await letIn(names[i]!, personId);
    if (i === 0 && talk) await post(`/api/groups/${groupId}`, { talk: true }, member.token);
    const page = await (await browser.newContext({ viewport: PHONES.small, permissions: ['microphone'] })).newPage();
    await page.addInitScript(watch);
    await page.goto(url);
    await arrived(page);
    await page.goto(`/#/g/${groupId}`);
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();
    all.push({ ...member, page });
  }
  const rest: Member[] = [];
  for (const name of others) rest.push(await letIn(name, await person(name)));
  const deal = async (gameId: string, eachLesson?: (page: Page) => Promise<void>, seated: Member[] = all) => {
    const { id } = await post(`/api/groups/${groupId}/games`, { gameId, pace: 'live', seats: seated.map((p) => p.memberId) }, all[0]!.token);
    for (const { page } of all.filter((p) => seated.includes(p))) {
      await page.goto(`/#/game/${id}`);
      await eachLesson?.(page);
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
    }
  };
  return { all, others: rest, groupId, post, deal };
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Voice chat' });
const row = (page: Page, name: string) => sheet(page).getByRole('listitem').filter({ hasText: name });
const close = (page: Page) => sheet(page).getByRole('button', { name: 'Close' }).click();

async function join({ page }: Phone) {
  await page.getByRole('button', { name: /^Voice chat/ }).click();
  await sheet(page).getByRole('button', { name: 'Join the voice chat' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Leave the voice chat' })).toBeVisible();
}
const connected = (page: Page) => page.evaluate(() => (window as any).pcs.filter((pc: RTCPeerConnection) => pc.connectionState === 'connected').length);
const made = (page: Page) => page.evaluate(() => (window as any).pcs.length);
/** All the sound that has arrived on this phone, as energy. It only ever grows, and silence adds nothing. */
const heard = (page: Page) => page.evaluate(async () => {
  let total = 0;
  for (const pc of (window as any).pcs as RTCPeerConnection[]) {
    if (pc.connectionState === 'connected') (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp') total += s.totalAudioEnergy ?? 0; });
  }
  return total;
});
/** How much arrives in a second and a half. */
async function arriving(page: Page): Promise<number> {
  const before = await heard(page);
  await page.waitForTimeout(1500);
  return (await heard(page)) - before;
}
const SILENCE = 1e-6;
const mics = (page: Page) => page.evaluate(() => (window as any).mics.map((t: MediaStreamTrack) => t.readyState));
const metersOpen = (page: Page) => page.evaluate(() => (window as any).meters.filter((m: AudioContext) => m.state !== 'closed').length);
/** The app goes out of sight, as when the phone is locked or another app is opened, and comes back. */
const putAway = (page: Page, away: boolean) => page.evaluate((state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}, away ? 'hidden' : 'visible');
const fits = async (page: Page, what: string) => {
  const over = await page.evaluate(() => [document.documentElement.scrollWidth - window.innerWidth, document.documentElement.scrollHeight - window.innerHeight]);
  expect(over[0], `${what}: too wide`).toBeLessThanOrEqual(1);
  return over[1]!;
};

test('people hear each other only while a microphone is on, and it carries on from page to page', async ({ browser, request }) => {
  const { all, groupId, deal } = await phones(browser, request, 'Snug bar');
  const [pat, mary] = all as [Phone, Phone];
  await expect(pat.page.getByRole('button', { name: /^Voice chat/ })).toContainText('Nobody is in it yet');
  await pat.page.getByRole('button', { name: /^Voice chat/ }).click();
  await axe(pat.page, 'before joining');
  await pat.page.screenshot({ path: `${SHOTS}/voice-join.png` });
  // Going back to the page before closes it too.
  await pat.page.goBack();
  await expect(sheet(pat.page)).toHaveCount(0);
  await pat.page.goForward();

  await join(mary);
  await expect(pat.page.getByRole('button', { name: /^Voice chat/ })).toContainText('Mary is in it');
  await expect(mary.page.locator('.talk-card')).toContainText('Only you are in it so far');
  await join(pat);
  await expect(mary.page.locator('.talk-card')).toContainText('Pat and you are in it');
  for (const [me, other] of [[pat, 'Mary'], [mary, 'Pat']] as const) {
    await expect(row(me.page, other)).toContainText('microphone off');
    await expect(row(me.page, 'You')).toBeVisible();
    await expect.poll(() => connected(me.page)).toBe(1);
  }

  // Everyone starts with their microphone off, and nothing is heard.
  expect(await arriving(pat.page)).toBeLessThan(SILENCE);
  expect(await arriving(mary.page)).toBeLessThan(SILENCE);

  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  await expect(row(pat.page, 'Mary')).toContainText('microphone on');
  await expect(row(pat.page, 'Mary')).toHaveClass(/speaking/);
  // Pat’s is still off, so Mary hears nothing.
  expect(await arriving(mary.page)).toBeLessThan(SILENCE);
  await axe(pat.page, 'in the voice chat');
  await fits(pat.page, 'the sheet');
  await pat.page.screenshot({ path: `${SHOTS}/voice-sheet.png` });

  // On to the table: the same connection, still talking, and Mary's place at the table shows it.
  for (const { page } of all) await close(page);
  const before = await made(pat.page);
  // The coach would talk over them, so it keeps quiet unless it's asked.
  await deal('twenty-five', async (page) => {
    await expect(page.getByRole('checkbox', { name: 'Speak out loud' })).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Read it to me' })).toHaveCount(0);
  });
  expect(await arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  expect(await made(pat.page)).toBe(before);
  const seat = pat.page.locator('.seat').filter({ hasText: 'Mary' });
  await expect(seat.locator('.talk-mark')).toHaveClass(/speaking/);
  await expect(seat).toContainText('in the voice chat, microphone on');
  await pat.page.screenshot({ path: `${SHOTS}/voice-table.png` });

  // One tap at the table turns a microphone off and on.
  await mary.page.getByRole('button', { name: /^Microphone on.*Turn it off$/ }).click();
  await expect(seat).toContainText('in the voice chat, microphone off');
  await expect(seat.locator('.talk-mark')).not.toHaveClass(/speaking/);
  // What was already on its way, then silence.
  await expect.poll(() => arriving(pat.page)).toBeLessThan(SILENCE);
  await mary.page.getByRole('button', { name: /^Microphone off.*Turn it on$/ }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);

  // The menu leads to the rest. Leaving turns the microphone off for good.
  await mary.page.getByRole('button', { name: 'Menu' }).click();
  await mary.page.getByRole('button', { name: 'Voice chat', exact: true }).click();
  await sheet(mary.page).getByRole('button', { name: 'Leave the voice chat' }).click();
  await expect(sheet(mary.page).getByRole('button', { name: 'Join the voice chat' })).toBeVisible();
  expect(await mics(mary.page)).toEqual(['ended']);
  await expect(seat.locator('.talk-mark')).toHaveCount(0);
  await expect.poll(() => pat.page.evaluate(() => (window as any).pcs.map((pc: RTCPeerConnection) => pc.connectionState))).toEqual(['closed']);

  // Closing the app counts as leaving, and the others know at once.
  await pat.page.reload();
  await mary.page.goto(`/#/g/${groupId}`);
  await expect(mary.page.getByRole('button', { name: /^Voice chat/ })).toContainText('Nobody is in it yet');
});

test('it’s off until the organiser turns it on, and stops when they turn it off', async ({ browser, request }) => {
  const { all, groupId, deal } = await phones(browser, request, 'Back room', { talk: false });
  const [pat, mary] = all as [Phone, Phone];
  await expect(mary.page.getByRole('button', { name: /voice chat/i })).toHaveCount(0);
  await deal('twenty-five');
  await expect(mary.page.getByRole('button', { name: /voice chat/i })).toHaveCount(0);
  await mary.page.getByRole('button', { name: 'Menu' }).click();
  await expect(mary.page.getByRole('button', { name: /voice chat/i })).toHaveCount(0);
  await mary.page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  const turn = async () => {
    await pat.page.goto(`/#/g/${groupId}/settings`);
    await pat.page.getByRole('checkbox', { name: /^Voice chat/ }).click();
    await pat.page.getByRole('button', { name: 'Save' }).click();
    await expect(pat.page.getByRole('status')).toContainText('Saved');
  };
  await turn();
  await axe(pat.page, 'the settings');
  // It appears at Mary's table by itself.
  await expect(mary.page.getByRole('button', { name: 'Voice chat' })).toBeVisible();
  await join(mary);
  await close(mary.page);
  await expect(mary.page.getByRole('button', { name: /^Microphone off.*Turn it on$/ })).toBeVisible();

  await pat.page.goto(`/#/g/${groupId}`);
  await turn();
  await expect(mary.page.getByRole('button', { name: /microphone|voice chat/i })).toHaveCount(0);
  expect(await mics(mary.page)).toEqual(['ended']);
});

test('someone who won’t share their microphone can still listen, and can change their mind', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Quiet corner');
  const [pat, mary] = all as [Phone, Phone];
  await pat.page.evaluate(() => { (window as any).refuse = true; });
  await join(pat);
  await expect(sheet(pat.page)).toContainText('you can listen');
  await axe(pat.page, 'listening only');
  await pat.page.screenshot({ path: `${SHOTS}/voice-listen.png` });
  await join(mary);
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);

  await pat.page.evaluate(() => { (window as any).refuse = false; });
  await pat.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(sheet(pat.page)).not.toContainText('you can listen');
  await expect.poll(() => arriving(mary.page)).toBeGreaterThan(SILENCE * 100);
});

test('an impatient second tap doesn’t open a second microphone', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Two taps', { names: ['Pat'] });
  const { page } = all[0]!;
  await page.evaluate(() => { (window as any).refuse = true; });
  await join(all[0]!);
  // Thinking better of it, while the phone takes its time to ask.
  await page.evaluate(() => { Object.assign(window, { refuse: false, slow: 700 }); });
  await page.getByRole('button', { name: 'Turn my microphone on' }).dblclick();
  await expect(page.getByRole('button', { name: 'Turn my microphone off' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Leave the voice chat' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Join the voice chat' })).toBeVisible();
  // One left open would keep the phone's microphone light on, with nothing to turn it off.
  await page.waitForTimeout(1000);
  expect(await mics(page)).toEqual(['ended']);
});

test('nobody is heard while the app is out of sight', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Pocket');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);

  await putAway(mary.page, true);
  await expect(row(pat.page, 'Mary')).toContainText('microphone off');
  await expect.poll(() => arriving(pat.page)).toBeLessThan(SILENCE);
  // Back in a moment, as after a look at a message: she's still in the conversation.
  await putAway(mary.page, false);
  await expect(row(pat.page, 'Mary')).toContainText('microphone on');
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);

  // Back after longer than that, she has to mean it.
  await putAway(mary.page, true);
  await expect(row(pat.page, 'Mary')).toContainText('microphone off');
  await mary.page.evaluate(() => { const now = Date.now; Date.now = () => now() + 61_000; });
  await putAway(mary.page, false);
  await mary.page.waitForTimeout(500);
  await expect(row(mary.page, 'You')).toContainText('microphone off');
  expect(await arriving(pat.page)).toBeLessThan(SILENCE);
});

test('a phone call takes the microphone, and the screen says so', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Wrong number');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  expect(await metersOpen(mary.page), 'nothing listens to a microphone that is off').toBe(0);
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  // An iPhone silences the one it gave, and doesn't always give it back.
  await mary.page.evaluate(() => {
    const [mic] = (window as any).mics;
    Object.defineProperty(mic, 'muted', { value: true });
    mic.dispatchEvent(new Event('mute'));
  });
  await expect(sheet(mary.page)).toContainText('Nobody can hear you');
  await expect(row(pat.page, 'Mary')).toContainText('microphone off');
  // An iPhone never gives the sound back to a page that goes on listening to the microphone during the call.
  await expect.poll(() => metersOpen(mary.page)).toBe(0);
  // A tap gets another.
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(sheet(mary.page)).toContainText('can hear you while');
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  expect(await mics(mary.page)).toEqual(['ended', 'live']);
});

test('a phone that takes its microphone back for good gives another with one tap', async ({ browser, request }) => {
  const { all, deal } = await phones(browser, request, 'Long sleep');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  for (const { page } of all) await close(page);
  await deal('twenty-five');
  await mary.page.getByRole('button', { name: /^Microphone off/ }).click();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  // As an iPhone may, once it has been asleep in a pocket.
  await mary.page.evaluate(() => {
    const [mic] = (window as any).mics;
    mic.stop();
    mic.dispatchEvent(new Event('ended'));
  });
  await mary.page.getByRole('button', { name: /^Microphone off/ }).click();
  await expect(mary.page.getByRole('button', { name: /^Microphone on/ })).toBeVisible();
  await expect.poll(() => arriving(pat.page)).toBeGreaterThan(SILENCE * 100);
  expect(await mics(mary.page)).toEqual(['ended', 'live']);
});

test('a microphone is shown as it is, even when word of it is lost', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Lost word');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  for (const { page } of all) await expect.poll(() => connected(page)).toBe(1);
  let lost = 0;
  await mary.page.route('**/talk', (route) => (lost < 1 ? (lost++, route.abort()) : route.continue()));
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(row(mary.page, 'You')).toContainText('microphone on', { timeout: 1000 });
  // Pat can hear her, so his screen says so, whatever the server says.
  await expect(row(pat.page, 'Mary')).toContainText('microphone on', { timeout: 3000 });
  await expect(row(pat.page, 'Mary')).toHaveClass(/speaking/);
  // And it is said again soon, not at the next "still here".
  await expect.poll(async () => (await (await mary.page.request.get(`/api/groups/${mary.page.url().split('/').at(-1)}/talk`, { headers: { authorization: `Bearer ${mary.token}` } })).json()).people.find((p: any) => p.name === 'Mary').mic, { timeout: 6000 }).toBe(true);
});

test('the table says who can hear you, wherever they are', async ({ browser, request }) => {
  const { all, post, deal } = await phones(browser, request, 'Family', { names: ['Pat', 'Mary', 'Dave'] });
  const [pat, mary, dave] = all as [Phone, Phone, Phone];
  for (const phone of all) await join(phone);
  for (const { page } of [pat, mary]) await close(page);
  await deal('twenty-five', undefined, [pat, mary]);
  // Dave isn't at the table. Only the number on the button shows that he can hear them, and lights up when he speaks.
  const mic = pat.page.getByRole('button', { name: /^Microphone off, 2 others/ });
  await expect(mic.locator('.talk-count')).toHaveText('2');
  await expect(mic.locator('.talk-count')).not.toHaveClass(/speaking/);
  await dave.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(mic.locator('.talk-count')).toHaveClass(/speaking/);
  await expect(pat.page.locator('.talk-mark.speaking')).toHaveCount(0);
  await dave.page.getByRole('button', { name: 'Turn my microphone off' }).click();
  await expect(mic.locator('.talk-count')).not.toHaveClass(/speaking/);
  // Your own place lights up too, so you can see that it hears you.
  await mic.click();
  const own = pat.page.locator('.seat').filter({ hasText: 'You' }).locator('.talk-mark');
  await expect(own).toHaveClass(/speaking/);
  await pat.page.screenshot({ path: `${SHOTS}/voice-own.png` });

  // At another group's table the button doesn't touch the microphone the Family can hear. It says whose voice chat this is.
  const { id: cousins } = await post('/api/groups', { name: 'Cousins' }, pat.token);
  await post(`/api/groups/${cousins}`, { talk: true }, pat.token);
  const { members } = await (await request.get(`/api/groups/${cousins}`, { headers: { authorization: `Bearer ${pat.token}` } })).json();
  const { id } = await post(`/api/groups/${cousins}/games`, { gameId: 'twenty-five', pace: 'live', seats: [members[0].memberId, 'gentle'] }, pat.token);
  // Nor while that table is on its way, when the screen can't know yet whose it is.
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  await pat.page.route(`**/api/games/${id}`, async (route) => { await held; await route.continue(); });
  await pat.page.goto(`/#/game/${id}`);
  await expect(pat.page.getByRole('button', { name: 'Voice chat with Family, microphone on' })).toBeVisible();
  arrive();
  await expect(pat.page.getByRole('button', { name: 'Menu' })).toBeVisible();
  await pat.page.getByRole('button', { name: 'Voice chat with Family, microphone on' }).click();
  await expect(pat.page.getByRole('dialog', { name: 'Voice chat: Family' })).toBeVisible();
  await expect(row(pat.page, 'You')).toContainText('microphone on');
  await axe(pat.page, 'one group’s voice chat at another’s table');
  await pat.page.screenshot({ path: `${SHOTS}/voice-elsewhere.png` });
  await sheet(pat.page).getByRole('button', { name: 'Join “Cousins” instead' }).click();
  await expect(pat.page.getByRole('dialog', { name: 'Voice chat: Cousins' }).getByRole('button', { name: 'Leave the voice chat' })).toBeVisible();
  await expect(row(dave.page, 'Pat')).toHaveCount(0);
});

test('someone put out of the group is hung up on at once', async ({ browser, request }) => {
  const { all, groupId, post } = await phones(browser, request, 'Front door');
  const [pat, mary] = all as [Phone, Phone];
  await join(pat);
  await join(mary);
  for (const { page } of all) await expect.poll(() => connected(page)).toBe(1);
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await post(`/api/groups/${groupId}/members/${mary.memberId}/remove`, {}, pat.token);
  for (const { page } of all) await expect.poll(() => page.evaluate(() => (window as any).pcs.map((pc: RTCPeerConnection) => pc.connectionState))).toEqual(['closed']);
  expect(await mics(mary.page)).toEqual(['ended']);
  await expect(row(pat.page, 'Mary')).toHaveCount(0);
});

test('an answer that comes after being put out doesn’t bring anyone back', async ({ browser, request }) => {
  const { all, groupId, post } = await phones(browser, request, 'Slow post');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  for (const { page } of all) await expect.poll(() => connected(page)).toBe(1);
  // The answer to her tap was written while she was still in it, and comes last. Being told no after that takes a while too.
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  let asked = 0;
  await mary.page.route('**/talk', async (route) => {
    const first = asked++ === 0;
    const response = await route.fetch();
    await (first ? held : new Promise((done) => setTimeout(done, 800)));
    await route.fulfill({ response });
  });
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(row(pat.page, 'Mary')).toContainText('microphone on');
  await post(`/api/groups/${groupId}/members/${mary.memberId}/remove`, {}, pat.token);
  await expect(row(pat.page, 'Mary')).toHaveCount(0);
  await expect.poll(() => connected(mary.page)).toBe(0);
  arrive();
  await expect.poll(() => mics(mary.page)).toEqual(['ended']);
  expect(await made(mary.page), 'her phone doesn’t try to come back').toBe(1);
});

test('when it stops by itself, the phone says why, and is hung up on at once', async ({ browser, request }) => {
  const { all, groupId, post, deal } = await phones(browser, request, 'Two phones');
  const [pat, mary] = all as [Phone, Phone];
  /** Another phone of Mary's, let in from her first. */
  const another = async () => {
    const { secret } = await post('/api/me/devices', {}, mary.token);
    const page = await (await browser.newContext({ viewport: PHONES.small, permissions: ['microphone'] })).newPage();
    await page.addInitScript(watch);
    await page.goto(`/#/link/${secret}`);
    await page.getByRole('button', { name: 'Sit down' }).click();
    const { devices } = await (await request.get('/api/me', { headers: { authorization: `Bearer ${mary.token}` } })).json();
    const { id } = devices.find((d: any) => d.pending);
    await post(`/api/me/devices/${id}/approve`, {}, mary.token);
    await expect(page.getByRole('button', { name: /^Voice chat/ })).toBeVisible();
    return { page, id };
  };
  for (const phone of all) await join(phone);
  for (const { page } of all) await close(page);
  await deal('twenty-five');
  await mary.page.getByRole('button', { name: /^Microphone off/ }).click();

  // Joining on a second phone takes it away from the first, which is at the table.
  const second = await another();
  await join({ ...mary, page: second.page });
  const note = mary.page.getByRole('alert').filter({ hasText: 'The voice chat has stopped here' });
  await expect(note).toContainText('You’ve joined it on another phone');
  expect(await mics(mary.page)).toEqual(['ended']);
  expect(await fits(mary.page, 'the table, with the reason')).toBeLessThanOrEqual(1);
  await axe(mary.page, 'the reason');
  await mary.page.screenshot({ path: `${SHOTS}/voice-stopped.png` });
  // It stays until it has been read, from page to page.
  await mary.page.goto(`/#/g/${groupId}`);
  await expect(note).toBeVisible();
  await note.getByRole('button', { name: 'OK' }).click();
  await expect(note).toHaveCount(0);

  // A phone that is signed out from another one stops at once.
  await second.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await post(`/api/me/devices/${second.id}/remove`, {}, mary.token);
  await expect.poll(() => mics(second.page), { timeout: 4000 }).toEqual(['ended']);
  await expect(second.page.getByLabel('Your invite link')).toBeVisible();

  // So does one whose place in the group has gone to a new phone.
  await join(mary);
  const { secret } = await post(`/api/groups/${groupId}/members/${mary.memberId}/new-phone`, {}, pat.token);
  await post(`/api/invites/${secret}/sit`, { device: 'New phone' });
  const [asked] = await (await request.get(`/api/groups/${groupId}/phones`, { headers: { authorization: `Bearer ${pat.token}` } })).json();
  await post(`/api/groups/${groupId}/members/${mary.memberId}/phones/${asked.phone}/confirm`, {}, pat.token);
  await expect.poll(async () => (await mics(mary.page)).at(-1), { timeout: 4000 }).toBe('ended');

  // And when the organiser turns voice chat off, whoever was in it is told.
  await post(`/api/groups/${groupId}`, { talk: false }, pat.token);
  await expect(pat.page.getByRole('alert')).toContainText('Voice chat is off in this group');
  expect(await fits(pat.page, 'the table, with the longest reason')).toBeLessThanOrEqual(1);
  await pat.page.screenshot({ path: `${SHOTS}/voice-off.png` });
});

test('a phone that has left stays gone, whatever was still on its way', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Goodbye');
  const [pat, mary] = all as [Phone, Phone];
  for (const phone of all) await join(phone);
  // Word of her microphone is still on its way when she leaves, and then it's lost.
  let lose = () => {};
  const held = new Promise<void>((done) => { lose = done; });
  await mary.page.route('**/talk', async (route) => { await held; await route.abort(); }, { times: 1 });
  await mary.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await mary.page.getByRole('button', { name: 'Leave the voice chat' }).click();
  await expect(row(pat.page, 'Mary')).toHaveCount(0);
  let said = 0;
  mary.page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/talk')) said++; });
  lose();
  await mary.page.waitForTimeout(4000);
  expect(said, 'nothing more is said after goodbye').toBe(0);
  await expect(row(pat.page, 'Mary')).toHaveCount(0);
});

test('introductions that never arrive are made again', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Lost post', { names: ['Pat', 'Mary', 'Dave'] });
  const [pat, mary, dave] = all as [Phone, Phone, Phone];
  // Mary comes last, so she makes the introductions. Her first few never arrive.
  let lost = 0;
  await mary.page.route('**/talk/signal', (route) => (lost < 3 ? (lost++, route.abort()) : route.continue()));
  for (const phone of [pat, dave, mary]) await join(phone);
  await expect(row(mary.page, 'Pat')).toContainText('connecting');
  for (const { page } of all) await expect.poll(() => connected(page), { timeout: 30_000 }).toBe(2);
  expect(lost).toBe(3);
});

test('a line that goes dead mends itself', async ({ browser, request }) => {
  const { all, post } = await phones(browser, request, 'Bad line', { names: ['Pat', 'Mary', 'Dave'] });
  const [pat, mary, dave] = all as [Phone, Phone, Phone];
  for (const phone of all) await join(phone);
  for (const { page } of all) await expect.poll(() => connected(page)).toBe(2);
  // Pat's end goes dead without a word, as when a phone moves from Wi-Fi to mobile. Then his live channel drops as well.
  await pat.page.evaluate(() => { for (const pc of (window as any).pcs) pc.close(); });
  const state = await (await request.get('/test/api/state')).json();
  await post('/test/api/drop', { personId: state.people.filter((p: any) => p.name === 'Pat').at(-1).personId });
  for (const { page } of all) await expect.poll(() => connected(page), { timeout: 60_000 }).toBe(2);
  await dave.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  for (const { page } of [pat, mary]) await expect.poll(() => arriving(page)).toBeGreaterThan(SILENCE * 100);
});

test('a server that restarts with its clock behind is believed', async ({ browser, request }) => {
  const { all } = await phones(browser, request, 'Power cut', { names: ['Pat'] });
  const [pat] = all as [Phone];
  await join(pat);
  // The small computers this runs on have no clock of their own. After a power cut one may start hours behind, and it has
  // forgotten everyone.
  let asked = 0;
  await pat.page.route('**/talk', (route) => {
    asked++;
    const { mic = false } = route.request().postDataJSON() ?? {};
    return route.fulfill({ json: { id: 'again', at: 1, people: [{ id: 'again', memberId: pat.memberId, name: 'Pat', mic }], iceServers: [] } });
  });
  await pat.page.getByRole('button', { name: 'Turn my microphone on' }).click();
  await expect(row(pat.page, 'You')).toContainText('microphone on');
  await pat.page.waitForTimeout(1000);
  expect(asked).toBeLessThan(4);
});

test('it fits at the table on a small phone, whichever way the game shows its players', async ({ browser, request }) => {
  const { all, deal } = await phones(browser, request, 'Tight squeeze', { names: ['Pat', 'Mary', 'Dave'] });
  const [pat, mary] = all as [Phone, Phone];
  await deal('one-hundred-and-ten');
  const button = pat.page.getByRole('button', { name: 'Voice chat' });
  const bar = () => pat.page.locator('.topbar').evaluate((e) => e.getBoundingClientRect().height);
  await expect(button).toBeVisible();
  expect(await bar(), 'the bar before joining').toBeLessThan(60);
  for (const phone of [pat, mary]) await join(phone);
  await axe(pat.page, 'the sheet at the table');
  for (const { page } of [pat, mary]) await close(page);
  await mary.page.getByRole('button', { name: /^Microphone off.*Turn it on$/ }).click();
  for (const game of ['one-hundred-and-ten', 'chase-the-ace', 'bastard-brag', 'who-am-i', 'go-fish']) {
    if (game !== 'one-hundred-and-ten') await deal(game);
    const voices = pat.page.locator('.play .talk-mark');
    await expect(voices, game).toHaveCount(2);
    await expect(pat.page.locator('.play .talk-mark.speaking'), game).toHaveCount(1);
    expect(await bar(), `${game}: the bar`).toBeLessThan(60);
    expect(await fits(pat.page, game), `${game}: too tall`).toBeLessThanOrEqual(1);
    const toggle = await pat.page.getByRole('button', { name: /^Microphone off/ }).boundingBox();
    expect(Math.min(toggle!.width, toggle!.height), game).toBeGreaterThanOrEqual(44);
    await axe(pat.page, `${game} in a voice chat`);
    await pat.page.screenshot({ path: `${SHOTS}/voice-${game}.png` });
  }
});

/** Every word, number and card corner on the table that has a microphone lying over it. */
const covered = (page: Page) => page.evaluate(() => {
  const out = new Set<string>();
  const marks = [...document.querySelectorAll('.play .talk-mark')].map((m) => m.getBoundingClientRect());
  const words = document.createTreeWalker(document.querySelector('.play')!, NodeFilter.SHOW_TEXT);
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const e = n.parentElement!;
    // The initial in a circle only repeats the name, so a microphone may take its place.
    if (!n.textContent!.trim() || e.closest('.sr-only, .talk-mark, .avatar, .wai-face')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const seen = e.getBoundingClientRect();
    for (const t of range.getClientRects()) for (const m of marks) {
      const across = Math.min(t.right, seen.right, m.right) - Math.max(t.left, seen.left, m.left);
      const down = Math.min(t.bottom, m.bottom) - Math.max(t.top, m.top);
      if (across > 1 && down > 2) out.add(`“${n.textContent}” by ${Math.round(across)}×${Math.round(down)}`);
    }
  }
  return [...out];
});

test('six at a game of tricks keep their short tiles with microphones on them', async ({ browser, request }) => {
  const { all, others, groupId, post, deal } = await phones(browser, request, 'Six for tricks', { names: ['Pat'], others: ['Mary', 'Dave', 'Aoife', 'Biddy', 'Nora'] });
  const { page } = all[0]!;
  for (const { token } of others) await post(`/api/groups/${groupId}/talk`, { join: true }, token);
  await deal('one-hundred-and-ten', undefined, [all[0]!, ...others]);
  await expect(page.locator('.play .talk-mark')).toHaveCount(5);
  // A long score, too.
  const high = () => page.locator('.seat .pts strong').evaluateAll((scores) => scores.map((s) => { s.textContent = '105'; return s.closest('.seat')!.getBoundingClientRect().height; }));
  const [withMarks, without] = [await high(), await page.locator('.play .talk-mark').evaluateAll((marks) => { for (const m of marks) m.remove(); }).then(high)];
  expect(Math.max(...withMarks), `${withMarks} with, ${without} without`).toBeLessThanOrEqual(Math.max(...without) + 2);
});

/** The longest scores these games run to, which no deal starts with. */
const LONGEST: Record<string, string> = { switch: '195', rummy: '108', 'one-hundred-and-ten': '105' };

test('a microphone never covers a score, a name or the face of a card, however full the table', async ({ browser, request }) => {
  // Where the marks go is all that matters here, so the rest are in the voice chat without a phone.
  const { all, others, groupId, post, deal } = await phones(browser, request, 'Full house', {
    names: ['Pat'], others: ['Mary Bernadette', 'Dave', 'Aoife', 'Mary Pat', 'Big Dave', 'Aoife Rose', 'Pat Joe'],
  });
  const pat = all[0]!;
  await post(`/api/groups/${groupId}`, { houseRules: { switch: { length: '200' } } }, pat.token);
  for (const game of GAMES.filter((g) => g.players.max > 1)) {
    const seated = [pat, ...others.slice(0, Math.min(8, game.players.max) - 1)];
    // The server forgets a phone it hasn't heard from in ninety seconds, and these have none to speak up for them.
    for (const { token } of others) await post(`/api/groups/${groupId}/talk`, { join: true }, token);
    await deal(game.id, undefined, seated);
    for (const size of ['small', 'large'] as const) {
      await pat.page.setViewportSize(PHONES[size]);
      await expect(pat.page.locator('.play .talk-mark'), game.name).toHaveCount(seated.length - 1);
      await pat.page.locator('.play .seat .pts strong').evaluateAll((all, longest) => { for (const e of all) e.textContent = longest ?? e.textContent; }, LONGEST[game.id]);
      // Cards on their way to the table pass over the players.
      await expect.poll(() => pat.page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
      expect.soft(await covered(pat.page), `${game.name}, ${size} phone`).toEqual([]);
      await pat.page.screenshot({ path: `${SHOTS}/voice-full-${game.id}-${size}.png` });
    }
  }
});
