/** Every rule here is from https://www.pagat.com/spoil5/25.html. The engine decides; whyNot only explains. */
import { describe, expect, it } from 'vitest';
import { whyNot, whyTrick, whyTrickShort } from '../src/index.ts';
import { midTrick, names, turnUpConfig, view } from './helpers.ts';

const three = turnUpConfig(3);
/** Pat (seat 1) has led `led`; it's Dave's (seat 2) go with `hand`. Spades are trumps. */
const daveFacing = (led: string, hand: string) =>
  view(midTrick(three, ['10H 8D 7D 6D 4D', '8C', hand], { trick: [{ seat: 1, card: led as never }], turn: 2 }), 2);

describe('whyNot: following a led trump', () => {
  it('makes you play a trump when a trump is led', () => {
    const v = daveFacing('7S', '3S KD 2C 9H QC');
    expect(whyNot(v, '3S')).toBeNull();
    expect(whyNot(v, 'KD')).toMatch(/A trump was led \(the seven of spades\), so you must play a trump/);
  });
  it('lets you hold back the five or the ace of hearts when a lower trump is led (reneging)', () => {
    const v = daveFacing('7S', '5S AH KD 2C 9H');
    for (const card of ['5S', 'AH', 'KD', '2C', '9H'] as const) expect(whyNot(v, card), card).toBeNull();
  });
  it('lets you hold back the jack when a lower trump is led', () => {
    const v = daveFacing('KS', 'JS KD 2C 9H QC');
    expect(whyNot(v, 'KD')).toBeNull();
  });
  it("won't let you hold back the jack when the five is led", () => {
    const v = daveFacing('5S', 'JS KD 2C 9H QC');
    expect(whyNot(v, 'JS')).toBeNull();
    expect(whyNot(v, 'KD')).toMatch(/hold back the jack of spades when a lower trump is led/);
  });
  it('explains that only the top three may be held back', () => {
    const v = daveFacing('7S', '5S 3S KD 2C 9H');
    expect(whyNot(v, '5S')).toBeNull();
    expect(whyNot(v, 'KD')).toMatch(/hold back the five, the jack or the ace of hearts, but not your other trumps/);
  });
});

describe('whyNot: following suit', () => {
  it('makes you follow suit or trump', () => {
    const v = daveFacing('QD', '2D 3S KC 9H QC');
    expect(whyNot(v, '2D')).toBeNull();
    expect(whyNot(v, '3S')).toBeNull();
    expect(whyNot(v, 'KC')).toBe('Diamonds were led and you have a diamond, so you must play a diamond or a trump.');
  });
  it('lets you play anything when you have none of the suit led', () => {
    const v = daveFacing('QD', 'KC 9H QC 2C 3C');
    for (const card of ['KC', '9H', 'QC'] as const) expect(whyNot(v, card)).toBeNull();
  });
  it("doesn't count the ace of hearts as a heart", () => {
    const v = daveFacing('KH', 'AH 2C 3C 4C 6C');
    expect(whyNot(v, '2C')).toBeNull();
  });
  it('points out the ace of hearts when hearts are led', () => {
    const v = daveFacing('KH', 'AH 2H 3C 4C 6C');
    expect(whyNot(v, '3C')).toMatch(/must play a heart or a trump\. \(The ace of hearts is a trump, not a heart\.\)/);
  });
});

describe('whyNot: other reasons', () => {
  const state = midTrick(three, ['2H 3H 4H 6H 7H', '8H 9H', 'KC 9D QC 2C 3C'], { trick: [{ seat: 1, card: 'QD' }], turn: 2 });
  it('tells an onlooker they have no cards', () => {
    expect(whyNot(view(state, null), 'KC')).toMatch(/watching/);
  });
  it('says when the card is not yours', () => {
    expect(whyNot(view(state, 2), 'AS')).toMatch(/isn't in your hand/);
  });
  it('says when it is not your turn', () => {
    expect(whyNot(view(state, 0), '2H')).toBe("It isn't your turn yet.");
  });
  it('says when the bidding is still going', () => {
    const v = view(state, 2);
    expect(whyNot({ ...v, phase: 'bid', you: { ...v.you!, moves: [] } }, 'KC')).toMatch(/bidding/);
  });
  it('asks the holder of the ace to answer first under the "you must say" rule', () => {
    const s = midTrick(turnUpConfig(3, { sayAce: true }), ['2H 3H 4H 6H 7H', 'AS 9D QC 2C 3C', '8H'], { turnUp: '9S' });
    expect(whyNot(view(s, 1), '9D')).toMatch(/rob the turned-up card/);
  });
  it('asks the dealer to answer first when the ace itself is turned up', () => {
    const s = { ...midTrick(turnUpConfig(3, { sayAce: true }), ['2H 3H 4H 6H 7H', 'KS 9D QC 2C 3C', '8H'], { turnUp: 'AS' }), dealer: 1 };
    expect(whyNot(view(s, 1), '9D')).toBe('You dealt and turned up the ace of trumps, so first say whether you will take it or leave it there.');
  });
});

describe('whyTrick', () => {
  const trick = (text: string, winner: number) => ({
    plays: text.split(' ').map((card, seat) => ({ seat, card: card as never })), winner,
  });
  it('names the place of a top trump', () => {
    expect(whyTrick(trick('7S JS 2D', 1), 'S', names)).toBe("The jack of spades won: it's the second-best trump. The trick goes to Pat.");
    expect(whyTrick(trick('5S JS 2D', 0), 'S', names)).toMatch(/^The five of spades won: it's the best trump\./);
    expect(whyTrick(trick('KH AH 2D', 1), 'S', names)).toMatch(/^The ace of hearts won: it's always a trump, and the third-best\./);
    expect(whyTrick(trick('KH AH 2D', 1), 'H', names)).toMatch(/third-best trump/);
    expect(whyTrick(trick('KH 2D QH', 0), 'H', names)).toMatch(/fourth-best trump/);
  });
  it('explains a lone trump', () => {
    expect(whyTrick(trick('KD 2S QD', 1), 'S', names)).toMatch(/only trump, and any trump beats every other suit\. The trick goes to Pat\./);
  });
  it('explains black numbered cards', () => {
    expect(whyTrick(trick('9S 2S 10S', 1), 'S', names)).toMatch(/best trump played\. In black suits the lower numbers win/);
  });
  it('says it in a few words for the bubble', () => {
    const short = (text: string, winner: number, trumps: 'S' | 'H' | 'C') => whyTrickShort(trick(text, winner), trumps);
    expect(short('5C 4C', 1, 'H')).toBe('In clubs and spades, the lower number wins.');
    expect(short('9S 2S 10S', 1, 'S')).toBe('In clubs and spades, the lower number wins.');
    expect(short('4C 5C', 1, 'C')).toBe("It's the best trump.");
    expect(short('KD 2S', 1, 'S')).toBe('Any trump beats the other suits.');
    expect(short('QD KD 2C', 1, 'S')).toBe('The best diamond, and no trumps played.');
    expect(short('4C KD', 0, 'S')).toBe('Nobody else played a club or a trump.');
    expect(short('AD 2D', 1, 'S')).toBe('The ace of diamonds is the lowest diamond.');
  });
  it('explains a plain suit win', () => {
    expect(whyTrick(trick('QD KD 2C', 1), 'S', names)).toMatch(/nobody played a trump, and it was the best of the diamonds, the suit that was led/);
    expect(whyTrick(trick('AD 2D 3C', 1), 'S', names)).toMatch(/ace of diamonds is the lowest diamond/);
  });
});
