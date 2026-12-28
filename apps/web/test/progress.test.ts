/** What follows somebody between two devices, played out by two copies of the app against one small pretend server. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gameById, seededRng } from '@snug/engine';

/** What the server does with it is tested there. This keeps the latest, by the same rule. */
function server() {
  let kept: any = { rev: 0, at: 0, game: null, tallies: {}, coached: [] };
  let down = false;
  let hangs = false;
  const out = (device: string) => {
    const others = { played: 0, won: 0 };
    for (const [id, t] of Object.entries<any>(kept.tallies)) if (id !== device) { others.played += t.played; others.won += t.won; }
    return structuredClone({ rev: kept.rev, at: kept.at, game: kept.game, others, coached: kept.coached });
  };
  const calls: string[] = [];
  return {
    calls, get rev() { return kept.rev; }, get game() { return kept.game; }, set down(v: boolean) { down = v; }, set hangs(v: boolean) { hangs = v; },
    answer(device: string, given?: any) {
      calls.push(given ? 'save' : 'read');
      if (down) throw new Error('no internet');
      if (hangs) return new Promise(() => {});
      if (given) {
        const takes = given.rev === kept.rev || (given.game && given.game.id === kept.game?.id ? given.game.seq > kept.game.seq : given.at > kept.at);
        kept = { ...(takes ? { at: given.at, game: given.game } : { at: kept.at, game: kept.game }), rev: kept.rev + 1, tallies: { ...kept.tallies, [device]: given.tally }, coached: [...new Set([...kept.coached, ...given.coached])] };
      }
      return out(device);
    },
  };
}
type Server = ReturnType<typeof server>;

/** One device: its own storage, and its own copy of the app. */
async function device(id: string, s: Server, store = new Map<string, string>()) {
  const use = () => vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  use();
  vi.resetModules();
  vi.doMock('../src/api.ts', () => ({ ApiError: class extends Error {}, api: async (_path: string, given?: unknown) => s.answer(id, given && structuredClone(given)), onLive: () => () => {} }));
  const progress = await import('../src/table/progress.ts');
  const source = await import('../src/table/source.ts');
  const game = await import('../src/table/kept.ts');
  const tally = await import('../src/table/boards/solitaire-tally.ts');
  const speech = await import('../src/coach/speech.ts');
  const on = async <T>(work: () => T | Promise<T>): Promise<T> => { use(); const r = await work(); await progress.settled(); return r; };
  await on(() => progress.follow(id));
  return {
    store, on, progress, source, game, tally, speech,
    deal: (gameId = 'solitaire', computers = 0) => on(() => source.newSolo({ gameId, computers, level: 'gentle', tone: 'clean', options: {} })),
    /** Makes the first move on offer that isn't a way out. */
    play: () => on(async () => {
      const t = source.soloSource();
      const table = await t.load();
      const game = gameById(table.gameId);
      const move = game.think(game.view((source.savedSolo() as any).state, 0), 'gentle', seededRng(1));
      return t.move(table.seq, move);
    }),
    kept: () => { use(); return source.savedSolo() as any; },
    hears: () => on(() => progress.heard(s.rev)),
  };
}

beforeEach(() => vi.unstubAllGlobals());

