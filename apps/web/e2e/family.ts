/** Shared by the browser tests. */
import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';

export const SHOTS = 'test-results/screens';
export const PHONES = { small: { width: 375, height: 635 }, large: { width: 440, height: 760 } };
export type Phone = keyof typeof PHONES;

/** Collects anything that doesn't fit: a page that scrolls, small text or buttons, cards cut off or too thin to tap. */
export function fitter(page: Page) {
  const seen = new Map<string, string>();
  return {
    seen,
    async check(step: string) {
      const wrong = await page.evaluate(() => {
        const out: string[] = [];
        const tall = document.documentElement.scrollHeight - window.innerHeight;
        const wide = document.documentElement.scrollWidth - window.innerWidth;
        if (tall > 1) out.push(`${tall}px too tall`);
        if (wide > 1) out.push(`${wide}px too wide`);
        const middle = document.querySelector('.middle')?.getBoundingClientRect();
        // Measured by layout, not mid-animation: only once nothing is moving.
        if (middle && !document.getAnimations().some((a) => a.playState === 'running')) {
          for (const e of document.querySelectorAll('.middle .card, .middle figcaption, .middle p, .middle .fish-player')) {
            const r = e.getBoundingClientRect();
            if (r.top < middle.top - 6 || r.bottom > middle.bottom + 6 || r.left < 0 || r.right > window.innerWidth) out.push(`${e.className || e.tagName} sticks out of the felt by ${Math.round(Math.max(middle.top - r.top, r.bottom - middle.bottom))}`);
          }
        }
        for (const e of document.querySelectorAll('.play button.card, .play button.kin-stack')) {
          const w = (e as HTMLElement).offsetWidth;
          if (w < 36) out.push(`a card only ${w}px wide`);
        }
        for (const e of document.querySelectorAll('.play .actions button')) if ((e as HTMLElement).offsetHeight < 44) out.push('a short button');
        for (const e of document.querySelectorAll('.middle p, .middle figcaption, .middle .fish-player, .seat span, .actions button, .actions p')) {
          if (e.textContent && !e.classList.contains('sr-only') && parseFloat(getComputedStyle(e).fontSize) < 13.9) out.push(`small text: ${e.textContent.slice(0, 20)}`);
        }
        return [...new Set(out)].join('; ');
      });
      if (wrong && !seen.has(step)) {
        seen.set(step, wrong);
        await page.screenshot({ path: `${SHOTS}/wrong-${step}.png` });
      }
    },
  };
}

/** Ends whatever is still moving, so that things are measured where they come to rest. */
export const settle = (page: Page) => page.evaluate(() => {
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
});

/** A card as the bubble names it, and as a screen reader does. */
export interface Spoken { says: string; label: string }
/** How the table looks at one moment, with whatever is still moving where it will come to rest. */
export interface Look {
  /** How far the page goes beyond the screen, in pixels. */
  tall: number;
  wide: number;
  /** The width of the narrowest card on the table. */
  narrowest: number;
  /** The width of your own cards. */
  yours: number;
  /** What is cut short, or over the edge of the table: cards, the words under the turned-up one, and the players' tiles. */
  beyond: string[];
  /** What the bubble says, where its tail is across the screen, and from where to where the cards it names lie. */
  says: string;
  tail: number;
  named: [left: number, right: number] | null;
}

/** Runs in the page, so it can use nothing from outside itself. */
const lookNow = (pack: Spoken[]): Look => {
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
  const all = (what: string) => [...document.querySelectorAll<HTMLElement>(what)];
  const { scrollHeight, scrollWidth } = document.documentElement;
  const felt = document.querySelector('.table')!.getBoundingClientRect();
  const bubble = document.querySelector('.bubble-spot .bubble');
  const says = bubble?.textContent ?? '';
  const { left, width } = getComputedStyle(bubble ?? document.body, '::before');
  const lie = pack.filter((c) => says.toLowerCase().includes(c.says)).flatMap((c) => all(`.middle [aria-label="${c.label}"]`)).map((e) => e.getBoundingClientRect());
  return {
    tall: scrollHeight - innerHeight,
    wide: scrollWidth - innerWidth,
    narrowest: Math.min(999, ...all('.middle .card').map((c) => c.offsetWidth).filter((w) => w > 0)),
    yours: document.querySelector<HTMLElement>('.your-hand .card')?.offsetWidth ?? 0,
    beyond: all('.trick figure, .seat, .turned-up figcaption').filter((e) => {
      const r = e.getBoundingClientRect();
      return r.left < felt.left || r.right > felt.right || (e.tagName !== 'FIGURE' && e.scrollWidth > e.clientWidth + 1);
    }).map((e) => e.textContent!),
    says,
    tail: bubble ? bubble.getBoundingClientRect().left + bubble.clientLeft + parseFloat(left) + parseFloat(width) / 2 : 0,
    named: lie.length ? [Math.min(...lie.map((r) => r.left)), Math.max(...lie.map((r) => r.right))] : null,
  };
};

