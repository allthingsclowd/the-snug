/** Every rule here is from https://www.pagat.com/spoil5/25.html unless it says otherwise. */
import { describe, expect, it } from 'vitest';
import { IllegalMove, spoilFive, seededRng } from '../src/index.ts';
import type { Suit } from '../src/index.ts';
import { auctionConfig, cards, laidOut, turnUpConfig } from './helpers.ts';

const { beats, inOrder, isTrump, playable, twentyFive, fortyFive, oneHundredAndTen } = spoilFive;
type State = spoilFive.State;
type Move = spoilFive.Move;

/** Plays a list of "seat card" moves such as "1:QD 2:KD". */
function run(state: State, script: string): State {
  for (const step of script.trim().split(/\s+/)) {
    const [seat, card] = step.split(':');
    state = twentyFive.play(state, Number(seat), { t: 'play', card }).state;
  }
  return state;
}
const does = (state: State, seat: number, move: Move) => oneHundredAndTen.play(state, seat, move);
const allowed = (state: State, seat: number) =>
  twentyFive.moves(state, seat).filter((m) => m.t === 'play').map((m) => m.card).sort();

describe('what beats what', () => {
  const order: [string, Suit, string][] = [
    ['hearts are trumps', 'H', '5H JH AH KH QH 10H 9H 8H 7H 6H 4H 3H 2H'],
    ['diamonds are trumps', 'D', '5D JD AH AD KD QD 10D 9D 8D 7D 6D 4D 3D 2D'],
    ['clubs are trumps', 'C', '5C JC AH AC KC QC 2C 3C 4C 6C 7C 8C 9C 10C'],
    ['spades are trumps', 'S', '5S JS AH AS KS QS 2S 3S 4S 6S 7S 8S 9S 10S'],
  ];
  it.each(order)('%s', (_, trumps, text) => {
    const best = cards(text);
    expect(inOrder([...best].reverse(), trumps)).toEqual(best);
    for (let i = 1; i < best.length; i++) expect(beats(best[i - 1]!, best[i]!, trumps), `${best[i - 1]} beats ${best[i]}`).toBe(true);
  });

  const plain: [string, Suit, string][] = [
    ['plain hearts', 'S', 'KH QH JH 10H 9H 8H 7H 6H 5H 4H 3H 2H'],
    ['plain diamonds', 'S', 'KD QD JD 10D 9D 8D 7D 6D 5D 4D 3D 2D AD'],
    ['plain clubs', 'H', 'KC QC JC AC 2C 3C 4C 5C 6C 7C 8C 9C 10C'],
    ['plain spades', 'H', 'KS QS JS AS 2S 3S 4S 5S 6S 7S 8S 9S 10S'],
  ];
  it.each(plain)('%s', (_, trumps, text) => {
    const best = cards(text);
    for (let i = 1; i < best.length; i++) expect(beats(best[i - 1]!, best[i]!, trumps), `${best[i - 1]} beats ${best[i]}`).toBe(true);
  });

  it('counts the ace of hearts as a trump, never as a heart', () => {
    expect(isTrump('AH', 'C')).toBe(true);
    expect(beats('AH', 'KH', 'C')).toBe(true);
    expect(beats('KH', 'AH', 'C')).toBe(false);
  });
  it('lets the lowest trump beat any plain card, and a plain card of another suit beat nothing', () => {
    expect(beats('10S', 'KD', 'S')).toBe(true);
    expect(beats('KC', '2D', 'S')).toBe(false);
  });
});

