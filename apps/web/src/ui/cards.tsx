/** Cards and suits, drawn as SVG: phones turn the ♥ character into an emoji. */
import { cardName, isRed, rankOf, suitName, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';

const PATHS: Record<Suit, string> = {
  H: 'M50 90C22 68 4 52 4 31 4 16 15 6 29 6c9 0 16 5 21 13C55 11 62 6 71 6c14 0 25 10 25 25 0 21-18 37-46 59z',
  D: 'M50 3 87 50 50 97 13 50z',
  S: 'M50 3C30 27 5 41 5 62c0 12 10 21 22 21 8 0 14-3 18-9-1 9-5 16-12 22h34c-7-6-11-13-12-22 4 6 10 9 18 9 12 0 22-9 22-21C95 41 70 27 50 3z',
  C: 'M50 5c-12 0-21 9-21 21 0 6 2 11 6 15-3-2-7-3-11-3C12 38 4 47 4 59s8 21 20 21c9 0 16-5 19-12-1 11-5 19-12 25h38c-7-6-11-14-12-25 3 7 10 12 19 12 12 0 20-9 20-21s-8-21-20-21c-4 0-8 1-11 3 4-4 6-9 6-15 0-12-9-21-21-21z',
};

export function SuitIcon({ suit, className = 'suit', title }: { suit: Suit; className?: string; title?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title || undefined}>
      <path d={PATHS[suit]} fill="currentColor" />
    </svg>
  );
}

/** Names a card so its visible numeral is part of the name, for voice control: "5 of hearts", "king of spades". */
export function spoken(card: Card): string {
  const rank = rankOf(card);
  return /^\d+$/.test(rank) ? `${rank} of ${suitName(suitOf(card))}` : cardName(card);
}

/** "the five of hearts", for buttons and screen readers. */
export const the = (card: Card): string => `the ${cardName(card)}`;
export const suitWords = (suit: Suit): string => suitName(suit)[0]!.toUpperCase() + suitName(suit).slice(1);

const COURT = new Set(['J', 'Q', 'K']);

/** The face itself: an index in two corners, and a big pip or, for a court card, a framed panel. */
function Face({ card }: { card: Card }) {
  const suit = suitOf(card);
  const rank = rankOf(card);
  return (
    <>
      <span className="corner" aria-hidden="true">
        <span className="rank">{rank}</span>
        <SuitIcon suit={suit} />
      </span>
      {COURT.has(rank) ? (
        <span className="court" aria-hidden="true"><SuitIcon suit={suit} /></span>
      ) : (
        <SuitIcon suit={suit} className="suit pip" />
      )}
      <span className="corner flip" aria-hidden="true">
        <span className="rank">{rank}</span>
        <SuitIcon suit={suit} />
      </span>
    </>
  );
}

export function CardFace({ card, small }: { card: Card; small?: boolean }) {
  return (
    <span className={`card${isRed(suitOf(card)) ? ' red' : ''}${small ? ' small' : ''}`} role="img" aria-label={spoken(card)}>
      <Face card={card} />
    </span>
  );
}

export function CardButton({ card, selected, dim, onClick }: { card: Card; selected: boolean; dim?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`card${isRed(suitOf(card)) ? ' red' : ''}${dim ? ' dim' : ''}`}
      aria-pressed={selected}
      aria-label={`${spoken(card)}${dim ? ', can’t be played just now' : ''}`}
      onClick={onClick}
    >
      <Face card={card} />
    </button>
  );
}

export function CardBack({ small }: { small?: boolean }) {
  return <span className={`card back${small ? ' small' : ''}`} role="img" aria-label="a card, face down" />;
}

/** A little fan of three cards, as art for a game. */
export function Fan({ cards }: { cards: [Card, Card, Card] }) {
  return (
    <span className="fan" aria-hidden="true">
      {cards.map((c) => (
        <span key={c} className={`card small${isRed(suitOf(c)) ? ' red' : ''}`}>
          <Face card={c} />
        </span>
      ))}
    </span>
  );
}

/** Art for each game: its three best trumps, when hearts are trumps, or three cards that matter in it. */
/** Art for each game: its three best trumps, or a set or run worth having. */
/** Art for each game: its three best trumps when hearts are trumps, or a few cards that say what it's about. */
/** Art for each game: for the trick games, its three best trumps when hearts are trumps. */
export const GAME_ART: Record<string, [Card, Card, Card]> = {
  'twenty-five': ['5H', 'JH', 'AH'],
  'forty-five': ['JD', '5D', 'AH'],
  'one-hundred-and-ten': ['AH', '5S', 'JS'],
  'who-am-i': ['KC', 'QH', 'JS'],
  shithead: ['2C', '10H', 'AS'],
  switch: ['2S', '8D', 'AC'],
  'gin-rummy': ['JS', 'QS', 'KS'],
  rummy: ['7C', '7H', '7S'],
  'go-fish': ['7C', '7H', '7S'],
  'old-maid': ['4C', 'QS', '4H'],
  pontoon: ['10D', 'AS', 'KH'],
  'texas-holdem': ['QD', 'KS', 'AC'],
  solitaire: ['KS', 'QH', 'JC'],
};

/** The badge over the door: a heart on a card, in the gilded frame. */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbe39a" /><stop offset=".5" stopColor="#e9bf4c" /><stop offset="1" stopColor="#9a6f14" /></linearGradient>
      </defs>
      <rect x="13" y="6" width="38" height="52" rx="6" fill="#fffaf0" stroke="url(#g)" strokeWidth="3" transform="rotate(-8 32 32)" />
      <path transform="translate(19 18) scale(.26)" d={PATHS.H} fill="#9d1c32" />
    </svg>
  );
}

/** Seat colours: distinct, and dark enough for white letters. */
const SEAT_COLOURS = ['#9d1c32', '#1f5f8b', '#7a4d0f', '#5b3a87', '#1e6b52', '#8a3b5c', '#3f5f1d', '#2f4a5f', '#8b4513', '#4b3b2b'];
export const seatColour = (seat: number): string => SEAT_COLOURS[seat % SEAT_COLOURS.length]!;
export const initial = (name: string): string => (name.trim()[0] ?? '?').toUpperCase();
