/** What beats what, and how to play, in plain words and pictures. */
import { GAMES } from '@snug/engine';
import { BOARDS } from '../table/boards/index.ts';
import { GuidePictures, Ladders, Pictures } from '../coach/Guide.tsx';
import { PICTURES } from '../coach/pictures.ts';
import { HOW } from '../coach/rules-text.ts';

export function WhatBeatsWhat() {
  return (
    <div className="stack">
      <div className="panel">
        <h2>The same in 25, 45 and 110</h2>
        <p>The best three trumps are always the <strong>five</strong> of trumps, then the <strong>jack</strong> of trumps, then the <strong>ace of hearts</strong>, whatever suit is trumps.</p>
        <p>After that, red cards go highest first and black cards go lowest first. That’s why the colours never change in this app.</p>
      </div>
      <Ladders />
      <div className="panel">
        <h2>Winning a trick</h2>
        <p>The best trump played wins. If no trump was played, the best card of the suit that was led wins. A card of another suit never wins.</p>
      </div>
    </div>
  );
}

export function HowToPlay({ gameId }: { gameId: string }) {
  const game = GAMES.find((g) => g.id === gameId) ?? GAMES[0]!;
  return (
    <div className="stack">
      <a className="button wide" href="#/both">Play on your phone and your iPad</a>
      <p>Hold an iPad whichever way you like. On its side, the table is on the left, and your cards and buttons are on the right. Upright, your cards are under the table.</p>
      <div className="row">
        {GAMES.map((g) => <a key={g.id} className={`button${g.id === game.id ? ' primary' : ' quiet'}`} href={`#/how/${g.id}`} aria-current={g.id === game.id ? 'page' : undefined}>{g.name}</a>)}
      </div>
      <div className="panel">
        <h2>{game.name}</h2>
        <p className="muted">{game.blurb} {game.players.min} to {game.players.max} players, best with {game.players.best}.</p>
        <ol className="how">{(HOW[game.id] ?? []).map((t, i) => <li key={t}>{t}<Pictures rows={PICTURES[game.id]?.[i] ?? []} /></li>)}</ol>
        {BOARDS[game.id]?.ranks && <p><a href="#/rules">What beats what</a></p>}
      </div>
      <div className="panel">
        <h2>Quick guide</h2>
        <GuidePictures gameId={game.id} />
      </div>
      <div className="note">The Snug never asks for money, passwords or codes. If something does, it isn’t us.</div>
    </div>
  );
}
