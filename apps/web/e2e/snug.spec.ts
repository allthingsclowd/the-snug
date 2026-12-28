/**
 * Real use, in a browser: four people play a whole game of 25, one drops out and comes back; a slow game nudges whoever's
 * go it is; every main screen passes axe and holds together at phone and tablet sizes and at 200% text.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { seededRng, spoilFive } from '@snug/engine';
import type { Card } from '@snug/engine';
import { looks, openSaved, overTheEdge, pointsAt, settle } from './family.ts';
import { House, someone } from './house.ts';

const SHOTS = 'test-results/screens';

async function panel(request: APIRequestContext, path: string, body?: unknown) {
  const res = body === undefined ? await request.get(path) : await request.post(path, { data: body, headers: { origin: `http://localhost:${process.env.SNUG_E2E_PORT ?? 8095}` } });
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
  await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = true; });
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
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    return true;
  }
  if (await page.getByRole('button', { name: 'No', exact: true }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'No', exact: true }).click();
    return true;
  }
  const on = page.getByRole('button', { name: 'Carry on' });
  if (await on.isVisible().catch(() => false)) {
    await on.click();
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
    // Mary's connection drops, and she comes back by reloading, as a phone would after a tunnel.
    // It's early because all five tricks of the first deal can win the game.
    if (!dropped && rounds === 2) {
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

/** A deal of Twenty-Five where you hold the ace of trumps and lead. The four of clubs is turned up. */
function holdingTheAce(options: Record<string, string> = {}): spoilFive.State {
  const { state } = spoilFive.twentyFive.start({ players: 2, options }, seededRng(1));
  const hands: Card[][] = [['AC', '2C', '9S', '9D', '6H'], ['7C', '8S', '10D', '3H', '4D']];
  return { ...state, dealer: 1, turn: 0, trumps: 'C', turnUp: '4C', hands };
}

/** The ace of clubs is what you turned up yourself, and Biddy has led. */
const turningUpTheAce = (options: Record<string, string> = {}): spoilFive.State => ({
  ...holdingTheAce(options), dealer: 0, turnUp: 'AC', hands: [['KC', '2C', '9S', '9D', '6H'], ['7C', '8S', '10D', '3H']], trick: [{ seat: 1, card: '5C' }],
});
const say = { ace: 'say' };

for (const { when, state, ask, take, leave, then } of [
  { when: 'you hold the ace', state: holdingTheAce(), ask: 'You have the ace. Take the four of clubs?', take: '4 of clubs', leave: 'No', then: 'ace of clubs' },
  { when: 'you hold the ace and must say so', state: holdingTheAce(say), ask: 'You have the ace. Take the four of clubs?', take: '4 of clubs', leave: 'No, and say I have the ace', then: 'ace of clubs' },
  { when: 'you turned up the ace', state: turningUpTheAce(), ask: 'You turned up the ace of clubs. Take it?', take: 'ace of clubs', leave: 'No', then: 'king of clubs' },
  { when: 'you turned up the ace and must answer', state: turningUpTheAce(say), ask: 'You turned up the ace of clubs. Take it?', take: 'ace of clubs', leave: 'No, leave it there', then: 'king of clubs' },
]) {
  const mustSay = state.config.sayAce;
  test(`the game goes on whether you take the turned-up card or not, when ${when}`, async ({ page }) => {
    const hand = page.getByRole('region', { name: 'Your hand' });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    /** Every way through starts from the same question. */
    const asked = async () => {
      await openSaved(page, 'twenty-five', state, ['You', 'Biddy (computer)']);
      await expect(page.getByText(ask)).toBeVisible();
      await expect(button('Yes, take it')).toBeVisible();
      await expect(button(leave)).toBeVisible();
      // One way to say no, not two.
      if (mustSay) await expect(button('No')).toHaveCount(0);
    };
    /** Your go goes on: a card can be picked and played, and one from each of you lies there. */
    const playsOn = async (card: string) => {
      await expect(page.getByText(ask)).toHaveCount(0);
      await expect(page.getByText('Your turn. Pick a card.')).toBeVisible();
      await expect(hand.locator('button.card')).toHaveCount(5);
      await hand.getByRole('button', { name: card }).click();
      await page.getByRole('button', { name: /^Play the / }).click();
      await expect(hand.locator('button.card')).toHaveCount(4);
      await expect(page.getByRole('group', { name: 'On the table' }).locator('figure:not(.turned-up) .card')).toHaveCount(2);
    };

    await asked();
    await button('Yes, take it').click();
    await expect(button('Pick a card first')).toBeDisabled();
    await hand.getByRole('button', { name: '6 of hearts' }).click();
    await button('Give up the six of hearts').click();
    await expect(hand.getByRole('button', { name: take })).toBeVisible();
    await expect(hand.getByRole('button', { name: '6 of hearts' })).toHaveCount(0);
    await playsOn(take);

    await asked();
    await button(leave).click();
    await expect(hand.getByRole('button', { name: '6 of hearts' })).toBeVisible();
    await playsOn(then);

    // Yes, then a change of mind. If you must answer, you are asked again; if not, it's your go.
    await asked();
    await button('Yes, take it').click();
    await hand.getByRole('button', { name: '6 of hearts' }).click();
    await expect(button(leave)).toHaveCount(0);
    await button(mustSay ? 'Go back' : 'Don’t take it').click();
    if (mustSay) await button(leave).click();
    await playsOn(then);
  });
}

