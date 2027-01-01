/**
 * Both sides of every choice, in every game and under every house rule, made on the screen. Each go starts from the
 * table the last one left, so a choice that leaves nothing to press next is found too. Then a player who presses
 * anything at all: they must always have a way on.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { cardName, GAMES, gameById, rankOf, RANKS, readOptions, seededRng, SUITS, suitOf } from '@snug/engine';
import type { Card, Rng } from '@snug/engine';
import { CHOICES, Screen, spoken } from './choices.ts';
import type { Choice } from './choices.ts';
import { layout, looks } from './family.ts';
import type { Look, Spoken } from './family.ts';
import { House, SCREEN, someone } from './house.ts';
import type { Setup } from './house.ts';

/** How many goes to play on the screen each time a table is opened. */
const STRETCH = 6;
/** Games looked through, without a screen, for each set of house rules, and how far into each. */
const DEALS = 40;
const GOES = 60;
/** How long somebody goes on pressing anything at all, at each table, and how many presses may come to nothing. */
const PRESSES = 120;
const PATIENCE = 80;
/** Which deals they get, and what they press. Set SNUG_SEED to try others. */
const SEED = Number(process.env.SNUG_SEED ?? 25);
/** How many kinds of choice each game has. If a change here loses one, or adds one, it should be on purpose. */
const KINDS: Record<string, number> = {
  solitaire: 10, 'twenty-five': 10, 'forty-five': 10, 'one-hundred-and-ten': 13, 'gin-rummy': 11, rummy: 12, shithead: 13, switch: 16,
  pontoon: 14, 'texas-holdem': 14, 'chase-the-ace': 5, 'bastard-brag': 4, 'go-fish': 5, 'old-maid': 3, 'who-am-i': 14,
};

/** Puts these cards at the front of a pile, each changing places with the card that lay there. */
function put(piles: Card[][], to: Card[], ...cards: Card[]) {
  cards.forEach((card, i) => {
    const from = piles.find((p) => p.includes(card))!;
    from[from.indexOf(card)] = to[i]!;
    to[i] = card;
  });
}
/** Gin Rummy with this hand, and this card turned up. */
const ginHand = (turnUp: Card, ...hand: Card[]) => (s: any) => {
  const piles = [...s.hands, s.stock, s.discards];
  put(piles, s.hands[0], ...hand);
  put(piles, s.discards, turnUp);
  return s;
};
/** Twenty-Five or Forty-Five with this card turned up by this dealer. */
const dealt = (s: any, card: Card, dealer: number) => {
  const turnUp = [s.turnUp];
  put([...s.hands, s.stock, turnUp], turnUp, card);
  return { ...s, turnUp: card, trumps: suitOf(card), dealer, turn: (dealer + 1) % s.hands.length };
};
/** You deal, and turn up an ace. */
const aceTurnedUp = (s: any) => dealt(s, 'AH', 0);
/** You lead, with the ace of trumps in your hand. */
const aceHeld = (s: any) => {
  const out = dealt(s, '6H', s.hands.length - 1);
  put([...out.hands, out.stock], out.hands[0], 'AH');
  return out;
};
/** A pair, and the same again to come. */
const threeOfAKind = (s: any) => {
  const bank = 1;
  put([...s.hands.map((h: any) => h[0].cards), s.stock], s.hands[0][0].cards, '8H');
  // Everyone gets their second card, the bank last: yours comes first if you're next to the bank.
  put([...s.hands.map((h: any) => h[0].cards), s.stock], s.stock, '8C', '4D', '8S', '5D');
  return { ...s, bank, turn: 0 };
};
/** Six at a table hold the whole pack between them, so nobody can pick up, and nothing of yours fits. */
const allDealtOut = (s: any) => {
  s.hands.forEach((hand: Card[], i: number) => hand.push(...s.stock.filter((_: Card, n: number) => n % s.hands.length === i)));
  const fits = (c: Card) => rankOf(c) === 'A' || rankOf(c) === rankOf(s.discard.at(-1)) || suitOf(c) === s.suit;
  const [yours, ...others] = s.hands;
  put(s.hands, yours, ...others.flat().filter((c: Card) => !fits(c)).slice(0, yours.length));
  return { ...s, stock: [], dealer: s.hands.length - 1, turn: 0 };
};
/** Solitaire played on, as well as the house can, until every card is face up. */
const nearlyHome = (s: any) => {
  const game = gameById('solitaire');
  const rng = seededRng(1);
  for (let i = 0; i < 300 && !game.isOver(s) && !game.moves(s, 0).some((m: any) => m.t === 'finish'); i++) s = game.play(s, 0, game.think(game.view(s, 0), 'sharp', rng)).state;
  return s;
};
/** What hardly ever comes up by itself. */
const ARRANGED: Omit<Setup, 'seed'>[] = [
  { gameId: 'twenty-five', players: 5, options: { ace: 'say' }, arrange: aceTurnedUp },
  { gameId: 'forty-five', players: 5, options: { ace: 'say' }, arrange: aceTurnedUp },
  { gameId: 'twenty-five', players: 4, options: { teams: 'pairs', ace: 'say' }, arrange: aceHeld },
  { gameId: 'forty-five', players: 4, options: { teams: 'pairs', ace: 'say' }, arrange: aceHeld },
  { gameId: 'gin-rummy', players: 2, options: {}, arrange: ginHand('4C', 'AC', '2C', '3C', '5D', '6D', '7D', '8D', '9H', '10H', 'JH') },
  { gameId: 'gin-rummy', players: 2, options: {}, arrange: ginHand('2S', 'AC', '2C', '3C', '5D', '6D', '7D', '9H', '10H', 'JH', 'AH') },
  { gameId: 'pontoon', players: 2, options: {}, arrange: threeOfAKind },
  { gameId: 'switch', players: 6, options: {}, arrange: allDealtOut },
  { gameId: 'solitaire', players: 1, options: { winnable: 'yes' }, arrange: nearlyHome },
];

