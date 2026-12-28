/** Who Am I?, played by hand against the computers on both phone sizes, and by two people who name each other. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { arrived } from './family.ts';

const SHOTS = 'test-results/screens';
const SIZES = { small: { width: 375, height: 635 }, large: { width: 440, height: 760 } };

async function axe(page: Page, label: string) {
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), `axe on ${label}`).toEqual([]);
}

/** Nothing scrolls, and nothing is squashed out of sight, cut off or too small to tap. */
async function fits(page: Page, step: string, problems: Set<string>) {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    const over = document.documentElement.scrollHeight - window.innerHeight;
    if (over > 1) out.push(`${over}px too tall`);
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('too wide');
    const sofar = document.querySelector('.wai-sofar');
    if (sofar && sofar.clientHeight < 40) out.push(`answers only ${sofar.clientHeight}px high`);
    const mid = document.querySelector('.middle');
    if (mid && mid.scrollHeight > mid.clientHeight + 1) out.push(`middle spills by ${mid.scrollHeight - mid.clientHeight}px`);
    for (const n of document.querySelectorAll('.wai-note > span:not(.sr-only)')) if (n.textContent !== '?' && n.textContent!.length <= (document.querySelector('.wai-many') && document.querySelector('.wai-ask, .wai-judge') ? 16 : 24) && n.scrollHeight > n.clientHeight + 3) out.push(`note cut off: ${n.textContent}`);
    for (const b of document.querySelectorAll('.play .actions button, .wai-sheet button')) {
      const r = b.getBoundingClientRect();
      if (r.height && r.height < 43.5) out.push(`button only ${r.height}px high: ${b.textContent}`);
    }
    for (const e of document.querySelectorAll('.play *, .wai-sheet *')) {
      if ([...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) && !e.closest('[aria-hidden]') && parseFloat(getComputedStyle(e).fontSize) < 13.9) out.push(`small text: ${e.className} ${e.textContent}`);
    }
    return out;
  });
  for (const f of found) problems.add(`${step}: ${f}`);
}

