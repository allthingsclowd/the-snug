/**
 * Every game on an iPad, upright and held sideways, with the fewest players and the most: each kind of question the game
 * can ask is opened, a card is tapped, and the table is looked at in every size. Then a few goes are played on it.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { GAMES, seededRng, spoilFive } from '@snug/engine';
import { CHOICES, Screen, spoken } from './choices.ts';
import { layout, look, looks, settle } from './family.ts';
import { House, IPADS, at, moments, someone } from './house.ts';
import type { Moment } from './house.ts';

/** The narrowest the cards may be, in pixels: those on the table, and your own. On a phone they go down to 24 and 36. */
const LEAST = { table: 44, yours: 56 };
const GOES = 4;

const NINE_PLAYED = ['5C', 'KH', '3S', 'QC', '10C', '4H', '8D', 'JC', '9C'];
/** As much on the table, in your hand or on the buttons as there ever is. */
const FULLEST: Moment[] = [
  {
    what: 'nine have played', goes: 0, setup: {
      gameId: 'twenty-five', players: 10, options: {}, seed: 1,
      arrange: (s: spoilFive.State) => ({
        ...s, dealer: 0, turn: 0, trumps: 'C', turnUp: '2C', trick: NINE_PLAYED.map((card, i) => ({ seat: i + 1, card })),
        hands: ['KS 4C 9S 9D 6H', '2D 3D 4D 5D', '6D 7D 10D JD', 'QD KD 2H 3H', '5H 7H 8H 9H', '10H JH QH 2S', '4S 5S 6S 7S', '8S 10S JS QS', '3C 6C 7C 8C', 'KC AS AD AC'].map((h) => h.split(' ')),
        scores: s.scores.map((_, i) => [10, 5, 0, 15, 20][i % 5]),
      }),
    },
  },
  {
    what: 'every number in your hand', goes: 0, setup: {
      gameId: 'shithead', players: 5, options: {}, seed: 1,
      arrange: (s) => {
        s.phase = 'play';
        s.turn = 0;
        s.hands[0].push(...s.stock.splice(0), ...[1, 3].flatMap((seat) => s.hands[seat].splice(1)));
        s.pile = s.up[2].splice(0);
        return s;
      },
    },
  },
  {
    what: 'eight in your hand', goes: 0, setup: {
      gameId: 'switch', players: 2, options: {}, seed: 1,
      arrange: (s) => { s.hands[0].push(...s.stock.splice(-(8 - s.hands[0].length))); return { ...s, turn: 0, dealer: 1 }; },
    },
  },
  {
    what: 'twenty in your hand', goes: 0, setup: {
      gameId: 'switch', players: 6, options: {}, seed: 1,
      arrange: (s) => { s.hands[0].push(...s.stock.splice(-(20 - s.hands[0].length))); return { ...s, turn: 0, dealer: 5 }; },
    },
  },
];

async function faults(page: Page, side: boolean): Promise<string[]> {
  // Until the table has fitted itself to a change of size.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(done)))));
  await settle(page);
  const { tall, wide, narrowest, yours, beyond } = await look(page);
  return [
    ...(tall > 1 ? [`${tall}px too tall`] : []), ...(wide > 1 ? [`${wide}px too wide`] : []),
    ...(narrowest < LEAST.table ? [`a card on the table is ${narrowest}px wide`] : []),
    ...(yours && yours < LEAST.yours ? [`your cards are ${yours}px wide`] : []),
    ...beyond.map((b) => `cut short: ${b}`), ...await layout(page, side),
  ];
}

for (const { id, name } of GAMES) {
  test(`${name} fits an iPad, upright and sideways, whatever it asks`, async ({ browser, request }) => {
    const page = await someone(browser, request);
    const on = new Screen(page);
    const wrong: string[] = [];
    for (const moment of [...moments(id), ...FULLEST.filter((m) => m.setup.gameId === id)]) {
      await page.setViewportSize(IPADS.sideways[0]!);
      await at(moment).open(page);
      for (const picked of [false, true]) {
        if (picked) {
          const card = page.locator('.your-hand').locator('button.card, .kin-stack, .shed-pick').last();
          if (!(await card.count())) break;
          await card.click();
        }
        for (const [way, sizes] of Object.entries(IPADS)) for (const size of sizes) {
          await page.setViewportSize(size);
          // Solitaire keeps its buttons under a wide table: seven columns need the width.
          for (const fault of await faults(page, way === 'sideways' && id !== 'solitaire')) wrong.push(`${size.width}×${size.height}, ${moment.what}${picked ? ', a card picked' : ''}: ${fault}`);
        }
      }
    }
    expect(wrong).toEqual([]);

    // Played on, held sideways and then upright.
    const house = at(moments(id, 1, 0)[0]!);
    const rng = seededRng(3);
    await house.open(page);
    for (let i = 0; i < GOES && !house.over; i++) {
      await page.setViewportSize(i % 2 ? IPADS.upright[0]! : IPADS.sideways[1]!);
      const choices = CHOICES[id]!(house.view, rng, house.state);
      const before = house.sent.length;
      await choices[rng.below(choices.length)]!.tap(on);
      await expect.poll(() => house.sent.length).toBe(before + 1);
      await house.shown(page);
      expect(await faults(page, i % 2 === 0 && id !== 'solitaire')).toEqual([]);
    }
    expect(house.refused).toEqual([]);
    await page.context().close();
  });
}

