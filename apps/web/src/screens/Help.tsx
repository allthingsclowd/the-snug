/** What beats what, drawn from the engine's own ranking, and how to play, in plain words. */
import { useState } from 'react';
import { GAMES, SUITS, fullDeck, isRed, spoilFive, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';
import { CardFace, SuitIcon, suitWords } from '../ui/cards.tsx';

function trumpLadder(trumps: Suit): Card[] {
  return fullDeck().filter((c) => spoilFive.isTrump(c, trumps)).sort((a, b) => spoilFive.trumpStrength(b, trumps) - spoilFive.trumpStrength(a, trumps));
}
function plainLadder(suit: Suit, trumps: Suit): Card[] {
  return fullDeck().filter((c) => suitOf(c) === suit && !spoilFive.isTrump(c, trumps)).sort((a, b) => spoilFive.plainStrength(b) - spoilFive.plainStrength(a));
}

function Ladder({ cards }: { cards: Card[] }) {
  return (
    <ol className="ladder" aria-label="Best first">
      {cards.map((c, i) => (
        <li key={c} style={{ listStyle: 'none', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          {i > 0 && <span className="gt" aria-hidden="true">›</span>}
          <CardFace card={c} small />
        </li>
      ))}
    </ol>
  );
}

export function WhatBeatsWhat() {
  const [trumps, setTrumps] = useState<Suit>('H');
  return (
    <div className="stack">
      <div className="panel">
        <h2>The same in 25, 45 and 110</h2>
        <p>The best three trumps are always the <strong>five</strong> of trumps, then the <strong>jack</strong> of trumps, then the <strong>ace of hearts</strong>, whatever suit is trumps.</p>
        <p>After that, red cards go highest first and black cards go lowest first. That’s why the colours never change in this app.</p>
        <fieldset>
          <legend>Show me when trumps are</legend>
          <div className="row">
            {SUITS.map((s) => (
              <button key={s} type="button" className={s === trumps ? 'primary' : undefined} aria-pressed={s === trumps} onClick={() => setTrumps(s)}>
                <SuitIcon suit={s} /> {suitWords(s)}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="panel">
        <h3>Trumps, when {suitWords(trumps).toLowerCase()} are trumps. Best first.</h3>
        <Ladder cards={trumpLadder(trumps)} />
      </div>
      {SUITS.filter((s) => s !== trumps).map((s) => (
        <div className="panel" key={s}>
          <h3>{suitWords(s)}, when not trumps. Best first. {isRed(s) ? 'Red: highest wins.' : 'Black: lowest wins.'}</h3>
          <Ladder cards={plainLadder(s, trumps)} />
        </div>
      ))}
      <div className="panel">
        <h2>Winning a trick</h2>
        <p>The best trump played wins. If no trump was played, the best card of the suit that was led wins. A card of another suit never wins.</p>
      </div>
    </div>
  );
}

const HOW: Record<string, string[]> = {
  'twenty-five': [
    'Everyone gets five cards. The next card is turned up, and its suit is trumps.',
    'Whoever has the ace of trumps may swap a card for the turned-up card, before playing their first card. The app asks you quietly, on your own phone only.',
    'The player on the dealer’s left leads. You may follow suit or play a trump, whichever you like. If you have neither, play anything.',
    'When a trump is led you must play a trump if you have one. The exception: you never have to give up the five, the jack or the ace of hearts unless a better trump was led.',
    'Each trick is worth five points. The first to reach 25 wins, even in the middle of a deal.',
  ],
  'forty-five': [
    'Played just like 25, but up to 45.',
    'The best trump played in each deal earns five extra points.',
    'The game stops as soon as the winner is certain from the cards everyone has seen. If two people pass 45 in the same deal, whoever got there first wins.',
    'Families play 45 in different ways. The organiser can change the house rules for the group.',
  ],
  'one-hundred-and-ten': [
    'Everyone gets five cards, and five more go face down in the middle.',
    'Each player bids once: 10, 15, 20, 25, or 60 for winning all five tricks. You can pass. The dealer may match the top bid, and that player may then bid higher.',
    'The winner of the bid takes the five spare cards, throws away five, and names trumps. There’s no turned-up card and no robbing.',
    'Tricks are five points each, with five more for the best trump. If the bidder doesn’t make their bid, they lose that many points, so scores can go below zero.',
    'The last deal is always played out, so the bid can be settled. If everyone passes, the next dealer deals.',
  ],
};

export function HowToPlay({ gameId }: { gameId: string }) {
  const game = GAMES.find((g) => g.id === gameId) ?? GAMES[0]!;
  return (
    <div className="stack">
      <div className="row">
        {GAMES.map((g) => <a key={g.id} className={`button${g.id === game.id ? ' primary' : ' quiet'}`} href={`#/how/${g.id}`} aria-current={g.id === game.id ? 'page' : undefined}>{g.name}</a>)}
      </div>
      <div className="panel">
        <h2>{game.name}</h2>
        <p className="muted">{game.blurb} {game.players.min} to {game.players.max} players, best with {game.players.best}.</p>
        <ol>{(HOW[game.id] ?? []).map((t) => <li key={t} style={{ marginBottom: '0.6rem' }}>{t}</li>)}</ol>
        <p><a href="#/rules">What beats what</a></p>
      </div>
      <div className="note">The Snug never asks for money, passwords or codes. If something does, it isn’t us.</div>
    </div>
  );
}
