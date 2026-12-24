/** Every game as a small tile, with a line about the one picked. Small enough to see most of them at once on a phone. */
import type { Game } from '@snug/engine';
import { gameName } from '@snug/engine';
import { Fan, GAME_ART } from './cards.tsx';

export function GamePicker({ games, value, kids, onChange }: { games: readonly Game[]; value: string; kids?: boolean; onChange: (id: string) => void }) {
  const picked = games.find((g) => g.id === value);
  return (
    <fieldset className="panel">
      <legend>Which game?</legend>
      <div className="tiles">
        {games.map((g) => (
          <label key={g.id} className="tile">
            <input type="radio" name="game" checked={value === g.id} onChange={() => onChange(g.id)} />
            {GAME_ART[g.id] && <Fan cards={GAME_ART[g.id]!} />}
            <span className="name">{gameName(g, kids)}</span>
          </label>
        ))}
      </div>
      {picked && <p className="muted" aria-live="polite"><strong>{gameName(picked, kids)}.</strong> {picked.blurb}</p>}
    </fieldset>
  );
}