test('the turned-up card stays in sight until it is too late to take it', async ({ page }) => {
  // You dealt and hold the ace of trumps, the two of clubs is turned up, and Biddy has led the five.
  const hands: Card[][] = [['AC', '4C', '9S', '9D', '6H'], ['7C', '8S', '10D', '3H']];
  const state: spoilFive.State = { ...holdingTheAce(), dealer: 0, turnUp: '2C', hands, trick: [{ seat: 1, card: '5C' }] };
  const hand = page.getByRole('region', { name: 'Your hand' });
  const table = page.getByRole('group', { name: 'On the table' });
  const turnedUp = table.getByRole('figure', { name: 'Turned up' }).getByRole('img', { name: '2 of clubs' });
  const led = table.getByRole('figure', { name: 'Biddy' }).getByRole('img', { name: '5 of clubs' });

  // Asked about it with a card already played, you can see both and tell which is which.
  await openSaved(page, 'twenty-five', state, ['You', 'Biddy (computer)']);
  await expect(page.getByText('You have the ace. Take the two of clubs?')).toBeVisible();
  await expect(led).toBeVisible();
  await expect(turnedUp).toBeVisible();

  // Once it's yours it is in your hand, and everyone can see which card you took until you have played.
  await page.getByRole('button', { name: 'Yes, take it' }).click();
  await expect(turnedUp).toBeVisible();
  await hand.getByRole('button', { name: '6 of hearts' }).click();
  await page.getByRole('button', { name: 'Give up the six of hearts', exact: true }).click();
  await expect(hand.getByRole('button', { name: '2 of clubs' })).toBeVisible();
  await expect(turnedUp).toHaveCount(0);
  await expect(led).toBeVisible();
  const taken = table.getByRole('figure', { name: 'You took it' });
  await expect(taken.getByRole('img', { name: '2 of clubs' })).toBeVisible();
  // What the bubble says is about that card, not the five Biddy led.
  await pointsAt(page, /You robbed: took the two of clubs/, taken);
  await hand.getByRole('button', { name: '4 of clubs' }).click();
  await page.getByRole('button', { name: 'Play the four of clubs' }).click();
  await expect(table.getByRole('img', { name: '4 of clubs' })).toBeVisible();
  await expect(taken).toHaveCount(0);

  // Leaving it is about that card too.
  await openSaved(page, 'twenty-five', { ...state, config: holdingTheAce(say).config }, ['You', 'Biddy (computer)']);
  await page.getByRole('button', { name: 'No, and say I have the ace' }).click();
  await pointsAt(page, /You have the ace of trumps, and left the two of clubs turned up/, table.getByRole('figure', { name: 'Turned up' }));

  // Left there, it stays until everyone has played.
  await openSaved(page, 'twenty-five', state, ['You', 'Biddy (computer)']);
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await expect(turnedUp).toBeVisible();
  await hand.getByRole('button', { name: '4 of clubs' }).click();
  await page.getByRole('button', { name: 'Play the four of clubs' }).click();
  await expect(table.getByRole('img', { name: '4 of clubs' })).toBeVisible();
  await expect(turnedUp).toHaveCount(0);

  // With five at the table on a small phone, it still lies in one row with the four cards played.
  await page.setViewportSize({ width: 375, height: 635 });
  const five = spoilFive.twentyFive.start({ players: 5, options: {} }, seededRng(1)).state;
  const trick: spoilFive.Play[] = [['5C', 1], ['KC', 2], ['3S', 3], ['QC', 4]].map(([card, seat]) => ({ card: card as Card, seat: seat as number }));
  await openSaved(page, 'twenty-five', { ...five, dealer: 0, turn: 0, trumps: 'C', turnUp: '2C', trick, hands: [hands[0]!, ...five.hands.slice(1).map((h) => h.slice(1))] }, ['You', 'Biddy', 'Christopher', 'Nora', 'Tadhg']);
  await expect(turnedUp).toBeVisible();
  const { felt, cards } = await page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
    const lie = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: Math.round(r.top) }; };
    return { felt: lie(document.querySelector('.table')!), cards: [...document.querySelectorAll('.trick figure')].map(lie) };
  });
  expect(cards).toHaveLength(5);
  expect(new Set(cards.map((c) => c.top)).size, 'in one row').toBe(1);
  for (const [i, c] of cards.entries()) expect(c.left, 'side by side').toBeGreaterThan(i ? cards[i - 1]!.right : felt.left);
  expect(cards[4]!.right, 'on the felt').toBeLessThan(felt.right);
});

