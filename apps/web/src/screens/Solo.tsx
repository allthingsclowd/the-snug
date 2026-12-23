/** "Just me": play the computer. Everything runs in this page; nothing is sent anywhere. */
import { useState } from 'react';
import { GAMES } from '@snug/engine';
import { clearSolo, newSolo, savedSolo } from '../table/source.ts';

export function SoloSetup({ onStart }: { onStart: () => void }) {
  const saved = savedSolo();
  const [gameId, setGameId] = useState('twenty-five');
  const [computers, setComputers] = useState(3);
  const [level, setLevel] = useState<'gentle' | 'sharp'>('gentle');
  const [tone, setTone] = useState<'clean' | 'cheeky'>('cheeky');
  const game = GAMES.find((g) => g.id === gameId)!;
  const max = game.players.max - 1;

  return (
    <div className="stack" style={{ maxWidth: '40rem', margin: '0 auto' }}>
      {saved && (
        <div className="panel row" style={{ justifyContent: 'space-between' }}>
          <span>You have a game of {GAMES.find((g) => g.id === saved.setup.gameId)?.name} on the go.</span>
          <span className="row">
            <button type="button" className="primary" onClick={onStart}>Carry on</button>
            <button type="button" className="quiet" onClick={() => { clearSolo(); location.reload(); }}>Start afresh</button>
          </span>
        </div>
      )}
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        newSolo({ gameId, computers: Math.min(computers, max), level, tone, options: {} });
        onStart();
      }}>
        <fieldset className="panel">
          <legend>Which game?</legend>
          {GAMES.map((g) => (
            <label key={g.id} className="choice">
              <input type="radio" name="game" checked={gameId === g.id} onChange={() => setGameId(g.id)} />
              <span><strong>{g.name}</strong><br /><span className="muted">{g.blurb}</span></span>
            </label>
          ))}
        </fieldset>
        <fieldset className="panel">
          <legend>How many computer players?</legend>
          <div className="row">
            {[1, 2, 3, 4].filter((n) => n <= max).map((n) => (
              <button key={n} type="button" className={computers === n ? 'primary' : undefined} aria-pressed={computers === n} onClick={() => setComputers(n)}>{n}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="panel">
          <legend>How good should they be?</legend>
          <label className="choice"><input type="radio" name="level" checked={level === 'gentle'} onChange={() => setLevel('gentle')} /><span><strong>Gentle</strong>: friendly opponents</span></label>
          <label className="choice"><input type="radio" name="level" checked={level === 'sharp'} onChange={() => setLevel('sharp')} /><span><strong>Sharp</strong>: they play to win</span></label>
        </fieldset>
        <fieldset className="panel">
          <legend>The dealer</legend>
          <label className="choice"><input type="radio" name="tone" checked={tone === 'clean'} onChange={() => setTone('clean')} /><span><strong>Clean</strong>: fine for children</span></label>
          <label className="choice"><input type="radio" name="tone" checked={tone === 'cheeky'} onChange={() => setTone('cheeky')} /><span><strong>Cheeky</strong>: a bit of slagging</span></label>
        </fieldset>
        <button className="primary wide">Deal me in</button>
      </form>
      <p className="muted-light">This game stays on this phone. Nothing is sent anywhere.</p>
    </div>
  );
}