describe('what you may play', () => {
  it("holds back the five and the ace of hearts when the seven of trumps is led (pagat's first example)", () => {
    const hand = cards('5S AH KD 2C 9H');
    expect(playable(hand, '7S', 'S')).toEqual(hand);
  });
  it("must play a trump when one of them can't be held back (second example)", () => {
    expect(playable(cards('5S AS KD 2C 9H'), '7S', 'S').sort()).toEqual(cards('5S AS').sort());
  });
  it('must play the ace of hearts when the jack is led (third example)', () => {
    expect(playable(cards('AH KD 2C 9H 3C'), 'JS', 'S')).toEqual(['AH']);
  });
  it('goes by the card led, not by a better trump played since (fourth example)', () => {
    let s = laidOut(turnUpConfig(3), ['7S 2D 3D 4D 6D', '5S 2C 3C 4C 6C', 'AH KD QD JD 10D'], { trumps: 'S', dealer: 2 });
    s = run(s, '0:7S 1:5S');
    expect(allowed(s, 2)).toEqual(cards('AH KD QD JD 10D').sort());
  });
  it('makes you follow a plain suit or trump it', () => {
    expect(playable(cards('3D KC 9C 2S AH'), '7C', 'S').sort()).toEqual(cards('KC 9C 2S AH').sort());
  });
  it("lets you play anything when you can't follow a plain suit", () => {
    const hand = cards('3D KH 9D 2S AH');
    expect(playable(hand, '7C', 'S')).toEqual(hand);
  });
  it("doesn't count the ace of hearts as following hearts", () => {
    const hand = cards('AH KC 9D 2C 3D');
    expect(playable(hand, 'KH', 'S')).toEqual(hand);
  });
  it('lets nobody hold back the five by leading it, and lets the leader play anything', () => {
    expect(playable(cards('JS AH KD 2C 9H'), '5S', 'S').sort()).toEqual(cards('JS AH').sort());
    expect(playable(cards('JS AH KD'), null, 'S')).toEqual(cards('JS AH KD'));
  });
});

describe("pagat's example hand of Twenty-Five", () => {
  // A deals and turns up the two of spades. B, on A's left, holds the ace of trumps.
  const start = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', 'AS QS 2D QD 6H', '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: '2S' });

  it('plays through to 5, 10 and 10', () => {
    const robbed = twentyFive.play(start, 1, { t: 'rob', discard: '2D' });
    expect(robbed.events).toEqual([{ t: 'rob', seat: 1, card: '2S' }]);
    let s = robbed.state;
    s = run(s, '1:QD 2:KD 0:3S');
    expect(s.trickWinner).toBe(0);
    s = run(s, '0:2C 1:QS 2:5C');
    expect(s.trickWinner).toBe(1);
    // C may hold back the five when the ace of trumps is led.
    expect(allowed(run(s, '1:AS'), 2)).toEqual(cards('5S 8D 10H').sort());
    s = run(s, '1:AS 2:8D 0:10C');
    s = run(s, '1:2S 2:5S 0:JC');
    expect(s.trickWinner).toBe(2);
    s = run(s, '2:10H 0:JD 1:6H');
    expect(s.trickWinner).toBe(2);
    expect(s.scores).toEqual([5, 10, 10]);
    expect(s.phase).toBe('dealt');
    expect(twentyFive.toAct(s)).toEqual([]);
    const next = twentyFive.dealerActs(s, seededRng(1)).state;
    expect(next.dealer).toBe(1);
    expect(next.scores).toEqual([5, 10, 10]);
  });
});