test('on a small phone nothing about the turned-up card is off the screen, with up to ten at the table', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 635 });
  const hand = page.getByRole('region', { name: 'Your hand' });
  const names = ['Biddy', 'Christopher', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Seamus', 'Maeve', 'Cormac'].map((n) => `${n} (computer)`);
  const off: Record<string, string> = {};
  for (const players of [2, 5, 6, 7, 10]) for (const options of [{}, say]) for (const last of [true, false]) {
    const fits = async (step: string) => {
      await settle(page);
      const over = await page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(document.documentElement.scrollHeight - window.innerHeight)))));
      const at = `${players} players, ${last ? 'last to play' : 'leading'}, ${options === say ? 'must say so, ' : ''}${step}`;
      if (over > 1) off[at] = `${over}px too tall`;
      const beyond = await overTheEdge(page);
      if (beyond.length) off[`${at}, over the edge`] = beyond.join(', ');
    };
    const { state } = spoilFive.twentyFive.start({ players, options }, seededRng(1));
    const trick = last ? (['5C', 'KH', '3S', 'QC', '10C', '4H', '8D', 'JC', '9C'] as Card[]).slice(0, players - 1).map((card, i) => ({ seat: i + 1, card })) : [];
    const others = Array.from({ length: players - 1 }, (): Card[] => (last ? ['7D', '8S', '10D', '3H'] : ['7D', '8S', '10D', '3H', '2S']));
    await openSaved(page, 'twenty-five', { ...state, dealer: last ? 0 : players - 1, turn: 0, trumps: 'C', turnUp: '2C', trick, hands: [['AC', '4C', '9S', '9D', '6H'], ...others] }, ['You', ...names.slice(0, players - 1)]);
    await expect(page.getByText('You have the ace. Take the two of clubs?')).toBeVisible();
    await fits('asked');
    await page.getByRole('button', { name: 'Yes, take it' }).click();
    await fits('picking a card');
    await hand.getByRole('button', { name: '6 of hearts' }).click();
    await fits('one picked');
    await page.getByRole('button', { name: /^Give up the six of hearts/ }).click();
    await expect(page.locator('.bubble')).toContainText('You robbed');
    await fits('taken');
  }
  expect(off).toEqual({});
});

