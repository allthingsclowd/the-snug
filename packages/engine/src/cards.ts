/** Cards are short strings: rank then suit, such as '5H', '10S' or 'AD'. They survive JSON and are easy to read in tests. */
export const SUITS = ['C', 'D', 'H', 'S'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export type Card = `${Rank}${Suit}`;

export const suitOf = (card: Card): Suit => card.slice(-1) as Suit;
export const rankOf = (card: Card): Rank => card.slice(0, -1) as Rank;
export const isRed = (suit: Suit): boolean => suit === 'D' || suit === 'H';

export const fullDeck = (): Card[] => SUITS.flatMap((s) => RANKS.map((r) => `${r}${s}` as Card));

const CARDS: ReadonlySet<string> = new Set(fullDeck());
export const isCard = (value: unknown): value is Card => typeof value === 'string' && CARDS.has(value);
export const isSuit = (value: unknown): value is Suit => typeof value === 'string' && (SUITS as readonly string[]).includes(value);

const SUIT_NAMES: Record<Suit, string> = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' };
const RANK_NAMES: Record<Rank, string> = {
  A: 'ace', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten',
  J: 'jack', Q: 'queen', K: 'king',
};
export const suitName = (suit: Suit): string => SUIT_NAMES[suit];
export const rankName = (rank: Rank): string => RANK_NAMES[rank];
/** "five of hearts". Callers add "the" where the sentence needs it. */
export const cardName = (card: Card): string => `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
