/** Draws the pictures beside the rules, and the quick guide that opens over a game without leaving it. */
import { useState } from 'react';
import { SUITS, fullDeck, isRed, spoilFive, suitOf } from '@snug/engine';
import type { Card, Suit } from '@snug/engine';
import { CardBack, CardFace, SuitIcon, suitWords } from '../ui/cards.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { BOARDS } from '../table/boards/index.ts';
import { guide } from './pictures.ts';
import type { Row } from './pictures.ts';

function Picture({ row }: { row: Row }) {
  return (
    <figure className={`picture${row.ranked ? ' ranked' : ''}`}>
      <div className="picture-cards">
        {row.cards?.map((c, i) => (
          <span key={i} className={c !== 'back' && row.lit?.includes(c) ? 'lit' : undefined}>
            {row.ranked && i > 0 && <span className="gt" aria-hidden="true">›</span>}
            {c === 'back' ? <CardBack small /> : <CardFace card={c} small />}
          </span>
        ))}
        {row.notes?.map((n) => <span key={n} className="paper-note">{n}</span>)}
        {row.ok !== undefined && <span className={`verdict ${row.ok ? 'yes' : 'no'}`} role="img" aria-label={row.ok ? 'Yes' : 'No'}>{row.ok ? '✓' : '✗'}</span>}
      </div>
      <figcaption>{row.says}</figcaption>
    </figure>
  );
}

export function Pictures({ rows }: { rows: Row[] }) {
  return rows.length ? <div className="pictures">{rows.map((r) => <Picture key={r.says + r.cards} row={r} />)}</div> : null;
}

/** Cards best first. Those in `hand` are marked. */
function Ladder({ cards, hand }: { cards: Card[]; hand: readonly Card[] }) {
  return (
    <ol className="ladder" aria-label="Best first">
      {cards.map((c, i) => (
        <li key={c} className={hand.includes(c) ? 'held' : undefined}>
          {i > 0 && <span className="gt" aria-hidden="true">›</span>}
          <CardFace card={c} small />
          {hand.includes(c) && <span className="sr-only">you have it</span>}
        </li>
      ))}
    </ol>
  );
}

const trumpLadder = (trumps: Suit): Card[] =>
  fullDeck().filter((c) => spoilFive.isTrump(c, trumps)).sort((a, b) => spoilFive.trumpStrength(b, trumps) - spoilFive.trumpStrength(a, trumps));
const plainLadder = (suit: Suit, trumps: Suit): Card[] =>
  fullDeck().filter((c) => suitOf(c) === suit && !spoilFive.isTrump(c, trumps)).sort((a, b) => spoilFive.plainStrength(b) - spoilFive.plainStrength(a));

/** What beats what in 25, 45 and 110, drawn from the engine's own ranking. In a game: its trumps, and your cards marked. */
export function Ladders({ now = null, hand = [] }: { now?: Suit | null; hand?: readonly Card[] }) {
  const [picked, setPicked] = useState<Suit | null>(null);
  const trumps = picked ?? now ?? 'H';
  const name = suitWords(trumps);
  return (
    <>
      <section className="panel ladders">
        <h3>{trumps === now ? `${name} are trumps now. Best first.` : `Trumps, when ${name.toLowerCase()} are trumps. Best first.`}</h3>
        {hand.length > 0 && <p className="muted">The cards you’re holding have a gold ring. Only you can see this.</p>}
        <Ladder cards={trumpLadder(trumps)} hand={hand} />
      </section>
      {SUITS.filter((s) => s !== trumps).map((s) => (
        <section className="panel ladders" key={s}>
          <h3>{suitWords(s)}, when not trumps. Best first. {isRed(s) ? 'Red: highest wins.' : 'Black: lowest wins.'}</h3>
          <Ladder cards={plainLadder(s, trumps)} hand={hand} />
        </section>
      ))}
      <fieldset className="panel">
        <legend>Show me when trumps are</legend>
        <div className="row">
          {SUITS.map((s) => (
            <button key={s} type="button" className={s === trumps ? 'primary' : undefined} aria-pressed={s === trumps} onClick={() => setPicked(s)}>
              <SuitIcon suit={s} /> {suitWords(s)}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}

const LaddersNow = ({ view }: { view: spoilFive.View }) => <Ladders now={view.trumps} hand={view.you?.hand} />;

/** The guide's pictures for one game. With a view, it follows the game being played. */
export function GuidePictures({ gameId, view = null }: { gameId: string; view?: unknown }) {
  return guide(gameId, view).map((s) => (
    <section key={s.title} className="guide-part">
      <h3>{s.title}</h3>
      <Pictures rows={s.rows} />
    </section>
  ));
}

export function QuickGuide({ gameId, view, onAgain, onClose }: { gameId: string; view: unknown; onAgain: () => void; onClose: () => void }) {
  return (
    <Sheet title="Quick guide" onClose={onClose}>
      <div className="stack guide">
        {BOARDS[gameId]?.ranks && <LaddersNow view={view as spoilFive.View} />}
        <GuidePictures gameId={gameId} view={view} />
        <button type="button" className="primary" onClick={onAgain}>Walk me through it again</button>
      </div>
    </Sheet>
  );
}