test('every card stays on the table when somebody else takes the turned-up one, phone or tablet', async ({ page }) => {
  await page.clock.install();
  const off: Record<string, string> = {};
  for (const [width, height] of [[375, 635], [820, 1180]] as const) for (const players of [2, 5, 6, 7, 10]) {
    await page.setViewportSize({ width, height });
    // You lead. Christopher dealt, turned up the ace, and plays last.
    const names = ['You', ...['Biddy', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Seamus', 'Maeve', 'Cormac'].slice(0, players - 2), 'Christopher'].map((n, i) => (i ? `${n} (computer)` : n));
    const { state } = spoilFive.twentyFive.start({ players, options: {} }, seededRng(1));
    const spades: Card[] = ['7S', '4S', '9S', 'QS', '10S', '8S', '6S', 'JS', '5S'];
    const hands = Array.from({ length: players }, (_, i): Card[] => (i < players - 1 ? [spades[i]!, '7D', '8D', '10D', '3H'] : ['KC', '4C', '2S', '3S', '6H']));
    await openSaved(page, 'twenty-five', { ...state, dealer: players - 1, turn: 0, trumps: 'C', turnUp: 'AC', hands }, names);
    await page.getByRole('region', { name: 'Your hand' }).getByRole('button', { name: '7 of spades' }).click();
    await page.getByRole('button', { name: 'Play the seven of spades' }).click();
    await expect(async () => {
      await page.clock.runFor(900);
      await expect(page.locator('.bubble')).toContainText('Christopher robbed', { timeout: 50 });
    }).toPass({ intervals: [10] });
    await settle(page);
    const at = `${players} players, ${width} × ${height}`;
    const beyond = await overTheEdge(page);
    if (beyond.length) off[at] = beyond.join(', ');
    const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    if (Math.max(...over) > 1) off[`${at}, the page`] = `${over[0]}px too wide, ${over[1]}px too tall`;
  }
  expect(off).toEqual({});
});

test('on a tablet everyone’s card is as big as there is room for, with a name under it', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const names = ['Biddy', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Seamus', 'Maeve', 'Cormac', 'Brid'];
  for (const [players, least] of [[5, 100], [6, 80], [7, 100], [10, 90]] as const) {
    const others = names.slice(0, players - 1);
    const { state } = spoilFive.twentyFive.start({ players, options: {} }, seededRng(1));
    const trick = (['7S', '4S', '9S', 'QS', '10S', '4H', '8D', 'JD', '9D'] as Card[]).slice(0, players - 1).map((card, i) => ({ seat: i + 1, card }));
    const hands = Array.from({ length: players }, (_, i): Card[] => (i ? ['7D', '8H', '10D', '3H'] : ['KS', '4C', '2S', '3S', '6H']));
    await openSaved(page, 'twenty-five', { ...state, dealer: 0, turn: 0, trumps: 'C', turnUp: '9C', trick, hands }, ['You', ...others.map((n) => `${n} (computer)`)]);
    await expect(page.getByText('Your turn. Pick a card.')).toBeVisible();
    await settle(page);
    expect(await overTheEdge(page), `${players} players`).toEqual([]);
    const widths = await page.locator('.trick .card').evaluateAll((all) => all.map((c) => (c as HTMLElement).offsetWidth));
    expect(Math.min(...widths), `${players} players: ${widths}`).toBeGreaterThanOrEqual(least);
    for (const name of others) expect((await page.locator('.trick').getByText(name, { exact: true }).boundingBox())!.width, `${name}’s name, with ${players} players`).toBeGreaterThan(20);
  }
});

test('at One Hundred and Ten a tablet goes on showing what everyone bid, however many play', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const { state } = spoilFive.oneHundredAndTen.start({ players: 7, options: {} }, seededRng(1));
  const hands = Array.from({ length: 7 }, (): Card[] => ['7D', '8S', '10D', '3H', 'KC']);
  await openSaved(page, 'one-hundred-and-ten', { ...state, phase: 'play', dealer: 6, turn: 0, trumps: 'C', high: { seat: 0, amount: 20 }, bids: [20, 15, 'pass', 'pass', 'pass', 'pass', 'pass'], hands }, ['You', ...['Biddy', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Seamus'].map((n) => `${n} (computer)`)]);
  await expect(page.getByText('Your turn. Pick a card.')).toBeVisible();
  await expect(page.locator('.seat').filter({ hasText: 'Biddy' })).toContainText('bid 15');
  await expect(page.locator('.seat .info').first()).toBeVisible();
});

test('a score such as -145 fits its tile on a small phone, however many play, and still does when the game is over', async ({ browser, request }) => {
  const page = await someone(browser, request);
  for (const players of [2, 5, 6, 7, 9]) for (const score of [-60, -145]) for (const end of [{}, { phase: 'over' }]) {
    const house = new House({ gameId: 'one-hundred-and-ten', players, options: {}, seed: 1, arrange: (s) => ({ ...s, scores: s.scores.map(() => score), ...end }) });
    await house.open(page);
    await expect(page.locator('.seat').getByText(String(score))).toHaveCount(players);
    await expect(page.getByRole('button', { name: 'Back to the group' })).toHaveCount(house.over ? 1 : 0);
    expect(await overTheEdge(page), `${players} players${house.over ? ', at the end' : ''}`).toEqual([]);
  }
  await page.context().close();
});

test('a full table fits every phone, and your cards hold still while a trick is played', async ({ browser, request }) => {
  const page = await someone(browser, request);
  for (const [width, height] of [[360, 640], [360, 720], [360, 780], [375, 750], [390, 664], [390, 745], [430, 830]] as const) for (const players of [9, 10]) {
    await page.setViewportSize({ width, height });
    const house = new House({ gameId: 'twenty-five', players, options: {}, seed: 3 });
    await house.open(page);
    const when = `${players} players at ${width} by ${height}`;
    for (let trick = 1; trick <= 2; trick++) {
      await page.getByRole('region', { name: 'Your hand' }).locator('button.card:not(.dim)').first().click();
      await looks(page);
      await page.getByRole('button', { name: /^(No, p|P)lay the / }).click();
      await house.shown(page);
      const seen = await looks(page);
      expect(Math.max(...seen.map((l) => l.tall)), `${when}: how far the page goes beyond the screen`).toBeLessThanOrEqual(1);
      expect(Math.min(...seen.map((l) => l.narrowest)), `${when}: the narrowest card`).toBeGreaterThanOrEqual(24);
      const yours = seen.map((l) => l.yours);
      expect(Math.max(...yours) - Math.min(...yours), `${when}: how much your cards change size, in trick ${trick}: ${yours.join(' ')}`).toBeLessThan(5);
    }
  }
  await page.context().close();
});

test('two quick taps on “No, and say I have the ace” say it once, and play nothing', async ({ browser, request }) => {
  const page = await someone(browser, request);
  const house = new House({ gameId: 'twenty-five', players: 2, options: say, seed: 1, arrange: () => holdingTheAce(say) });
  await house.open(page);
  await page.getByRole('region', { name: 'Your hand' }).locator('button.card:not(.dim)').first().click();
  await page.getByRole('button', { name: 'No, and say I have the ace' }).dblclick({ delay: 40 });
  await house.shown(page);
  await expect(page.getByText('Your turn. Pick a card.')).toBeVisible();
  expect(house.sent).toEqual([{ t: 'keep' }]);
  await page.context().close();
});

test('the bubble points at the card it talks about, wherever it lies', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 635 });
  await page.clock.install();
  const table = page.getByRole('group', { name: 'On the table' });
  const names = ['You', ...['Biddy', 'Christopher', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Seamus', 'Maeve', 'Cormac'].map((n) => `${n} (computer)`)];
  for (const players of [5, 6, 10]) {
    // You lead, and one after another the others play.
    const { state } = spoilFive.twentyFive.start({ players, options: {} }, seededRng(4));
    await openSaved(page, 'twenty-five', { ...state, dealer: players - 1, turn: 0 }, names.slice(0, players));
    const no = page.getByRole('button', { name: 'No', exact: true });
    await expect(no.or(page.getByText('Your turn. Pick a card.'))).toBeVisible();
    if (await no.isVisible()) await no.click();
    await page.getByRole('region', { name: 'Your hand' }).locator('button.card').first().click();
    await page.getByRole('button', { name: /^Play the / }).click();
    // The last card wins the trick or loses it, and either way the bubble turns to the winner.
    for (const name of names.slice(0, players - 1).map((n) => n.replace(' (computer)', ''))) {
      await pointsAt(page, new RegExp(`^${name} (led|played)`), table.getByRole('figure', { name }));
      await page.clock.runFor(2000);
    }
  }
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
  await pat0.getByRole('checkbox', { name: 'Dave' }).check();
  // Two or more people play without computers.
  await expect(pat0.getByRole('button', { name: /A gentle computer/ })).toHaveCount(0);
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
      const skip = page.getByRole('button', { name: 'Skip', exact: true });
      if (await skip.isVisible()) await skip.click();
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

test('the coach reads the rules aloud, lights up each word, and goes back when asked', async ({ browser, request }) => {
  const { people } = await setUp(request, ['Pat', 'Mary'], 'Learners');
  const page = await openAs(browser, request, people[0]!);
  // A stand-in for the phone's voice: the test decides when words are said and when a sentence ends.
  await page.addInitScript(() => {
    type Said = { text: string; onboundary?: (e: unknown) => void; onend?: () => void };
    const w = window as unknown as { said: Said[]; current: Said | null };
    w.said = [];
    w.current = null;
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { text: string; constructor(text: string) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [],
      speak: (u: Said) => { w.said.push(u); w.current = u; },
      // Real browsers report the end of a cancelled sentence a moment later.
      cancel: () => { const u = w.current; w.current = null; if (u) setTimeout(() => u.onend?.(), 0); },
    } });
  });
  await page.route('**/voice/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/#/solo');
  await page.reload();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  const now = page.locator('.coach-steps .now');
  await page.getByRole('button', { name: 'Read it to me' }).click();
  // No recording on this server, so the coach falls back to the phone's voice.
  await page.waitForFunction(() => (window as any).current);
  await page.evaluate(() => (window as any).current.onboundary({ name: 'word', charIndex: 8 }));
  await expect(page.locator('.coach-steps .said')).toHaveText('to');
  // The end of a sentence moves on to the next by itself.
  await page.evaluate(() => { const u = (window as any).current; (window as any).current = null; u.onend(); });
  await expect(now).toContainText('Everyone gets five cards');
  await page.waitForFunction(() => (window as any).current);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForTimeout(300);
  await expect(now).toContainText('Welcome to Twenty-Five');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await axe(page, 'coach');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.locator('.coach')).toHaveCount(0);
  // The first time only, unless asked otherwise.
  await page.reload();
  await expect(page.getByLabel('Your hand')).toBeVisible();
  await expect(page.locator('.coach')).toHaveCount(0);
  await page.context().close();
});

/** Starts a solo game and gets past the coach. */
async function solo(page: Page, game: RegExp, computers: number) {
  await page.goto('/#/solo');
  await page.getByRole('radio', { name: game }).check({ force: true });
  await page.getByRole('button', { name: String(computers), exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
}

for (const [phone, viewport] of Object.entries({ 'a small iPhone in Safari': { width: 375, height: 635 }, 'a large iPhone': { width: 440, height: 760 } })) {
  test(`a whole game fits on ${phone} without scrolling`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.clock.install();
    const slug = phone.includes('small') ? 'small' : 'large';
    const seen = new Map<string, string>();
    const check = async (step: string) => {
      const thin = await page.evaluate(() => Math.min(...[...document.querySelectorAll<HTMLElement>('.trick .card:not(.back)')].map((c) => c.offsetWidth)));
      if (thin < 38 && !seen.has(`${step}-thin`)) {
        seen.set(`${step}-thin`, `a card ${thin}px wide`);
        await page.screenshot({ path: `${SHOTS}/thin-${slug}-${step}.png` });
      }
      const over = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      if (over > 1 && !seen.has(step)) {
        seen.set(step, `${over}px too tall`);
        await page.screenshot({ path: `${SHOTS}/tall-${slug}-${step}.png`, fullPage: true });
      }
    };
    for (const [game, computers] of [[/^Twenty-Five/, 4], [/^One Hundred/, 3]] as const) {
      await solo(page, game, computers);
      const name = String(game).replace(/\W/g, '');
      await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
      await check(`${name}-coach`);
      let shot = false;
      for (let i = 0; i < 900; i++) {
        if (await page.locator('.result').isVisible()) break;
        await page.clock.runFor(1900);
        await check(`${name}-table`);
        const buttons = page.locator('.actions button.primary:enabled');
        const hand = page.locator('.hand button.card');
        if (await page.getByRole('button', { name: 'Skip', exact: true }).isVisible()) await page.getByRole('button', { name: 'Skip', exact: true }).click();
        else if (await page.getByRole('button', { name: 'Carry on' }).isVisible()) {
          await page.clock.runFor(600);
          if (await page.locator('.bubble').count()) await page.screenshot({ path: `${SHOTS}/${slug}-${name}-won.png` });
          await page.getByRole('button', { name: 'Carry on' }).click();
        } else if (await page.locator('.rob').isVisible()) { await check(`${name}-rob`); await page.getByRole('button', { name: 'No', exact: true }).click(); }
        else if (await page.getByRole('button', { name: /^Pick 5 to throw away/ }).isVisible()) {
          await check(`${name}-throw`);
          for (let c = 0; c < 5; c++) await hand.nth(c).click();
          await page.screenshot({ path: `${SHOTS}/${slug}-${name}-throw.png` });
          await page.getByRole('button', { name: /^Throw away/ }).click();
        } else if (await page.getByText('Your turn. Pick a card.').isVisible()) {
          for (let c = 0; c < await hand.count(); c++) {
            await hand.nth(c).click();
            await check(`${name}-picked`);
            const play = page.getByRole('button', { name: /^Play the / });
            if (await play.isVisible()) {
              if (!shot && await page.locator('.trick figure').count() >= 3) { shot = true; await page.screenshot({ path: `${SHOTS}/${slug}-${name}.png` }); }
              await play.click();
              break;
            }
          }
        } else if (await page.getByText(/^Your bid/).isVisible()) {
          await check(`${name}-bid`);
          await page.screenshot({ path: `${SHOTS}/${slug}-${name}-bid.png` });
          await buttons.first().click();
        } else if (await page.getByText(/Name trumps/).isVisible()) { await check(`${name}-trumps`); await buttons.first().click(); }
      }
      await expect(page.locator('.result')).toBeVisible();
      await check(`${name}-over`);
      await page.screenshot({ path: `${SHOTS}/${slug}-${name}-over.png` });
      await page.getByRole('button', { name: 'Play again' }).click();
    }
    expect(Object.fromEntries(seen)).toEqual({});
    await context.close();
  });
}

test('the computers play one card at a time, at a pace people can follow, from the very first card', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 440, height: 760 } });
  const page = await context.newPage();
  // Note when each card played lands on the table. The turned-up card lies there already.
  await page.addInitScript(() => {
    const w = window as unknown as { landed: { at: number; on: number }[] };
    w.landed = [];
    new MutationObserver((ms) => {
      if (ms.some((m) => [...m.addedNodes].some((n) => n instanceof HTMLElement && n.matches('.trick figure:not(.turned-up)')))) w.landed.push({ at: performance.now(), on: document.querySelectorAll('.trick figure:not(.turned-up)').length });
    }).observe(document, { childList: true, subtree: true });
  });
  // Who leads is random: deal until the computers have at least two cards to play before you.
  for (let i = 0; i < 40; i++) {
    await solo(page, /^Twenty-Five/, 3);
    if (i === 0) await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByLabel('Your hand')).toBeVisible();
    if (await page.getByText(/is thinking/).isVisible()) {
      await page.getByText('Your turn. Pick a card.').or(page.locator('.rob')).first().waitFor();
      const landed = await page.evaluate(() => (window as any).landed as { at: number; on: number }[]);
      if (landed.length >= 2) {
        // Starting from an empty table, each lands alone, well apart.
        expect(landed.map((l) => l.on)).toEqual(landed.map((_, n) => n + 1));
        for (let n = 1; n < landed.length; n++) expect(landed[n]!.at - landed[n - 1]!.at).toBeGreaterThan(1500);
        await context.close();
        return;
      }
    }
    await page.evaluate(() => { localStorage.removeItem('snug-solo-game'); (window as any).landed = []; });
    await page.goto('/#/solo');
    await page.reload();
  }
  throw new Error('the computers never led');
});

