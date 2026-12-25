/**
 * A table where the test is the house: it deals, plays for everyone else, and hears exactly which move the screen
 * asks for. So a test can say "make this move" and know that this move, and no other, was made.
 */
import { expect } from '@playwright/test';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { gameById, seededRng } from '@snug/engine';
import type { Game, Options, Rng } from '@snug/engine';
import { wordsFor } from '@snug/dealer';
import { PHONES } from './family.ts';

const NAMES = ['Pat', 'Mary', 'Dave', 'Aoife', 'Biddy', 'Seamus', 'Nora', 'Tadhg', 'Peig', 'Fionn'];

export interface Setup {
  gameId: string;
  players: number;
  options: Options;
  seed: number;
  /** Changes the first deal, for something that would hardly ever come up by itself. */
  arrange?: (state: any) => any;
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
    return frames;
  }

  /** Your move, and all that follows until it's your go again. Throws if the rules don't allow it. */
  play(move: unknown) {
    const step = this.game.play(this.state, 0, move);
    this.state = step.state;
    return this.goOn(step.events);
  }

  table() {
    return {
      id: this.id, groupId: undefined, gameId: this.game.id, name: this.game.name, pace: 'live', seq: this.seq, you: 0,
      seats: this.names.map((name, i) => ({ name, bot: false, minded: false, memberId: `m${i}` })),
      view: this.view, recent: [], over: this.over,
    };
  }

  /** Its own address, so that opening one table after another always moves the page. */
  readonly id = `house-${++opened}`;

  /** Opens this table on someone's phone. */
  async open(page: Page) {
    await page.unroute('**/api/games/**');
    await page.route('**/api/games/**', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: this.table() });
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

  /** Waits until everything that has happened is on the screen, reading past the end of a deal. */
  async shown(page: Page) {
    const play = page.locator('.play');
    const carryOn = page.locator('.carry-on');
    await expect(async () => {
      if (await carryOn.isVisible()) await carryOn.click();
      expect(await play.getAttribute('data-step')).toBe(String(this.seq));
    }).toPass({ intervals: [10, 20, 50], timeout: 10_000 });
  }
}

/** Somebody signed in on a small phone, who has heard the rules of every game and needs no time to read. */
export async function someone(browser: Browser, request: APIRequestContext): Promise<Page> {
  const home = new URL((await request.get('/test')).url()).origin;
  const post = async (path: string, data: unknown) => {
    const res = await request.post(path, { data, headers: { origin: home } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
    return res.json();
  };
  const { personId } = await post('/test/api/people', { name: 'Pat', organiser: true, timeZone: 'Europe/London' });
  const { url } = await post('/test/api/tab', { personId });
  const page = await (await browser.newContext({ viewport: PHONES.small })).newPage();
  await page.addInitScript(() => {
    (window as { snugNoWait?: boolean }).snugNoWait = true;
    localStorage.setItem('snug-coach', 'never');
  });
  await page.goto(url);
  await page.waitForURL(/#\/(g\/|groups|$)/);
  return page;
}