describe('robbing', () => {
  const hands = ['3S JD 2C 10C JC', 'AS QS 2D QD 6H', '5S 8D KD 5C 10H'];
  const start = laidOut(turnUpConfig(3), hands, { trumps: 'S', turnUp: '2S' });
  const robs = (s: State, seat: number) => twentyFive.moves(s, seat).filter((m) => m.t === 'rob').length;

  it('is offered with any discard, beside the ordinary plays', () => {
    expect(robs(start, 1)).toBe(5);
    expect(allowed(start, 1)).toHaveLength(5);
  });
  it('is lost once you have played a card', () => {
    const s = run(start, '1:QD 2:KD 0:3S 0:2C');
    expect(robs(s, 1)).toBe(0);
  });
  it('says nothing when the chance is let go', () => {
    const { events } = twentyFive.play(start, 1, { t: 'play', card: 'QD' });
    expect(events).toEqual([{ t: 'play', seat: 1, card: 'QD', lead: true }]);
  });
  it('is for the dealer when the ace itself is turned up', () => {
    const s = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', '7S QS 2D QD 6H', '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: 'AS' });
    expect(robs(s, 1)).toBe(0);
    expect(robs(run(s, '1:QD 2:KD'), 0)).toBe(5);
  });
  it("doesn't come from the ace of hearts unless hearts are trumps", () => {
    const s = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', 'AH QS 2D QD 6H', '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: '2S' });
    expect(robs(s, 1)).toBe(0);
  });
  it('under "you must say", has to be answered first, and the answer is public', () => {
    const s = laidOut(turnUpConfig(3, { sayAce: true }), hands, { trumps: 'S', turnUp: '2S' });
    expect(allowed(s, 1)).toEqual([]);
    const kept = twentyFive.play(s, 1, { t: 'keep' });
    expect(kept.events).toEqual([{ t: 'kept', seat: 1, card: '2S' }]);
    expect(allowed(kept.state, 1)).toHaveLength(5);
  });
});

describe('the end of Twenty-Five', () => {
  it('stops the moment somebody has 25, even with cards left', () => {
    const s = laidOut(turnUpConfig(2), ['2C 3C 4C 6C 7C', '5S JS KD QD JD'], { trumps: 'S', scores: [20, 20] });
    const end = run(s, '1:5S 0:2C');
    expect(end.phase).toBe('over');
    expect(end.winner).toBe(1);
    expect(end.scores).toEqual([20, 25]);
    expect(end.hands[1]).toHaveLength(4);
  });
  it('adds partners together', () => {
    const s = laidOut(turnUpConfig(4, { sides: 2 }), ['2C 3C 4C 6C 7C', '5S JS KD QD JD', '8C 9C 10C 2D 3D', '4D 6D 7D 8D 9D'],
      { trumps: 'S', scores: [20, 15], dealer: 0 });
    const one = run(s, '1:5S 2:8C 3:4D 0:2C');
    expect(one.scores).toEqual([20, 15]);
    const two = run(one, '1:KD 2:2D 3:6D 0:3C');
    expect(two.phase).toBe('over');
    expect(twentyFive.view(two, 3).sides[two.winner!]).toEqual([1, 3]);
  });
});

describe('the best trump in Forty-Five', () => {
  const config = turnUpConfig(2, { target: 45, bonus: 5 });
  it("doesn't end early while a better trump could still be out there", () => {
    // Seat 1 has 35. The jack wins a trick (40), and would be worth 45 if nobody holds the five.
    const s = laidOut(config, ['2C 3C 4C 6C 7C', 'JS QD KD JD 10D'], { trumps: 'S', turnUp: '9S', scores: [0, 35] });
    const one = run(s, '1:JS 0:2C');
    expect(one.phase).toBe('play');
    const two = run(one, '1:KD 0:3C');
    // 45 on tricks alone now, so there's nothing left to argue about.
    expect(two.phase).toBe('over');
    expect(two.winner).toBe(1);
  });
  it('ends at once when the five itself takes them home', () => {
    const s = laidOut(config, ['2C 3C 4C 6C 7C', '5S QD KD JD 10D'], { trumps: 'S', turnUp: '9S', scores: [0, 35] });
    const end = run(s, '1:5S 0:2C');
    expect(end.phase).toBe('over');
    expect(end.scores).toEqual([0, 45]);
    expect(end.lastDeal!.best).toEqual({ seat: 1, card: '5S' });
  });
  it('counts the bonus from the trick the card was played in, to settle who got there first', () => {
    // Seat 1 wins with the jack (35 + 5, and 5 more if it is the best trump). Then seat 0 takes the next trick to reach 45.
    const s = laidOut(config, ['KH 2C 3C 4C 6C', 'JS 2H 3H 4H 6H'], { trumps: 'S', turnUp: '9S', scores: [40, 35] });
    const one = run(s, '1:JS 0:2C');
    const two = run(one, '1:2H 0:KH');
    expect(two.phase, 'the five might still be in a hand').toBe('play');
    const end = run(two, '0:3C 1:3H 0:4C 1:4H 0:6C 1:6H');
    expect(end.phase).toBe('over');
    expect(end.winner, 'the jack was the best trump, so seat 1 was home first').toBe(1);
  });
  it('gives nobody the bonus when no trump was played', () => {
    const s = laidOut(config, ['2C 3C 4C 6C 7C', '2D QD KD JD 10D'], { trumps: 'S', turnUp: '9S' });
    const end = run(s, '1:2D 0:2C 1:QD 0:3C 1:KD 0:4C 1:JD 0:6C 1:10D 0:7C');
    expect(end.scores).toEqual([0, 25]);
    expect(end.lastDeal!.best).toBeNull();
    expect(end.lastDeal!.jink).toBe(1);
    expect(end.phase).toBe('dealt');
  });
  it('lets all five tricks win outright under that house rule', () => {
    const s = laidOut({ ...config, jinkWins: true }, ['2C 3C 4C 6C 7C', '2D QD KD JD 10D'], { trumps: 'S', turnUp: '9S' });
    const end = twentyFive.play(run(s, '1:2D 0:2C 1:QD 0:3C 1:KD 0:4C 1:JD 0:6C 1:10D'), 0, { t: 'play', card: '7C' });
    expect(end.state.winner).toBe(1);
    expect(end.events.at(-1)).toEqual({ t: 'over', side: 1, seats: [1], how: 'jink' });
  });
});