test('a recording that never arrives gives way to the phone’s own voice', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.spoken = [];
    class Utterance { text: string; constructor(text: string) { this.text = text; } }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], cancel() {}, speak(u: Utterance) { w.spoken.push(u.text); }, addEventListener() {}, removeEventListener() {} } });
  });
  // Never answered, as on a connection that has dropped.
  await page.route('**/voice/**', () => {});
  await page.goto('/#/solo');
  await page.getByRole('button', { name: /deal|start|play/i }).last().click();
  await page.getByRole('button', { name: 'Read it to me' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).spoken), { timeout: 15_000 }).toEqual(['Welcome to Twenty-Five. Here’s how it goes.']);
});

test('a won trick stays long enough to read, counts at once, and moves on by itself; with bubbles off too', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 635 } });
  const page = await context.newPage();
  await page.clock.install();
  await solo(page, /^Twenty-Five/, 1);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  const on = page.getByRole('button', { name: 'Carry on' });
  const turn = async () => {
    await page.clock.runFor(2000);
    if (await page.getByRole('button', { name: 'Play again' }).isVisible()) {
      await page.getByRole('button', { name: 'Play again' }).click();
      await page.getByRole('button', { name: 'Deal me in' }).click();
    } else if (!(await on.isVisible())) await act(page);
  };
  // Until the computer wins a trick, and it isn't the last of the hand.
  const bubble = page.locator('.bubble.won');
  const why = page.getByRole('region', { name: 'Your hand' }).getByRole('button', { name: 'Why?' });
  for (let i = 0; i < 200 && !(await why.isVisible()); i++) {
    // You won every trick but the last, so there was never one to wait for. Deal again: the points below are for one deal.
    if (await on.isVisible()) await solo(page, /^Twenty-Five/, 1);
    await turn();
    await page.clock.runFor(200);
  }
  await expect(why).toBeVisible();
  // Only a finished hand waits for a tap.
  await expect(on).toHaveCount(0);
  // The five points show at once, not at the end of the hand.
  const seats = await page.locator('.seat').evaluateAll((all) => all.map((seat) => ({
    points: Number(seat.querySelector('.pts strong')!.textContent), tricks: Number(/(\d+) tricks?,/.exec(seat.textContent!)![1]),
  })));
  expect(seats.some((s) => s.tricks > 0)).toBe(true);
  for (const s of seats) expect(s.points).toBe(5 * s.tricks);
  const words = await bubble.innerText();
  expect(words).toMatch(/won the trick with[^]*(trump|wins|diamond|trick)/);
  await axe(page, 'a won trick');
  // Reading why holds the table for as long as it's open.
  await why.click();
  await page.clock.runFor(60_000);
  expect(await bubble.innerText()).toBe(words);
  await page.keyboard.press('Escape');
  // Then it moves on with nothing to tap.
  await page.clock.runFor(5_000);
  await expect(bubble).toHaveCount(0);
  // The trick shrinks to a small pile that stays in view while the next is played.
  await expect(page.locator('.last-trick')).toContainText(/won$/);
  await expect(page.locator('.last-trick .mini.won')).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/small-last-trick.png` });

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('checkbox', { name: /^Speech bubbles/ }).uncheck();
  await axe(page, 'menu');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bubble')).toHaveCount(0);
  let won = 0;
  for (let i = 0; i < 60; i++) {
    await turn();
    await expect(on).toHaveCount(0);
    await expect(page.locator('.bubble')).toHaveCount(0);
    won += await page.locator('.trick .won').count();
  }
  // The winning card is still picked out, and the choice is remembered.
  expect(won).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('checkbox', { name: /^Speech bubbles/ })).not.toBeChecked();
  await context.close();
});
