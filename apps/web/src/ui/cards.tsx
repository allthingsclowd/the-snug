/** Cards and suits, drawn as SVG: phones turn the ♥ character into an emoji. */
import { cardName, isRed, rankOf, suitName, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';

const PATHS: Record<Suit, string> = {
  H: 'M50 88C20 64 4 48 4 30 4 16 15 6 28 6c9 0 17 5 22 13C55 11 63 6 72 6c13 0 24 10 24 24 0 18-16 34-46 58z',
  D: 'M50 4 88 50 50 96 12 50z',
  S: 'M50 4C30 28 6 42 6 62c0 12 10 21 22 21 8 0 14-3 18-9-1 9-5 16-12 22h32c-7-6-11-13-12-22 4 6 10 9 18 9 12 0 22-9 22-21C94 42 70 28 50 4z',
  C: 'M50 6c-12 0-21 9-21 21 0 6 2 11 6 15-3-2-7-3-11-3C12 39 4 48 4 60s8 21 20 21c9 0 16-5 19-12-1 11-5 19-12 25h38c-7-6-11-14-12-25 3 7 10 12 19 12 12 0 20-9 20-21s-8-21-20-21c-4 0-8 1-11 3 4-4 6-9 6-15 0-12-9-21-21-21z',
};

export function SuitIcon({ suit, className = 'suit', title }: { suit: Suit; className?: string; title?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d={PATHS[suit]} fill="currentColor" />
    </svg>
  );
}

const RANK_LABEL: Record<string, string> = { '10': '10' };

/** Names a card so its visible numeral is part of the name, for voice control: "5 of hearts", "king of spades". */
export function spoken(card: Card): string {
  const rank = rankOf(card);
  return /^\d+$/.test(rank) ? `${rank} of ${suitName(suitOf(card))}` : cardName(card);
}

/** "the five of hearts", for buttons and screen readers. */
export const the = (card: Card): string => `the ${cardName(card)}`;
export const suitWords = (suit: Suit): string => suitName(suit)[0]!.toUpperCase() + suitName(suit).slice(1);

export function CardFace({ card, small }: { card: Card; small?: boolean }) {
  const suit = suitOf(card);
  const rank = rankOf(card);
  return (
    <span className={`card${isRed(suit) ? ' red' : ''}${small ? ' small' : ''}`} role="img" aria-label={spoken(card)}>
      <span className="rank" aria-hidden="true">{RANK_LABEL[rank] ?? rank}</span>
      <SuitIcon suit={suit} />
    </span>
  );
}

export function CardButton({ card, selected, dim, onClick }: { card: Card; selected: boolean; dim?: boolean; onClick: () => void }) {
  const suit = suitOf(card);
  return (
    <button
      type="button"
      className={`card${isRed(suit) ? ' red' : ''}${dim ? ' dim' : ''}`}
      aria-pressed={selected}
      aria-label={`${spoken(card)}${dim ? ', can’t be played just now' : ''}`}
      onClick={onClick}
    >
      <span className="rank" aria-hidden="true">{rankOf(card)}</span>
      <SuitIcon suit={suit} />
    </button>
  );
}

export function CardBack({ small }: { small?: boolean }) {
  return <span className={`card back${small ? ' small' : ''}`} role="img" aria-label="a card, face down" />;
}