describe('bidding in One Hundred and Ten', () => {
  const hands = ['2C 3C 4C 6C 7C', '5S JS KD QD JD', '8C 9C 10C 2D 3D'];
  const kitty = cards('AS KS QS 4H 6H');
  const deal = (over: Parameters<typeof auctionConfig>[1] = {}) => laidOut(auctionConfig(3, over), hands, { kitty });
  const said = (s: State, seat: number) => oneHundredAndTen.moves(s, seat).map((m) => (m.t === 'bid' || m.t === 'take' ? `${m.t} ${m.amount}` : m.t));

  it('starts on the dealer\'s left, and each bid must be higher', () => {
    const s = deal();
    expect(oneHundredAndTen.toAct(s)).toEqual([1]);
    expect(said(s, 1)).toEqual(['bid 10', 'bid 15', 'bid 20', 'bid 25', 'bid 60', 'pass']);
    expect(said(does(s, 1, { t: 'bid', amount: 15 }).state, 2)).toEqual(['bid 20', 'bid 25', 'bid 60', 'pass']);
  });
  it('lets only the dealer match the top bid, and then that bidder go higher', () => {
    let s = does(deal(), 1, { t: 'bid', amount: 15 }).state;
    s = does(s, 2, { t: 'pass' }).state;
    expect(said(s, 0)).toEqual(['take 15', 'bid 20', 'bid 25', 'bid 60', 'pass']);
    s = does(s, 0, { t: 'take', amount: 15 }).state;
    expect(oneHundredAndTen.toAct(s)).toEqual([1]);
    expect(said(s, 1)).toEqual(['bid 20', 'bid 25', 'bid 60', 'pass']);
    s = does(s, 1, { t: 'bid', amount: 20 }).state;
    s = does(s, 0, { t: 'take', amount: 20 }).state;
    const end = does(s, 1, { t: 'pass' });
    expect(end.events).toEqual([{ t: 'pass', seat: 1 }, { t: 'won-bid', seat: 0, amount: 20 }]);
    expect(end.state.phase).toBe('kitty');
  });
  it('shuts everyone else out when the dealer goes higher', () => {
    let s = does(deal(), 1, { t: 'bid', amount: 15 }).state;
    s = does(s, 2, { t: 'pass' }).state;
    expect(does(s, 0, { t: 'bid', amount: 20 }).events.at(-1)).toEqual({ t: 'won-bid', seat: 0, amount: 20 });
  });
  it('goes straight to the dealer after 60', () => {
    const s = does(deal(), 1, { t: 'bid', amount: 60 }).state;
    expect(oneHundredAndTen.toAct(s)).toEqual([0]);
    expect(said(s, 0)).toEqual(['take 60', 'pass']);
    expect(does(s, 0, { t: 'take', amount: 60 }).events.at(-1)).toEqual({ t: 'won-bid', seat: 0, amount: 60 });
  });
  it('passes the deal on when everyone passes', () => {
    let s = does(deal(), 1, { t: 'pass' }).state;
    s = does(s, 2, { t: 'pass' }).state;
    const end = does(s, 0, { t: 'pass' });
    expect(end.events.at(-1)).toEqual({ t: 'all-passed' });
    expect(oneHundredAndTen.dealerActs(end.state, seededRng(2)).state.dealer).toBe(1);
  });
  it('can make the dealer bid instead', () => {
    let s = does(deal({ dealerMustBid: true }), 1, { t: 'pass' }).state;
    s = does(s, 2, { t: 'pass' }).state;
    expect(said(s, 0)).not.toContain('pass');
  });
  it('gives the bidder five more cards, takes five back, then asks for trumps', () => {
    let s = does(deal(), 1, { t: 'bid', amount: 25 }).state;
    s = does(s, 2, { t: 'pass' }).state;
    s = does(s, 0, { t: 'pass' }).state;
    expect(s.hands[1]).toHaveLength(10);
    expect(() => does(s, 1, { t: 'throw', cards: cards('KD QD JD 4H') })).toThrow(IllegalMove);
    expect(() => does(s, 1, { t: 'throw', cards: cards('KD KD QD JD 4H') })).toThrow(IllegalMove);
    expect(() => does(s, 1, { t: 'throw', cards: cards('KD QD JD 4H 2C') })).toThrow(IllegalMove);
    const threw = does(s, 1, { t: 'throw', cards: cards('KD QD JD 4H 6H') });
    expect(JSON.stringify(threw.events), 'nobody learns which cards went').toBe('[{"t":"threw","seat":1,"count":5}]');
    const named = does(threw.state, 1, { t: 'trumps', suit: 'S' });
    expect(oneHundredAndTen.toAct(named.state), "the player on the dealer's left leads").toEqual([1]);
    expect(named.state.phase).toBe('play');
  });
  it('can name trumps before the spare cards, and change who leads', () => {
    let s = does(deal({ trumpsFirst: true, lead: 'bidder' }), 1, { t: 'bid', amount: 25 }).state;
    s = does(s, 2, { t: 'pass' }).state;
    s = does(s, 0, { t: 'pass' }).state;
    expect(s.hands[1]).toHaveLength(5);
    s = does(s, 1, { t: 'trumps', suit: 'S' }).state;
    expect(s.hands[1]).toHaveLength(10);
    s = does(s, 1, { t: 'throw', cards: cards('KD QD JD 4H 6H') }).state;
    expect(oneHundredAndTen.toAct(s)).toEqual([2]);
  });
});

