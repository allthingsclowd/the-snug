/**
 * A table where the test is the house: it deals, plays for everyone else, and hears exactly which move the screen
 * asks for. So a test can say "make this move" and know that this move, and no other, was made.
 */
import { expect } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { gameById, seededRng } from '@snug/engine';
import type { Game, Options, Rng } from '@snug/engine';
import { wordsFor } from '@snug/dealer';
import { arrived, lookOn, PHONES } from './family.ts';
import type { Spoken } from './family.ts';

/** You, then somebody with a long name, who is at every table. */
const NAMES = ['Pat', 'Christopher', 'Mary', 'Dave', 'Aoife', 'Biddy', 'Seamus', 'Nora', 'Tadhg', 'Peig'];

export interface Setup {
  gameId: string;
  players: number;
  options: Options;
  seed: number;
  /** Changes the first deal, for something that would hardly ever come up by itself. */
  arrange?: (state: any) => any;
  /** Whose cards the computer is minding. */
  minded?: number[];
}

let opened = 0;

export class House {
  readonly setup: Setup;
  readonly game: Game;
  readonly rng: Rng;
  readonly names: string[];
  state: any;
  seq = 1;
  /** Every move the screen asked for, and those the rules did not allow. */
  sent: any[] = [];
  refused: unknown[] = [];
  /** What everyone else has done since your last move, for somebody coming back to a game. */
  recent: { seq: number; at: number; facts: string[]; line: null }[] = [];

  constructor(setup: Setup) {
    this.setup = setup;
    this.game = gameById(setup.gameId);
    this.rng = seededRng(setup.seed);
    this.names = NAMES.slice(0, setup.players);
    const { state } = this.game.start({ players: setup.players, options: setup.options }, this.rng);
    this.state = setup.arrange?.(structuredClone(state)) ?? state;
    this.goOn([]);
  }

  /** What you, in the first seat, can see and do. */
  get view(): any { return this.game.view(this.state, 0); }
  get over(): boolean { return this.game.isOver(this.state); }

  /** The dealer and everyone else act until it's your go again, as on the server. */
  private goOn(events: unknown[]) {
    const facts = (all: unknown[]) => all.map((e) => wordsFor(this.game.id).fact(e, 0, (seat) => this.names[seat]!)).filter((f): f is string => f !== null);
    const frames = events.length ? [{ seq: ++this.seq, view: this.view, facts: facts(events), line: null }] : [];
    while (!this.over && (this.game.dealerDue(this.state) || this.game.toAct(this.state)[0] !== 0)) {
      const seat = this.game.toAct(this.state)[0]!;
      const step = this.game.dealerDue(this.state) ? this.game.dealerActs(this.state, this.rng)
        : this.game.play(this.state, seat, this.game.think(this.game.view(this.state, seat), 'gentle', this.rng));
      this.state = step.state;
      frames.push({ seq: ++this.seq, view: this.view, facts: facts(step.events), line: null });
    }
    this.recent = frames.slice(events.length ? 1 : 0).filter((f) => f.facts.length).map(({ seq, facts }) => ({ seq, at: 0, facts, line: null }));
    return frames;
  }

  /** Your move, and all that follows until it's your go again. Throws if the rules don't allow it. */
  play(move: unknown) {
    const step = this.game.play(this.state, 0, move);
    this.state = step.state;
    return this.goOn(step.events);
  }

  /** As the server tells it, with what has happened since the step this phone last showed. */
  table(since = 0) {
    return {
      id: this.id, groupId: undefined, gameId: this.game.id, name: this.game.name, pace: 'live', seq: this.seq, you: 0,
      seats: this.names.map((name, i) => ({ name, bot: false, minded: !!this.setup.minded?.includes(i), memberId: `m${i}` })),
      view: this.view, recent: this.recent.filter((r) => r.seq > since), over: this.over,
    };
  }

  /** Its own address, so that opening one table after another always moves the page. */
  readonly id = `house-${++opened}`;