export const look = (page: Page) => page.evaluate(lookNow, []);
export const overTheEdge = async (page: Page) => (await look(page)).beyond;

/**
 * From now on, looks at every screen of the table as it is shown, however briefly. A step fits itself to the screen as
 * it's drawn. A tap on a card draws only part of the table again, and the rest makes room just before anyone sees it.
 */
export const lookOn = (page: Page, pack: Spoken[]) => page.addInitScript(`{
  const looks = window.snugLooks = [];
  const lookNow = ${lookNow};
  const look = () => { if (document.querySelector('.play .table')) looks.push(lookNow(${JSON.stringify(pack)})); };
  new MutationObserver((changes) => {
    if (changes.some((c) => c.attributeName === 'data-step')) look();
    else requestAnimationFrame(() => setTimeout(look));
  }).observe(document, { subtree: true, childList: true, characterData: true, attributeFilter: ['data-step', 'aria-pressed'] });
}`);
/** Every look since the last time of asking. */
export const looks = (page: Page) => page.evaluate(() => new Promise<Look[]>((done) => {
  requestAnimationFrame(() => setTimeout(() => done((window as unknown as { snugLooks: Look[] }).snugLooks.splice(0))));
}));

/** What is wrong with how the parts lie. `side` is true when your cards and buttons should be beside the table, and null when it doesn't matter. */
export const layout = (page: Page, side: boolean | null) => page.evaluate((side) => {
  const out: string[] = [];
  const box = (e: Element) => e.getBoundingClientRect();
  const all = (what: string, within: ParentNode = document) => [...within.querySelectorAll<HTMLElement>(what)].filter((e) => e.offsetWidth > 1 && e.offsetHeight > 1 && !e.closest('dialog'));
  const name = (e: Element) => (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 30) || e.className;
  const over = (a: DOMRect, b: DOMRect) => Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const rail = document.querySelector('.play .rail');
  const yours = document.querySelector('.play > .your-hand, .play > .result');
  if (side && rail?.clientWidth && yours) {
    const [table, hand] = [box(rail), box(yours)];
    if (hand.left < table.right) out.push('your side is not beside the table');
    if (table.width < innerWidth / 2) out.push(`the table is only ${Math.round(table.width)}px wide`);
  }
  if (side === false && rail?.clientWidth && yours && box(yours).top < box(rail).bottom - 1) out.push('your side is not under the table');
  // What suit or number is wanted, the round and the bank: there is room for them on any iPad.
  if (rail?.clientWidth) for (const e of document.querySelectorAll<HTMLElement>('.play .status-line .plaque')) if (!e.offsetHeight) out.push(`left out: ${name(e)}`);
  // Rows of your cards lie clear of each other.
  const lines = yours ? all('.shed-hand, .switch-hand .hand', yours).map((e) => all('.card', e).map(box)).filter((r) => r.length) : [];
  lines.slice(1).forEach((r, i) => { if (Math.min(...r.map((c) => c.top)) < Math.min(...lines[i]!.map((c) => c.bottom)) - 1) out.push('one row of your cards covers another'); });
  if (yours) {
    const [top, bottom] = [box(document.querySelector('.topbar')!).bottom, innerHeight];
    const parts = all('button, p, .card', yours).filter((e) => !e.parentElement!.closest('button, .card'));
    for (const e of parts) {
      const r = box(e);
      // A card you have picked is lifted a little.
      if (r.top < top - 1 || r.bottom > bottom || r.left < box(yours).left - 6 || r.right > innerWidth) out.push(`off the edge: ${name(e)}`);
      if (e.matches('button:not(.card, .shed-pick)') && e.scrollWidth > e.clientWidth + 1) out.push(`cut short: ${name(e)}`);
    }
    const words = parts.filter((e) => !e.matches('.card, .kin-stack, .shed-pick'));
    for (const a of words) for (const b of parts) if (a !== b && !(words.includes(b) && words.indexOf(b) < words.indexOf(a)) && over(box(a), box(b)) > 2) out.push(`“${name(a)}” lies over “${name(b)}”`);
  }
  // The parts of the table keep to themselves, and the cards keep to the middle.
  const rows = all('.status-line, .seats, .middle, .fact-row, .dealer-line');
  rows.forEach((a, i) => { for (const b of rows.slice(i + 1)) if (over(box(a), box(b)) > 1) out.push(`${a.className} lies over ${b.className}`); });
  const middle = document.querySelector('.middle');
  if (middle) for (const e of all('.card, figcaption, li, p', middle)) {
    if (e.closest('.wai-sofar')) continue;
    const [r, m] = [box(e), box(middle)];
    if (r.top < m.top - 8 || r.bottom > m.bottom + 8 || r.left < m.left - 8 || r.right > m.right + 8) out.push(`outside the felt: ${name(e)}`);
  }
  return [...new Set(out)];
}, side);