describe('a game played alone', () => {
  it('carries on, on the other device, and back again', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    await phone.play();
    const ipad = await device('ipad', s);
    expect(ipad.kept()).toEqual(phone.kept());
    await ipad.play();
    await phone.hears();
    expect(phone.kept().seq).toBe(ipad.kept().seq);
    expect(phone.kept()).toEqual(ipad.kept());
  });
  it('moves on under a table that is open', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal('switch', 1);
    // Past any goes the computer had first, so that both devices start from one place.
    await phone.play();
    const ipad = await device('ipad', s);
    const table = await ipad.on(() => ipad.source.soloSource());
    const first = (await ipad.on(() => table.load())).seq;
    const reload = vi.fn();
    const off = table.listen(() => {}, reload);
    await phone.play();
    await ipad.hears();
    expect(reload).toHaveBeenCalledWith(true);
    expect((await ipad.on(() => table.load())).seq).toBeGreaterThan(first);
    // A tap on what was there before does nothing.
    expect((await ipad.on(() => table.move(first, {}))).stale).toBe(true);
    off();
  });
  it('was already under way before any of this was kept', async () => {
    const s = server();
    const early = await device('phone', s);
    await early.deal('switch', 1);
    const old = early.kept();
    delete old.id;
    const s2 = server();
    const phone = await device('phone', s2, new Map([['snug-solo-game', JSON.stringify(old)]]));
    expect(s2.game).toMatchObject({ seq: old.seq, names: old.names });
    expect(phone.kept().id).toBeTruthy();
    const ipad = await device('ipad', s2);
    expect(ipad.kept()).toEqual(phone.kept());
  });
  it('keeps what was played with no internet, and sends it later', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    s.down = true;
    await phone.play();
    const { seq } = phone.kept();
    expect(s.game.seq).toBeLessThan(seq);
    s.down = false;
    await phone.on(() => phone.progress.look());
    expect(s.game.seq).toBe(seq);
  });
  it('goes on the other device too when it is put away', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    const ipad = await device('ipad', s);
    await ipad.on(() => ipad.source.clearSolo());
    await phone.hears();
    expect(phone.kept()).toBeNull();
  });
  it('stays on the device of somebody who hasn’t joined', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.on(() => phone.progress.follow(null));
    const before = s.calls.length;
    await phone.deal();
    await phone.play();
    expect(s.calls.length).toBe(before);
    expect(phone.kept().seq).toBeGreaterThan(1);
  });
  it('keeps a move made before the server had said who this is', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    // Opened again on slow Wi-Fi, at the table, which shows at once.
    vi.resetModules();
    s.down = true;
    const again = await device('phone', s, phone.store);
    await again.on(() => again.progress.follow(null));
    await again.play();
    const { seq } = again.kept();
    s.down = false;
    await again.on(() => again.progress.follow('phone'));
    expect(again.kept().seq).toBe(seq);
    expect(s.game.seq).toBe(seq);
  });
  it('keeps a move that was on its way when the app was closed', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    s.hangs = true;
    const playing = phone.play();
    await vi.waitFor(() => expect(s.calls.length).toBe(3));
    const { seq } = phone.kept();
    void playing;
    s.hangs = false;
    const again = await device('phone', s, phone.store);
    expect(again.kept().seq).toBe(seq);
    expect(s.game.seq).toBe(seq);
  });
  it('gives way to a different game dealt on the other device, without mixing the two', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    const ipad = await device('ipad', s);
    const table = await ipad.on(() => ipad.source.soloSource());
    const reload = vi.fn();
    table.listen(() => {}, reload);
    await phone.deal('switch', 1);
    await ipad.hears();
    // This table is over. The page opens a new one for the game there is now.
    expect(reload).not.toHaveBeenCalled();
    expect(table.playing()).not.toBe(ipad.kept().id);
    expect((await ipad.on(() => ipad.source.soloSource().load())).gameId).toBe('switch');
  });
  it('is one game on both after each went its own way for as many steps', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    const ipad = await device('ipad', s);
    s.down = true;
    await phone.play();
    await ipad.on(() => { const g = ipad.kept(); return ipad.game.keepSolo({ ...g, seq: g.seq + 1, state: { ...g.state, moveCount: 77 } }); });
    s.down = false;
    await phone.on(() => phone.progress.look());
    await ipad.on(() => ipad.progress.look());
    expect(ipad.kept()).toEqual(phone.kept());
  });
  it('doesn’t keep asking', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    const before = s.calls.length;
    await phone.play();
    await phone.hears();
    expect(s.calls.slice(before)).toEqual(['save']);
  });
});

describe('the tally and the coach', () => {
  const at = (dealId: number, moveCount: number, winner: number | null = null) => ({ dealId, moveCount, winner });
  it('counts a deal once, though it was played on both', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.deal();
    await phone.play();
    const view = () => gameById('solitaire').view(phone.kept().state, 0) as any;
    await phone.on(() => phone.tally.tally(view()));
    const ipad = await device('ipad', s);
    await ipad.on(() => ipad.tally.tally(view()));
    expect(await ipad.on(() => ipad.tally.total(view()))).toEqual({ played: 1, won: 0 });
    await ipad.on(() => ipad.tally.tally(at(999, 1)));
    await phone.hears();
    expect(await phone.on(() => phone.tally.total(view()))).toEqual({ played: 2, won: 0 });
  });
  it('isn’t counted again when a device is cut off and added back', async () => {
    const s = server();
    const ipad = await device('ipad', s);
    await ipad.on(() => ipad.tally.tally(at(5, 1)));
    const again = await device('ipad-again', s, ipad.store);
    expect(await again.on(() => again.tally.total(at(5, 1)))).toEqual({ played: 1, won: 0 });
  });
  it('doesn’t explain the same game on both', async () => {
    const s = server();
    const phone = await device('phone', s);
    await phone.on(() => phone.speech.markCoached('rummy'));
    const ipad = await device('ipad', s);
    expect(await ipad.on(() => ipad.speech.shouldCoach('rummy'))).toBe(false);
    expect(await ipad.on(() => ipad.speech.shouldCoach('switch'))).toBe(true);
  });
});