describe('scoring One Hundred and Ten', () => {
  // Seat 1 holds everything good and wins every trick, best trump included: 30 points.
  const strong = ['2C 3C 4C 6C 7C', '5S JS AS KS QS', '8C 9C 10C 2D 3D'];
  const sweep = '1:5S 2:8C 0:2C 1:JS 2:9C 0:3C 1:AS 2:10C 0:4C 1:KS 2:2D 0:6C 1:QS 2:3D 0:7C';
  const playing = (amount: spoilFive.Bid, config = auctionConfig(3), scores = [0, 0, 0], hands = strong) =>
    laidOut(config, hands, { phase: 'play', trumps: 'S', high: { seat: 1, amount }, scores });

  it('gives a bidder who makes it everything they won', () => {
    expect(run(playing(15), sweep).scores).toEqual([0, 30, 0]);
  });
  it('gives only the bid under that house rule', () => {
    expect(run(playing(15, auctionConfig(3, { capAtBid: true })), sweep).scores).toEqual([0, 15, 0]);
  });
  it('gives 60 for a made 60', () => {
    expect(run(playing(60), sweep).scores).toEqual([0, 60, 0]);
  });
  it('takes the bid away when it fails, even below nothing, and the others keep theirs', () => {
    const s = playing(25, auctionConfig(3), [0, 0, 0], ['5S 3C 4C 6C 7C', 'JS AS 2H 3H 4H', '8C KH QH JH 10H']);
    const end = run(s, '1:JS 2:8C 0:3C 1:AS 2:10H 0:5S 0:4C 1:2H 2:JH 0:6C 1:3H 2:QH 0:7C 1:4H 2:KH');
    // Seat 1 won one trick. Seat 0 won four, and the five of trumps with them.
    expect(end.scores).toEqual([25, -25, 0]);
    expect(end.lastDeal!.bid).toEqual({ seat: 1, amount: 25, made: false });
  });
  it("lets another player go out during someone's bid, if they got there first (pagat's example)", () => {
    // A (seat 0) has 100 and bids 20. B (seat 1) has 100 and wins the first trick with the jack: 5 + 5 = 110.
    const s = laidOut(auctionConfig(2), ['AS KS QS 2S 3S', 'JS 2D 3D 4D 6D'],
      { phase: 'play', trumps: 'S', dealer: 0, high: { seat: 0, amount: 20 }, scores: [100, 100] });
    const end = run(s, '1:JS 0:3S 1:2D 0:AS 0:KS 1:3D 0:QS 1:4D 0:2S 1:6D');
    expect(end.phase).toBe('over');
    expect(end.winner).toBe(1);
    expect(end.scores).toEqual([120, 110]);
  });
  it('plays the hand out before deciding', () => {
    const s = playing(15, auctionConfig(3), [0, 105, 0]);
    const part = run(s, '1:5S 2:8C 0:2C');
    expect(part.phase).toBe('play');
    expect(run(s, sweep).winner).toBe(1);
  });
  it('can let only the bidder go out', () => {
    const config = auctionConfig(3, { onlyBidderWins: true });
    const s = playing(10, config, [105, 0, 0], ['5S 3C 4C 6C 7C', 'JS AS 2H 3H 4H', '8C KH QH JH 10H']);
    const end = run(s, '1:JS 2:8C 0:3C 1:AS 2:10H 0:5S 0:4C 1:2H 2:JH 0:6C 1:3H 2:QH 0:7C 1:4H 2:KH');
    expect(end.scores[0]).toBeGreaterThanOrEqual(110);
    expect(end.phase).toBe('dealt');
  });
});