/** Signed in, and on their first page: the group, when they have only one. Until then it may still take the page there. */
export async function arrived(page: Page) {
  await page.waitForFunction(() => /^#\/(g\/|groups)/.test(location.hash) || !!document.querySelector('.group-link'));
}

/** Waits for the bubble to say this, and checks that its tail is at this card. */
export async function pointsAt(page: Page, says: RegExp, card: Locator) {
  await expect(page.locator('.bubble')).toContainText(says);
  const { tail } = await look(page);
  const { x, width } = (await card.boundingBox())!;
  expect(tail, `“${says.source}” is about the card from ${x} to ${x + width}`).toBeGreaterThan(x);
  expect(tail, `“${says.source}” is about the card from ${x} to ${x + width}`).toBeLessThan(x + width);
}

export async function axe(page: Page, label: string) {
  // Two copies of Playwright's types are installed; the page is the same object.
  const results = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}: ${v.nodes[0]?.html}`), `axe on ${label}`).toEqual([]);
}

/** A finished hand waits for a tap. */
export async function carryOn(page: Page): Promise<boolean> {
  const on = page.locator('.carry-on');
  if (!(await on.isVisible())) return false;
  await on.click();
  return true;
}

/** Starts a game against computers from the "Just me" page. */
export async function solo(page: Page, game: RegExp, computers: number) {
  await page.goto('/#/solo');
  await page.getByRole('radio', { name: game }).check({ force: true });
  await page.getByRole('button', { name: String(computers), exact: true }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
}

/** Opens a solo game already under way, to see tables bigger than the "Just me" page offers. */
export async function openSaved(page: Page, gameId: string, state: unknown, names: string[]) {
  const saved = { setup: { gameId, computers: names.length - 1, level: 'gentle', tone: 'clean', options: {} }, state, seq: 5, names, minded: false };
  await page.goto('/#/solo');
  await page.evaluate(([game, id]) => {
    localStorage.setItem('snug-solo-game', game!);
    localStorage.setItem('snug-coached', JSON.stringify([id]));
  }, [JSON.stringify(saved), gameId]);
  await page.reload();
  await page.getByRole('button', { name: 'Carry on' }).click();
  await expect(page.locator('.play')).toBeVisible();
}

/** Two people in a group, each on their own phone, in a new game together. */
export async function together(browser: Browser, request: APIRequestContext, button: RegExp, tile: RegExp): Promise<Page[]> {
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data, headers: { origin: new URL((await request.get('/test')).url()).origin } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const ids: string[] = [];
  for (const [i, name] of ['Pat', 'Mary'].entries()) ids.push((await post('/test/api/people', { name, organiser: i === 0, timeZone: 'Europe/London' })).personId);
  const group = `Family ${button.source.replace(/\W/g, '')}`;
  await post('/test/api/groups', { personId: ids[0], name: group });
  const state = await (await request.get('/test/api/state')).json();
  const groupId = state.people.find((p: any) => p.personId === ids[0]).groups.find((g: any) => g.name === group).id;
  await post('/test/api/join', { personId: ids[1], groupId });
  const pages: Page[] = [];
  for (const personId of ids) {
    const { url } = await post('/test/api/tab', { personId });
    const page = await (await browser.newContext({ viewport: PHONES.large })).newPage();
    await page.addInitScript(() => { (window as { snugNoWait?: boolean }).snugNoWait = true; });
    await page.goto(url);
    await arrived(page);
    pages.push(page);
  }
  const [pat, mary] = pages as [Page, Page];
  await pat.goto(`/#/g/${groupId}/new`);
  await pat.getByRole('radio', { name: tile }).check({ force: true });
  await pat.getByRole('checkbox', { name: 'Mary' }).check();
  await pat.getByRole('button', { name: button }).click();
  await expect(pat).toHaveURL(/#\/game\//);
  await mary.goto(pat.url());
  for (const page of pages) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  return pages;
}
