import { fullDeck, spoilFive } from '../src/index.ts';
import type { Card } from '../src/index.ts';

type State = spoilFive.State;
type Config = spoilFive.Config;

export const turnUpConfig = (players: number, over: Partial<Config> = {}): Config => ({
  players, sides: players, target: 25, bonus: 0, jinkWins: false, sayAce: false, auction: null, ...over,
});
export const auctionConfig = (players: number, over: Partial<NonNullable<Config['auction']>> = {}, config: Partial<Config> = {}): Config => ({
  players, sides: players, target: 110, bonus: 5, jinkWins: false, sayAce: false,
  auction: { bids: [10, 15, 20, 25, 60], lead: 'dealer', trumpsFirst: false, onlyBidderWins: false, capAtBid: false, dealerMustBid: false, ...over },
  ...config,
});

export const cards = (text: string): Card[] => text.trim().split(/\s+/) as Card[];

/** A deal laid out by hand, ready for the first trick (or the first bid). */
export function laidOut(config: Config, hands: string[], over: Partial<State> = {}): State {
  const dealt = hands.map(cards);
  const kitty = over.kitty ?? [];
  const used = new Set<Card>([...dealt.flat(), ...kitty, ...(over.turnUp ? [over.turnUp] : [])]);
  const dealer = over.dealer ?? 0;
  return {
    config, phase: config.auction ? 'bid' : 'play', dealNo: 1, dealer, turn: (dealer + 1) % config.players,
    hands: dealt, stock: fullDeck().filter((c) => !used.has(c)), kitty, thrown: null, turnUp: null, robber: null, aceAnswered: false,
    trumps: null, bids: Array(config.players).fill(null), high: null, rival: null, trick: [], trickWinner: null, tricks: [],
    scores: Array(config.sides).fill(0), lastDeal: null, winner: null, ...over,
  };
}