async function solo(page: Page, computers: number) {
  await page.goto('/#/solo');
  await page.getByRole('radio', { name: /^Who Am I/ }).check({ force: true });
  await page.getByRole('button', { name: String(computers), exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  // The coach comes only the first time.
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip.or(page.getByLabel('Your hand'))).toBeVisible();
  if (await skip.isVisible()) await skip.click();
}

for (const [size, viewport] of Object.entries(SIZES)) {
  test(`Who Am I? fits a ${size} phone through whole games`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    const problems = new Set<string>();
    const shoot = (name: string) => page.screenshot({ path: `${SHOTS}/who-am-i-${size}-${name}.png`, animations: 'disabled' });
    for (const computers of [4, 2]) {
      await solo(page, computers);
      const taken = new Set<string>();
      const once = async (name: string) => { if (!taken.has(name)) { taken.add(name); await shoot(`${computers}-${name}`); } };
      let goes = 0;
      for (let i = 0; i < 900 && !(await page.locator('.result').isVisible()); i++) {
        await page.clock.runFor(1900);
        await fits(page, `${computers} table`, problems);
        if (await page.locator('.wai-ask').isVisible()) {
          // Your own name is nowhere in the page.
          await expect(page.locator('.wai-heads li').first()).toContainText('Your name is hidden from you.');
          goes++;
          if (goes === 1) await once('first-go');
          if (goes === 5 && computers === 4) {
            // Typing: the box and its button sit in the top half, clear of the keyboard.
            await page.getByRole('button', { name: 'Ask my own' }).click();
            const box = page.getByLabel('Ask something with a yes or no answer');
            await expect(box).toBeFocused();
            await box.fill('Am I a man?');
            for (const el of [box, page.getByRole('button', { name: 'Ask', exact: true })]) {
              const r = (await el.boundingBox())!;
              expect(r.y + r.height).toBeLessThan(viewport.height * 0.4);
            }
            await fits(page, 'typing', problems);
            await once('typing');
            await axe(page, 'typing a question');
            await page.getByRole('button', { name: 'Ask', exact: true }).click();
            continue;
          }
          if (goes === 6 && computers === 4) {
            await page.getByRole('button', { name: 'Guess who I am' }).click();
            const box = page.getByLabel('I think I am…');
            await box.fill('Williams');
            await page.getByRole('button', { name: 'Guess', exact: true }).click();
            await expect(page.getByRole('alert')).toContainText('more than one person');
            await fits(page, 'unclear guess', problems);
            await once('unclear');
            await box.fill('Marie Curie');
            await page.getByRole('button', { name: 'Guess', exact: true }).click();
            continue;
          }
          // Go round the groups so that every kind of button is seen, longest questions and all.
          const groups = page.locator('.wai-groups button');
          await groups.nth(goes % 3).click();
          await fits(page, `${computers} group ${goes % 3}`, problems);
          const questions = page.locator('.wai-questions button');
          if (await questions.count()) {
            await questions.last().click();
            await fits(page, `${computers} chosen`, problems);
            if (goes === 4) { await once('chosen'); if (computers === 4) await axe(page, 'mid-game'); }
            await page.locator('.wai-send').click();
          } else {
            await page.getByRole('button', { name: 'Guess who I am' }).click();
            await page.getByRole('button', { name: 'I give up' }).click();
            await page.getByRole('button', { name: 'Yes, give up and tell me' }).click();
          }
        } else if (await page.locator('.wai-judge').isVisible()) {
          await once('judge');
          await page.getByRole('button', { name: 'Yes', exact: true }).click();
        } else if (await page.locator('.bubble.won').isVisible()) await once('won');
        else if (goes > 3) await once('waiting');
      }
      await expect(page.locator('.result')).toBeVisible();
      await fits(page, `${computers} over`, problems);
      await expect(page.locator('.result')).toContainText('You were ');
      await expect(page.locator('.wai-back')).toHaveCount(0);
      await shoot(`${computers}-over`);
      await page.getByRole('button', { name: 'Play again' }).click();
    }
    expect([...problems]).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('people name each other, answer each other, and never see their own name', async ({ browser, request }) => {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data, headers: { origin } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const names = ['Mary', 'Pat', 'Dave', 'Aoife', 'Mary B', 'Pat B', 'Dave B', 'Aoife B'];
  const ids: string[] = [];
  for (const [i, name] of names.entries()) ids.push((await post('/test/api/people', { name, organiser: i === 0, timeZone: 'Europe/London' })).personId);
  await post('/test/api/groups', { personId: ids[0], name: 'Post-its' });
  const state = await (await request.get('/test/api/state')).json();
  const groupId = state.people.find((p: any) => p.personId === ids[0]).groups.find((g: any) => g.name === 'Post-its').id;
  for (const personId of ids.slice(1)) await post('/test/api/join', { personId, groupId });
  const open = async (b: Browser, personId: string) => {
    const { url } = await post('/test/api/tab', { personId });
    const page = await (await b.newContext({ viewport: SIZES.small })).newPage();
    await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = true; });
    await page.goto(url);
    await arrived(page);
    return page;
  };
  const pages: Page[] = [];
  for (const id of ids) pages.push(await open(browser, id));
  const mary = pages[0]!;

  await mary.goto(`/#/g/${groupId}/settings`);
  await mary.getByText('House rules: Who Am I?').click();
  await mary.getByLabel('Who picks the names').selectOption('players');
  await mary.getByRole('button', { name: /^Save/ }).click();
  await expect(mary.getByText('Saved. New games use these rules.')).toBeVisible();
  await mary.goto(`/#/g/${groupId}/new`);
  await mary.getByRole('radio', { name: /^Who Am I/ }).check({ force: true });
  for (const name of names.slice(1)) await mary.getByRole('checkbox', { name, exact: true }).check();
  await mary.getByRole('button', { name: /^Start Who Am I/ }).click();
  await expect(mary.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  const at = mary.url().split('#')[1]!;
  const problems = new Set<string>();
  for (const p of pages) {
    await p.goto(`/#${at}`);
    const skip = p.getByRole('button', { name: 'Skip', exact: true });
    await expect(skip).toBeVisible();
    await skip.click();
  }
  /** Whoever has something to do, once every phone has caught up. */
  const acting = async (what: string) => {
    for (let i = 0; i < 200; i++) {
      for (const p of pages) if (await p.locator(what).isVisible()) return p;
      await mary.waitForTimeout(150);
    }
    throw new Error(`Nobody can ${what}`);
  };
  const given: string[] = [];
  for (let i = 0; i < 8; i++) {
    const page = await acting('.actions button:has-text("Put a name on")');
    await fits(page, 'naming', problems);
    if (i === 3) await page.screenshot({ path: `${SHOTS}/who-am-i-8-naming.png`, animations: 'disabled' });
    const button = page.getByRole('button', { name: /^Put a name on/ });
    const on = (await button.textContent())!.replace('Put a name on ', '');
    await button.click();
    if (i === 3) await page.screenshot({ path: `${SHOTS}/who-am-i-8-naming-typing.png`, animations: 'disabled' });
    const name = i === 0 ? 'Great Uncle Bartholomew from Ballycastle' : i === 1 ? '<img src=x onerror=alert(1)>' : `Famous Person ${i}`;
    given[names.indexOf(on)] = name;
    await page.getByLabel(/^A famous name for/).fill(name);
    await page.getByRole('button', { name: 'Stick it on' }).click();
    await expect(button).toBeHidden();
  }
  const asker = await acting('.wai-ask');
  await fits(asker, '8 asking', problems);
  await asker.screenshot({ path: `${SHOTS}/who-am-i-8-asking.png`, animations: 'disabled' });
  const seat = pages.indexOf(asker);
  // What the server sends each phone, as well as what it draws.
  for (const [i, p] of pages.entries()) {
    const text = await p.evaluate(async (path) => (await fetch(path, { headers: { authorization: `Bearer ${sessionStorage.getItem('snug-tab-token')}` } })).text(), `/api/games/${at.split('/').at(-1)}`);
    expect(text, `${names[i]} was sent their own name`).not.toContain(given[i]!);
    expect(await p.locator('body').textContent()).not.toContain(given[i]!);
    expect(text).toContain(given[(i + 1) % 8]!);
  }
  await asker.getByRole('button', { name: 'Ask my own' }).click();
  await asker.getByLabel(/^Ask something/).fill('Would I be any good at climbing Croagh Patrick in my bare feet on a wet Sunday?');
  await asker.getByRole('button', { name: 'Ask', exact: true }).click();
  const judge = await acting('.wai-judge');
  expect(pages.indexOf(judge)).toBe((seat + 1) % 8);
  await expect(judge.locator('.wai-judge')).toContainText(given[seat]!);
  await fits(judge, '8 judging', problems);
  await judge.screenshot({ path: `${SHOTS}/who-am-i-8-judging.png`, animations: 'disabled' });
  await axe(judge, 'answering');
  await judge.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(asker.locator('.wai-ask')).toBeVisible();
  await fits(asker, '8 answered', problems);
  await asker.screenshot({ path: `${SHOTS}/who-am-i-8-answered.png`, animations: 'disabled' });
  await asker.getByRole('button', { name: 'Guess who I am' }).click();
  await asker.getByLabel('I think I am…').fill(given[seat]!.toLowerCase());
  await asker.getByRole('button', { name: 'Guess', exact: true }).click();
  await expect(asker.locator('.bubble')).toContainText('and come first');
  await fits(asker, '8 guessed', problems);
  expect([...problems]).toEqual([]);
  for (const p of pages) await p.context().close();
});
