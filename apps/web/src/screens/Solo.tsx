/** "Just me": play the computer. Everything runs in this page. `follows`: a copy goes with them to their other devices. */
import { useEffect, useState } from 'react';
import { GAMES } from '@snug/engine';
import { onArrival } from '../table/kept.ts';
import { clearSolo, newSolo, savedSolo } from '../table/source.ts';
import { Fan } from '../ui/cards.tsx';
import { GamePicker } from '../ui/GamePicker.tsx';
import { CoachChoice } from '../coach/Coach.tsx';
import { coachWhen, setCoachWhen } from '../coach/speech.ts';

const LAST = 'snug-last-game';
/** The game played last time, so a favourite is one tap away. */
function lastGame(): string {
  try {
    const id = localStorage.getItem(LAST);
    if (GAMES.some((g) => g.id === id)) return id!;
  } catch { /* As below. */ }
  return 'twenty-five';
}

export function SoloSetup({ onStart, follows = false }: { onStart: () => void; follows?: boolean }) {
  const [, again] = useState(0);
  useEffect(() => onArrival(() => again((n) => n + 1)), []);
  // A game that has ended isn't on the go.
  const kept = savedSolo();
  const saved = kept && !GAMES.find((g) => g.id === kept.setup.gameId)?.isOver(kept.state) ? kept : null;
  const [gameId, setGameId] = useState(lastGame);
  const [computers, setComputers] = useState(3);
  const [level, setLevel] = useState<'gentle' | 'sharp'>('gentle');
  const [tone, setTone] = useState<'clean' | 'cheeky'>('cheeky');
  const [coach, setCoach] = useState(coachWhen);
  const game = GAMES.find((g) => g.id === gameId)!;
  const max = game.players.max - 1;
  const [rules, setRules] = useState<Record<string, string>>({});

  const choices = game.options.map((o) => (
    <fieldset key={`${game.id}-${o.id}`} className={max === 0 ? 'panel' : 'plain'}>
      <legend>{o.label}</legend>
      {o.help && <p className="muted">{o.help}</p>}
      {o.choices.map((c) => (
        <label key={c.value} className="choice"><input type="radio" name={o.id} checked={(rules[o.id] ?? o.default) === c.value} onChange={() => setRules({ ...rules, [o.id]: c.value })} /><span>{c.label}</span></label>
      ))}
    </fieldset>
  ));

  return (
    <div className="stack" style={{ maxWidth: '44rem', margin: '0 auto' }}>
      {!saved && (
        <div className="hero">
          <Fan cards={['5H', 'JH', 'AH']} />
          <h2>Pull up a stool</h2>
          <p className="muted-light">A few hands against the computer.{!follows && ' Nothing leaves this page.'}</p>
        </div>
      )}
      {saved && (
        <div className="panel row" style={{ justifyContent: 'space-between' }}>
          <span>You have a game of {GAMES.find((g) => g.id === saved.setup.gameId)?.name} on the go.</span>
          <span className="row">
            <button type="button" className="primary" onClick={onStart}>Carry on</button>
            <button type="button" className="quiet" onClick={() => { clearSolo(); again((n) => n + 1); }}>Start afresh</button>
          </span>
        </div>
      )}
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        try { localStorage.setItem(LAST, gameId); } catch { /* Private browsing: it opens on the first game next time. */ }
        newSolo({ gameId, computers: Math.max(game.players.min - 1, Math.min(computers, max)), level, tone, options: rules });
        onStart();
      }}>
        <GamePicker games={GAMES} value={gameId} onChange={(id) => { setGameId(id); setRules({}); }} />
        {max > 0 && <fieldset className="panel">
          <legend>How many computer players?</legend>
          <div className="row">
            {[1, 2, 3, 4].filter((n) => n <= max && n >= game.players.min - 1).map((n) => (
              <button key={n} type="button" className={Math.max(game.players.min - 1, Math.min(computers, max)) === n ? 'primary' : undefined} aria-pressed={Math.max(game.players.min - 1, Math.min(computers, max)) === n} onClick={() => setComputers(n)}>{n}</button>
            ))}
          </div>
        </fieldset>}
        {max > 0 && <fieldset className="panel">
          <legend>How good should they be?</legend>
          <label className="choice"><input type="radio" name="level" checked={level === 'gentle'} onChange={() => setLevel('gentle')} /><span><strong>Gentle</strong>: friendly opponents</span></label>
          <label className="choice"><input type="radio" name="level" checked={level === 'sharp'} onChange={() => setLevel('sharp')} /><span><strong>Sharp</strong>: they play to win</span></label>
        </fieldset>}
        {max === 0 ? choices : choices.length > 0 && <details className="panel"><summary><strong>House rules</strong></summary>{choices}</details>}
        <CoachChoice value={coach} onChange={(v) => { setCoach(v); setCoachWhen(v); }} />
        <fieldset className="panel">
          <legend>The dealer</legend>
          <label className="choice"><input type="radio" name="tone" checked={tone === 'clean'} onChange={() => setTone('clean')} /><span><strong>Clean</strong>: fine for children</span></label>
          <label className="choice"><input type="radio" name="tone" checked={tone === 'cheeky'} onChange={() => setTone('cheeky')} /><span><strong>Cheeky</strong>: a bit of slagging</span></label>
        </fieldset>
        <button className="primary wide">Deal me in</button>
      </form>
      <p className="muted-light">{follows ? 'The Snug keeps your place, so you can carry on with this game on your other devices.' : 'This game stays on this device. Nothing is sent anywhere.'}</p>
    </div>
  );
}