/**
 * Tables that between them have every setting of every house rule, and the usual, the fewest and the most players.
 * Some settings, such as partners, are only for certain numbers of players: they get the nearest number that will do.
 */
function tables(gameId: string): Omit<Setup, 'seed'>[] {
  const { options, players: { min, max, best } } = gameById(gameId);
  const n = Math.max(3, ...options.map((o) => o.choices.length));
  const out = Array.from({ length: n }, (_, i) => {
    const rules = Object.fromEntries(options.map((o) => [o.id, o.choices[i % o.choices.length]!.value]));
    const near = [best, min, max][i % 3]!;
    const numbers = Array.from({ length: max - min + 1 }, (_, k) => min + k).filter((p) => options.every((o) => o.allowed?.(rules[o.id]!, p) ?? true));
    return { gameId, players: numbers.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]!, options: rules };
  });
  for (const players of [min, max]) if (!out.some((t) => t.players === players)) out.push({ gameId, players, options: {} });
  return out;
}

/** Sometimes any choice at all, so the rare ones come up, and sometimes what a good player would do, to move the game on. */
function next(house: House, rng: Rng): Choice {
  const choices = CHOICES[house.game.id]!(house.view, rng, house.state);
  const usual = JSON.stringify(rng.below(2) ? house.game.think(house.view, 'sharp', rng) : null);
  const sensible = choices.filter((c) => JSON.stringify(c.move) === usual);
  if (sensible.length) return sensible[rng.below(sensible.length)]!;
  const kinds = [...new Set(choices.map((c) => c.what))];
  const kind = kinds[rng.below(kinds.length)]!;
  const same = choices.filter((c) => c.what === kind);
  return same[rng.below(same.length)]!;
}

const rule = (id: string, value: string) => `${id}: ${value}`;
/** The house rules in force at a table, and how many are playing. */
const inForce = ({ gameId, players, options }: Setup) =>
  [...Object.entries(readOptions(gameById(gameId), options, players)).map(([id, value]) => rule(id, value)), `${players} players`];

/** Part of a game to play on the screen, and what it shows: every choice made in it, under each thing in force. */
interface Stretch { setup: Setup; from: number; kinds: string[]; shows: string[] }

