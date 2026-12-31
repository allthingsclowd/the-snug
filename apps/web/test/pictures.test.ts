/** The pictures are checked against the rules engine, so a picture can't teach something the game won't do. */
import { describe, expect, it } from 'vitest';
import { GAMES, brag, chaseTheAce, gameById, gin, holdem, isCard, isRed, fullDeck, pontoon, rankOf, rummy, shithead, spoilFive, suitOf, RANKS, SUITS } from '@snug/engine';
import type { Card } from '@snug/engine';
import { HOW } from '../src/coach/rules-text.ts';
import { PICTURES, guide } from '../src/coach/pictures.ts';
import type { Row } from '../src/coach/pictures.ts';

const guideRows = (id: string, view: unknown = null): Row[] => guide(id, view).flatMap((s) => s.rows);
const row = (rows: Row[], says: RegExp): Row => {
  const r = rows.find((x) => says.test(x.says));
  if (!r) throw new Error(`No picture says ${says}`);
  return r;
};
const cards = (r: Row): Card[] => (r.cards ?? []).filter((c): c is Card => c !== 'back');

describe('the pictures', () => {
  it('give every game at least two illustrated steps, one entry for each thing the coach says', () => {
    for (const g of GAMES) {
      expect(PICTURES[g.id]?.length, g.id).toBe(HOW[g.id]!.length);
      expect(PICTURES[g.id]!.filter((rows) => rows.length).length, g.id).toBeGreaterThan(1);
    }
  });
  it('show real cards, none of them twice, and say in words what they show', () => {
    for (const g of GAMES) {
      for (const r of [...PICTURES[g.id]!.flat(), ...guideRows(g.id)]) {
        const shown = cards(r);
        expect(shown.every(isCard), r.says).toBe(true);
        expect(new Set(shown).size, r.says).toBe(shown.length);
        expect(r.says.length).toBeGreaterThan(2);
        for (const c of r.lit ?? []) expect(shown, r.says).toContain(c);
      }
    }
  });
  it('keep to what fits on a small phone in the coach', () => {
    for (const g of GAMES) for (const rows of PICTURES[g.id]!) expect(rows.reduce((n, r) => n + (r.cards?.length ?? 0), 0), JSON.stringify(rows)).toBeLessThanOrEqual(7);
  });
  it('have a quick guide for every game', () => {
    for (const g of GAMES) expect(guide(g.id, null).length, g.id).toBeGreaterThan(0);
  });
  it('do not say the rude name of a game anywhere', () => {
    expect(JSON.stringify([Object.values(PICTURES), GAMES.map((g) => guide(g.id, null))])).not.toMatch(/shit|bastard/i);
  });
});