describe('refusing nonsense', () => {
  const s = laidOut(turnUpConfig(3), ['3S JD 2C 10C JC', 'AS QS 2D QD 6H', '5S 8D KD 5C 10H'], { trumps: 'S', turnUp: '2S' });
  it.each([
    [0, { t: 'play', card: '3S' }], [1, { t: 'play', card: '5S' }], [1, { t: 'play', card: 'nonsense' }], [1, { t: 'bid', amount: 20 }],
    [1, { t: 'rob', discard: '5S' }], [1, null], [1, 'play'], [1, {}], [1, []], [1, { t: 'play' }], [7, { t: 'play', card: 'AS' }],
  ])('seat %s: %j', (seat, move) => {
    expect(() => twentyFive.play(s, seat, move)).toThrow(IllegalMove);
  });
  it('never changes the state it was given', () => {
    const before = JSON.stringify(s);
    twentyFive.play(s, 1, { t: 'rob', discard: '2D' });
    twentyFive.play(s, 1, { t: 'play', card: 'QD' });
    expect(JSON.stringify(s)).toBe(before);
  });
  it('only starts with a sensible number of players', () => {
    for (const players of [0, 1, 11, 2.5, NaN]) expect(() => fortyFive.start({ players, options: {} }, seededRng(1))).toThrow();
    expect(() => oneHundredAndTen.start({ players: 10, options: {} }, seededRng(1))).toThrow();
  });
});
