import { fullDeck, spoilFive } from '@snug/engine';
import type { Card, Seat } from '@snug/engine';

type State = spoilFive.State;
type Config = spoilFive.Config;

export const NAMES = ['Mary', 'Pat', 'Dave', 'Aoife', 'Seat 5', 'Seat 6'];
export const names = (seat: Seat): string => NAMES[seat] ?? `Seat ${seat + 1}`;

export const cards = (text: string): Card[] => text.trim().split(/\s+/) as Card[];

export const turnUpConfig = (players: number, over: Partial<Config> = {}): Config => ({
  players, sides: players, target: 25, bonus: 0, jinkWins: false, sayAce: false, auction: null, ...over,
});

/** A deal in the middle of play, laid out by hand: trumps chosen, a trick under way. */
export function midTrick(config: Config, hands: string[], over: Partial<State> = {}): State {
  const dealt = hands.map(cards);
  const trick = over.trick ?? [];
  const used = new Set<Card>([...dealt.flat(), ...trick.map((p) => p.card), ...(over.turnUp ? [over.turnUp] : [])]);
  return {
    config, phase: 'play', dealNo: 1, dealer: 0, turn: 1,
    hands: dealt, stock: fullDeck().filter((c) => !used.has(c)), kitty: [], thrown: null, turnUp: null, robber: null,
    aceAnswered: false, trumps: 'S', bids: Array(config.players).fill(null), high: null, rival: null, trick, trickWinner: null,
    tricks: [], scores: Array(config.sides).fill(0), lastDeal: null, winner: null, ...over,
  };
}

export const view = (state: State, seat: Seat | null) => spoilFive.twentyFive.view(state, seat);