describe('the pictures agree with the engine', () => {
  it('Twenty-Five and its family: the winner lit is the winner, and the best three are the best three', () => {
    for (const id of ['twenty-five', 'forty-five', 'one-hundred-and-ten']) {
      const best = row(PICTURES[id]!.flat(), /best three/i);
      expect(best.cards).toEqual(['5H', 'JH', 'AH']);
    }
    const trick = row(PICTURES['twenty-five']!.flat(), /wins/i);
    const winner = cards(trick).reduce((a, b) => (spoilFive.beats(b, a, 'H') ? b : a));
    expect(trick.lit).toEqual([winner]);
    const choice = PICTURES['twenty-five']![2]!;
    expect(spoilFive.playable([...cards(choice[1]!), 'KD'], cards(choice[0]!)[0]!, 'H')).toEqual(cards(choice[1]!));
  });
  it('Twenty-Five and its family: the guide is right whatever is trumps', () => {
    for (const id of ['twenty-five', 'forty-five', 'one-hundred-and-ten']) {
      for (const trumps of SUITS) {
        const rows = guideRows(id, { trumps, bonus: 5, target: 45 });
        for (const says of [/even a small one/, /No trump played/]) {
          const r = row(rows, says);
          expect(r.lit, `${trumps}: ${r.says}`).toEqual([cards(r).reduce((a, b) => (spoilFive.beats(b, a, trumps) ? b : a))]);
        }
        expect(cards(row(rows, /No trump played/)).some((c) => spoilFive.isTrump(c, trumps))).toBe(false);
        const may = row(rows, /is led: a/);
        expect(spoilFive.playable([...may.lit!, `K${SUITS.find((s) => s !== trumps && s !== suitOf(may.lit![0]!))!}`], cards(may)[0]!, trumps)).toEqual(may.lit);
        const best = cards(row(rows, /keep these back/));
        const others = fullDeck().filter((c) => spoilFive.isTrump(c, trumps) && !best.includes(c));
        for (const c of others) expect(best.every((b) => spoilFive.beats(b, c, trumps)), c).toBe(true);
        expect(fullDeck().some((c) => spoilFive.beats(c, cards(row(rows, /can’t be beaten/))[0]!, trumps))).toBe(false);
      }
    }
    expect(guide('one-hundred-and-ten', { target: 110, config: { auction: { onlyBidderWins: true } } })[0]!.title).toContain('only a player who wins the bid');
    for (const [r, trumps] of [[row(PICTURES['twenty-five']!.flat(), /^Red/), 'H'], [row(PICTURES['twenty-five']!.flat(), /^Black/), 'H']] as const) {
      expect(spoilFive.beats(cards(r)[0]!, cards(r)[1]!, trumps)).toBe(true);
    }
  });
  it('the guide follows house rules the coach’s fixed words can’t', () => {
    const says = (id: string, view: unknown) => guideRows(id, view).map((r) => r.says).join(' ');
    expect(says('rummy', { config: { ownFirst: true } })).toContain('some of your own');
    expect(says('rummy', { config: { aces: 'both' } })).toContain('Aces are fifteen');
    expect(says('chase-the-ace', { dealerKing: 'life' })).toContain('the dealer loses a life');
    expect(says('chase-the-ace', { dealerKing: 'keep' })).not.toContain('the dealer loses a life');
    expect(says('switch', { config: { players: 2, jacks: 'turn' } })).not.toContain('other way');
  });
  it('Texas Hold’em: all ten hands, each called what the engine calls it, best first', () => {
    const rows = guideRows('texas-holdem').filter((r) => r.cards?.length === 5);
    expect(rows).toHaveLength(10);
    const scores = rows.map((r) => holdem.score(cards(r)));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(scores.map(holdem.kindOf)).toEqual([8, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(holdem.handName(scores[0]!)).toBe('a royal flush');
    // What is lit is what makes the hand; the rest are only there to make five.
    for (const [i, lit] of [[2, 4], [6, 3], [7, 4], [8, 2], [9, 1]] as const) expect(rows[i]!.lit, rows[i]!.says).toHaveLength(lit);
  });
  it('Pontoon: pontoons, five card tricks and busts are what they say', () => {
    for (const r of [...PICTURES['pontoon']!.flat(), ...guideRows('pontoon')]) {
      const t = pontoon.total(cards(r));
      if (/^pontoon/i.test(r.says)) expect(pontoon.isPontoon(cards(r))).toBe(true);
      if (/^five card trick/i.test(r.says)) { expect(cards(r)).toHaveLength(5); expect(t).toBeLessThanOrEqual(21); }
      if (/: bust|is bust/i.test(r.says)) expect(t).toBeGreaterThan(21);
      if (/^twenty-one/i.test(r.says)) expect([t, pontoon.isPontoon(cards(r))]).toEqual([21, false]);
    }
    expect(JSON.stringify(guide('pontoon', { config: { stickOn: 16 } }))).toContain('sixteen');
  });
  it('the rummies: sets are sets, runs are runs, and what is left over adds up', () => {
    for (const id of ['gin-rummy', 'rummy']) {
      const rows = [...PICTURES[id]!.flat(), ...guideRows(id)];
      for (const r of rows) {
        if (/^a set/i.test(r.says)) expect(rummy.kindOf(rummy.meldsIn(cards(r))[0]!)).toBe('set');
        if (/^a run/i.test(r.says)) expect(rummy.kindOf(rummy.meldsIn(cards(r))[0]!)).toBe('run');
        if (/joins/.test(r.says)) expect(rummy.extend(cards(r).filter((c) => !r.lit!.includes(c)), r.lit![0]!)).not.toBeNull();
      }
    }
    const knock = row(guideRows('gin-rummy'), /you may knock/i);
    expect(rummy.arrange(cards(knock)).points).toBe(9);
    expect(9).toBeLessThanOrEqual(gin.KNOCK);
  });
  it('Shithead: a tick goes on the pile and a cross doesn’t, and the special cards follow the house rules', () => {
    const plain = { players: 2, sevensLow: false, eightsClear: false };
    for (const r of PICTURES.shithead!.flat().filter((x) => x.ok !== undefined)) {
      const [under, played] = cards(r);
      expect(shithead.fits(rankOf(played!), [under!], plain), r.says).toBe(r.ok);
    }
    const ranks = (config: object) => guideRows('shithead', { config }).flatMap(cards).map(rankOf);
    expect(ranks(plain)).not.toContain('7');
    expect(ranks({ ...plain, sevensLow: true })).toContain('7');
    expect(ranks(plain)).not.toContain('8');
    expect(ranks({ ...plain, eightsClear: true })).toContain('8');
  });
  it('Switch: jacks say what they do in this group', () => {
    expect(row(guideRows('switch', { config: { jacks: 'turn', several: true, trickFinish: true } }), /other way/).cards).toHaveLength(1);
    expect(row(guideRows('switch', { config: { jacks: 'black', several: true, trickFinish: true } }), /five/).cards!.every((c) => c === 'back' || !isRed(suitOf(c)))).toBe(true);
  });
  it('Solitaire: down in turns of colour, home in one suit', () => {
    for (const r of PICTURES.solitaire!.flat().filter((x) => x.ok !== undefined)) {
      const [under, over] = cards(r) as [Card, Card];
      const goes = isRed(suitOf(under)) !== isRed(suitOf(over)) && RANKS.indexOf(rankOf(under)) === RANKS.indexOf(rankOf(over)) + 1;
      expect(goes, r.says).toBe(r.ok);
    }
  });
  it('Chase the Ace: kings down to aces, and the lowest is the one that loses', () => {
    const high = (c: Card) => RANKS.indexOf(rankOf(c));
    const order = cards(row(guideRows('chase-the-ace'), /best/i));
    expect(order.map(high)).toEqual([...order.map(high)].sort((a, b) => b - a));
    const round = row(PICTURES['chase-the-ace']!.flat(), /loses/i);
    expect(round.lit).toEqual([cards(round).reduce((a, b) => (high(b) < high(a) ? b : a))]);
    expect(chaseTheAce.chaseTheAce.id).toBe(gameById('chase-the-ace').id);
  });
  it('Bastard Brag: the hands are in order, each is what it says, and the worst is the one that loses', () => {
    const rows = guideRows('bastard-brag').filter((r) => r.cards?.length === 3 && /^(Three of a kind|A running|A run|A flush|A pair|High card)/.test(r.says));
    expect(rows).toHaveLength(6);
    const scores = rows.map((r) => brag.score(cards(r)));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(rows.map((r) => brag.kindOf(cards(r)))).toEqual(['three', 'running-flush', 'run', 'flush', 'pair', 'high']);
    expect(HOW['bastard-brag']!.join(' ')).toMatch(/tie for worst.* unless/);
    expect(row(guideRows('bastard-brag'), /tie for worst/).says).toMatch(/unless/);
    // The first of them is the best there is, as the guide says.
    expect(brag.handName(cards(rows[0]!))).toBe('three threes');
  });
  it('Go Fish and Old Maid: books are four alike and pairs are two', () => {
    const book = row(guideRows('go-fish'), /book/i);
    expect(new Set(cards(book).map(rankOf)).size).toBe(1);
    expect(cards(book)).toHaveLength(4);
    for (const r of guideRows('old-maid').filter((x) => /^a pair/i.test(x.says))) expect(new Set(cards(r).map(rankOf)).size).toBe(1);
  });
});