function stretches(gameId: string): Stretch[] {
  const out: Stretch[] = [];
  for (const table of [...tables(gameId), ...ARRANGED.filter((t) => t.gameId === gameId)]) {
    for (let seed = 1; seed <= DEALS; seed++) {
      const setup = { ...table, seed };
      const house = new House(setup);
      const rng = seededRng(seed);
      const rules = inForce(setup);
      const did: string[] = [];
      for (let i = 0; i < GOES && !house.over; i++) {
        const { what, move } = next(house, rng);
        did.push(what);
        house.play(move);
      }
      for (let from = 0; from < did.length; from++) {
        const kinds = did.slice(from, from + STRETCH);
        out.push({ setup, from, kinds, shows: kinds.flatMap((what) => [what, ...rules.map((r) => `${what} (${r})`)]) });
      }
    }
  }
  return out;
}

/** As few stretches as will show everything that came up in any of them. */
function enough(all: Stretch[]): Stretch[] {
  const left = new Set(all.flatMap((s) => s.shows));
  const out: Stretch[] = [];
  while (left.size) {
    let best = all[0]!;
    let most = 0;
    for (const s of all) {
      const n = new Set(s.shows.filter((x) => left.has(x))).size;
      if (n > most) { most = n; best = s; }
    }
    out.push(best);
    for (const x of best.shows) left.delete(x);
  }
  return out;
}

/** Every card, as the bubble says it and as a screen reader does. */
const PACK: Spoken[] = RANKS.flatMap((rank) => SUITS.map((suit) => `${rank}${suit}` as Card)).map((card) => ({ says: `the ${cardName(card)}`, label: spoken(card) }));
/** The narrowest a card on the table may be, in pixels: any smaller and it can't be read. */
const SPECK = 24;

/** Nobody should ever have to scroll to play, peer at a card, or wonder which one the bubble means. */
const faults = ({ tall, wide, narrowest, beyond, says, tail, named }: Look): string[] => [
  tall > 1 && `${tall}px too tall`,
  wide > 1 && `${wide}px too wide`,
  narrowest < SPECK && `a card on the table is ${narrowest}px wide`,
  beyond.length > 0 && `over the edge: ${beyond.join(', ')}`,
  // Give or take a pixel, as where it points is rounded.
  named && (tail < named[0] - 1 || tail > named[1] + 1) && `the tail is at ${Math.round(tail)}, not in ${named.map(Math.round).join(' to ')}: “${says}”`,
].filter((s) => typeof s === 'string');
/** Notes what was wrong with any screen shown since this was last asked. */
async function noteFaults(page: Page, wrong: Set<string>, when: string) {
  for (const fault of (await looks(page)).flatMap(faults)) wrong.add(`${when}: ${fault}`);
  if (SCREEN.width >= 700 && SCREEN.height >= 560) for (const fault of await layout(page, SCREEN.width >= 900 && SCREEN.width > SCREEN.height && !(await page.locator('.klondike').count()))) wrong.add(`${when}: ${fault}`);
}

for (const { id, name } of GAMES) {
  test(`${name}: every choice can be made under every house rule, and the game goes on`, async ({ browser, request }) => {
    const plan = enough(stretches(id));
    const page = await someone(browser, request, PACK);
    page.setDefaultTimeout(6000);
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    const on = new Screen(page);
    const wrong = new Set<string>();

    for (const { setup, from } of plan) {
      const house = new House(setup);
      const rng = seededRng(setup.seed);
      for (let i = 0; i < from; i++) house.play(next(house, rng).move);
      await house.open(page);
      await noteFaults(page, wrong, `${setup.players} players, on opening it`);
      // One go more than counts, as a choice that leaves nothing to press next is only found by trying to go on.
      for (let i = 0; i <= STRETCH && !house.over; i++) {
        const choice = next(house, rng);
        await test.step(`${JSON.stringify(setup.options)}, ${setup.players} players: ${choice.what}, ${JSON.stringify(choice.move)}`, async () => {
          house.sent = [];
          await choice.tap(on);
          await expect.poll(() => house.sent.length, { message: 'the move is made', intervals: [5, 10, 20, 50] }).toBe(1);
          if (!choice.accepts?.(house.sent[0])) expect(house.sent[0]).toEqual(choice.move);
          await house.shown(page);
          await noteFaults(page, wrong, `${setup.players} players, after ${choice.what}`);
        });
      }
      await expect(page.locator('.play .error')).toHaveCount(0);
    }
    expect(problems).toEqual([]);
    expect([...wrong], 'what looks wrong on a small phone').toEqual([]);
    expect(new Set(plan.flatMap((s) => s.kinds)).size, [...new Set(plan.flatMap((s) => s.kinds))].join('\n')).toBe(KINDS[id]);
    // Every setting was played, and not only asked for: one that isn't allowed at a table gives way to the usual one.
    expect([...new Set(plan.flatMap((s) => inForce(s.setup)))]).toEqual(expect.arrayContaining(gameById(id).options.flatMap((o) => o.choices.map((c) => rule(o.id, c.value)))));
    await page.context().close();
  });
}