test('at a full table on an iPad, the bubble points at the card that won, wherever it lies', async ({ browser, request }) => {
  const page = await someone(browser, request, [{ says: 'the king of diamonds', label: spoken('KD') }]);
  const wrong: string[] = [];
  const full = FULLEST[0]!.setup;
  // Diamonds have the longest name, so the bubble has the most to say.
  const swap = (c: string) => c.replace(/[CD]$/, (suit) => (suit === 'C' ? 'D' : 'C'));
  const others = ['QD', 'KH', '3S', '10D', '4H', '8C', '9D', '2S'];
  for (const size of [...IPADS.upright, ...IPADS.sideways]) {
    await page.setViewportSize(size);
    for (const players of [7, 8, 9]) {
      // The king is played second, in the middle, just before your card, or after it, by the only one still to play.
      for (const place of [1, Math.floor(players / 2), players - 2, players - 1]) {
        const last = place === players - 1;
        const cards = last ? others.slice(0, players - 2) : [...others.slice(0, place), 'KD', ...others.slice(place, players - 2)];
        const house = new House({ ...full, gameId: 'one-hundred-and-ten', players, arrange: (s) => {
          const laid = full.arrange!(s);
          const hands = laid.hands.slice(0, players).map((hand: string[]) => hand.map(swap));
          // A diamond was led, so they have to play the only one they have.
          if (last) hands[1] = ['KD', '2C', '3C', '4C', '5C'];
          return { ...laid, phase: 'play', trumps: 'D', turnUp: null, high: { seat: 0, amount: 20 }, bids: [20, ...Array(players - 1).fill('pass')], scores: laid.scores.map(() => 0), trick: cards.map((card, i) => ({ seat: i + (last ? 2 : 1), card })), hands };
        } });
        await house.open(page);
        const on = new Screen(page);
        await looks(page);
        const before = (await page.locator('.play').getAttribute('data-step'))!;
        await on.pick('4D');
        await on.press('Play the four of diamonds');
        // The next trick has begun by then, so this goes by the looks taken as each step was shown.
        await expect(page.locator('.play')).not.toHaveAttribute('data-step', before);
        await house.shown(page);
        const won = (await looks(page)).filter((l) => l.says.includes('won the trick with the king of diamonds'));
        const when = `${size.width}×${size.height}, ${players} players, card ${place + 1}`;
        if (!won.length) wrong.push(`${when}: not said`);
        for (const { tail, named } of won) if (!named || tail < named[0] || tail > named[1]) wrong.push(`${when}: the tail is at ${tail}, not in ${named}`);
      }
    }
  }
  expect(wrong).toEqual([]);
  await page.context().close();
});

test('a narrow window on an iPad, and a phone on its side, have the table as on a phone', async ({ browser, request }) => {
  const page = await someone(browser, request);
  for (const id of ['twenty-five', 'rummy', 'switch', 'texas-holdem']) {
    await at(moments(id, 1, 0)[0]!).open(page);
    // Half of an iPad held sideways, two thirds of one held upright, and a phone, which is too short for anything but to scroll.
    for (const size of [{ width: 590, height: 713 }, { width: 678, height: 917 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      const [table, hand] = [(await page.locator('.rail').boundingBox())!, (await page.locator('.your-hand').boundingBox())!];
      expect(hand.y, `${id} at ${size.width}×${size.height}`).toBeGreaterThanOrEqual(table.y + table.height);
      if (size.height > 500) expect(await faults(page, false), `${id} at ${size.width}×${size.height}`).toEqual([]);
    }
  }
  await page.context().close();
});