  /** Opens this table on someone's phone, as they come back to it: they last looked before the others played. */
  async open(page: Page) {
    await page.evaluate((id) => localStorage.setItem(`snug-seen-${id}`, '0'), this.id);
    await page.unroute('**/api/games/**');
    await page.route('**/api/games/**', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: this.table(Number(new URL(request.url()).searchParams.get('since'))) });
      const { seq, move } = request.postDataJSON() as { seq: number; move: unknown };
      // As on the server, a second tap or one on an old screen changes nothing.
      if (seq !== this.seq) return route.fulfill({ json: { stale: true, frames: [], table: this.table() } });
      this.sent.push(move);
      let frames;
      try {
        frames = this.play(move);
      } catch {
        this.refused.push(move);
        return route.fulfill({ status: 400, json: { error: 'That move isn’t allowed just now' } });
      }
      return route.fulfill({ json: { stale: false, frames } });
    });
    await page.goto(`/#/game/${this.id}`);
    await this.shown(page);
  }

  /** Waits until everything that has happened is on the screen. */
  async shown(page: Page) {
    const play = page.locator('.play');
    const carryOn = page.locator('.carry-on');
    await expect(async () => {
      if (await carryOn.isVisible()) await carryOn.click();
      expect(await play.getAttribute('data-step')).toBe(String(this.seq));
    }).toPass({ intervals: [10, 20, 50], timeout: 10_000 });
  }
}

/** Set SNUG_SCREEN to 1180x713, say, to try every choice on another screen. */
const [width, height] = (process.env.SNUG_SCREEN ?? '').split('x').map(Number);
export const SCREEN = width && height ? { width, height } : PHONES.small;

/** Somebody signed in on a small phone, who has heard the rules of every game and needs no time to read. Every screen they get is looked at. */
export async function someone(browser: Browser, request: APIRequestContext, pack: Spoken[] = []): Promise<Page> {
  const home = new URL((await request.get('/test')).url()).origin;
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data, headers: { origin: home } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const { personId } = await post('/test/api/people', { name: 'Pat', organiser: true, timeZone: 'Europe/London' });
  const { url } = await post('/test/api/tab', { personId });
  const page = await (await browser.newContext({ viewport: SCREEN })).newPage();
  await page.addInitScript(() => {
    (window as { snugNoWait?: boolean }).snugNoWait = true;
    localStorage.setItem('snug-coach', 'never');
  });
  await lookOn(page, pack);
  await page.goto(url);
  await arrived(page);
  // Until a font arrives, another stands in for it, and that one may be too wide.
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  return page;
}

/** iPads as Safari shows a page on them, upright and held sideways, in CSS pixels. The mini and the 11-inch upright; the mini, the 11-inch and the 13-inch on their sides. */
export const IPADS = {
  upright: [{ width: 744, height: 1026 }, { width: 820, height: 1073 }],
  sideways: [{ width: 1133, height: 640 }, { width: 1180, height: 713 }, { width: 1366, height: 917 }],
};

/** One table to look at: how to deal it, and how many goes in it is. */
export interface Moment { what: string; setup: Setup; goes: number }

/** Every kind of question a game can put to you, and its end, with the fewest at the table and with the most. */
export function moments(gameId: string, deals = 12, goes = 80): Moment[] {
  const { players: { min, max } } = gameById(gameId);
  const out = new Map<string, Moment>();
  for (const players of new Set([max, min])) {
    for (let seed = 1; seed <= deals; seed++) {
      const setup = { gameId, players, options: {}, seed };
      const house = new House(setup);
      for (let i = 0; i <= goes; i++) {
        const asks = house.over ? 'the end' : [...new Set(house.view.you.moves.map((m: any) => m.t))].sort().join(' or ');
        const what = `${players} players, ${asks}`;
        if (!out.has(what)) out.set(what, { what, setup, goes: i });
        if (house.over) break;
        house.play(house.game.think(house.view, 'gentle', house.rng));
      }
    }
  }
  return [...out.values()];
}

/** The table at that moment. */
export function at({ setup, goes }: Moment): House {
  const house = new House(setup);
  for (let i = 0; i < goes; i++) house.play(house.game.think(house.view, 'gentle', house.rng));
  return house;
}