/** Everything a person could press now: enabled, and not under something else. Off the screen is found by scrolling. */
const pressable = (page: Page) => page.evaluate(() => {
  const inside = document.querySelector('dialog[open], [role="dialog"]') ?? document.querySelector('main')!;
  for (const old of document.querySelectorAll<HTMLElement>('[data-press]')) delete old.dataset.press;
  return [...inside.querySelectorAll<HTMLButtonElement>('button:enabled')].flatMap((button, n) => {
    button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = button.getBoundingClientRect();
    for (const dx of [0.5, 0.1, 0.9]) for (const dy of [0.5, 0.1, 0.9]) {
      if (document.elementFromPoint(r.left + r.width * dx, r.top + r.height * dy)?.closest('button') !== button) continue;
      button.dataset.press = String(n);
      return [{ n, name: button.getAttribute('aria-label') ?? button.textContent ?? '', main: button.matches('.primary'), picked: button.getAttribute('aria-pressed') === 'true', at: { x: r.width * dx, y: r.height * dy } }];
    }
    return [];
  });
});

for (const { id, name } of GAMES) {
  test(`${name}: whatever you press, there is always a way on`, async ({ browser, request }) => {
    const page = await someone(browser, request, PACK);
    page.setDefaultTimeout(6000);
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    const rng = seededRng(SEED);
    const wrong = new Set<string>();

    for (const table of tables(id)) {
      const house = new House({ ...table, seed: 500 + rng.below(500) });
      await house.open(page);
      const pressed: string[] = [];
      let moves = 0;
      for (let i = 0; i < PRESSES && !house.over; i++) {
        await house.shown(page);
        await noteFaults(page, wrong, `${table.players} players, after ${pressed.slice(-3).join(' → ')}`);
        const before = house.sent.length;
        const can = await pressable(page);
        const stuck = `${JSON.stringify(house.setup)}\npressed: ${pressed.slice(-12).join(' → ')}\nto press now: ${can.map((b) => b.name).join(', ')}`;
        expect(can.length, stuck).toBeGreaterThan(0);
        // Half the time the button that stands out, so that games move on. If nothing comes of it, some cards are put back.
        const main = can.filter((b) => b.main);
        const picked = can.filter((b) => b.picked);
        const from = main.length && rng.below(2) ? main : (i - moves) % 30 > 20 && picked.length ? picked : can;
        const one = from[rng.below(from.length)]!;
        const box = page.locator('main input[type="text"]:visible, main input:not([type]):visible').first();
        if (await box.count() && !(await box.inputValue())) await box.fill('Daniel O’Donnell');
        pressed.push(one.name);
        // Now and then twice in quick succession, by habit.
        await page.locator(`[data-press="${one.n}"]`).click({ position: one.at, clickCount: rng.below(8) ? 1 : 2, force: true });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
        if (house.sent.length > before) moves = i;
        expect(i - moves, `nothing came of the last ${PATIENCE} presses: ${stuck}`).toBeLessThan(PATIENCE);
      }
      await house.shown(page);
      await noteFaults(page, wrong, `${table.players} players, at the end`);
      expect(house.refused, `refused, after ${pressed.slice(-6).join(' → ')}`).toEqual([]);
    }
    expect(problems).toEqual([]);
    expect([...wrong], 'what looks wrong on a small phone').toEqual([]);
    await page.context().close();
  });
}
