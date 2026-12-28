/**
 * Your cards sorted into stacks of the same rank, for Go Fish and Old Maid. Every card's corner stays in view, and the
 * cards are as big as the room allows, over one, two or three rows.
 */
import type React from 'react';
import { RANKS, rankOf } from '@snug/engine';
import type { Card, Rank } from '@snug/engine';
import { CardFace } from '../../ui/cards.tsx';
import { useSideways } from '../sideways.ts';

/** How much of a covered card shows, as a share of its width: enough for its number and suit. */
const STRIP = 0.52;
const units = (group: Card[]) => 1 + (group.length - 1) * STRIP;

export const rankGroups = (hand: Card[]): Card[][] => RANKS.map((r) => hand.filter((c) => rankOf(c) === r)).filter((g) => g.length);

/** Shares the stacks out over `rows` rows, in order, as evenly as they go. */
function share(groups: Card[][], rows: number): Card[][][] {
  const each = groups.reduce((n, g) => n + units(g), 0) / rows;
  const out: Card[][][] = Array.from({ length: rows }, () => []);
  let before = 0;
  for (const g of groups) {
    out[Math.min(rows - 1, Math.floor((before + units(g) / 2) / each))]!.push(g);
    before += units(g);
  }
  return out.filter((r) => r.length);
}

const wideOf = (row: Card[][]) => row.reduce((n, g) => n + units(g), 0);
/** The room for your cards on a small phone, and beside the table on a small iPad, to choose the number of rows by. */
const PHONE = { wide: 350, tall: 150, most: 80 };
const BESIDE = { wide: 380, tall: 320, most: 130 };
/** How wide the cards would be there. The real width is worked out in the styles. */
const guess = (rows: Card[][][], room: typeof PHONE) => Math.min(...rows.map((r) => (room.wide - r.length * 5) / wideOf(r)), room.tall / rows.length / 1.42, room.most);

export function RankHand({ hand, selected, onPick, fresh }: {
  hand: Card[];
  selected?: Rank | null;
  /** Given when the stacks can be picked. */
  onPick?: (rank: Rank) => void;
  /** A card that has just arrived. */
  fresh?: Card | null;
}) {
  const groups = rankGroups(hand);
  const room = useSideways() ? BESIDE : PHONE;
  const rows = [1, 2, 3].map((n) => share(groups, n)).reduce((best, r) => (guess(r, room) > guess(best, room) + 2 ? r : best));
  const style = {
    '--rows': rows.length,
    '--units': Math.max(1, ...rows.map(wideOf)),
    '--gaps': Math.max(0, ...rows.map((r) => r.length - 1)),
  } as React.CSSProperties;
  return (
    <div className="kin-hand" style={style}>
      {rows.map((row, i) => (
        <div key={i} className="kin-row">
          {row.map((cards) => {
            const rank = rankOf(cards[0]!);
            const faces = cards.map((c) => <span key={c} className={`kin-card${c === fresh ? ' fresh' : ''}`}><CardFace card={c} /></span>);
            return onPick ? (
              // Named by the cards in it: "3 of clubs 3 of hearts".
              <button key={rank} type="button" className="kin-stack" aria-pressed={selected === rank} onClick={() => onPick(rank)}>{faces}</button>
            ) : <span key={rank} className="kin-stack">{faces}</span>;
          })}
        </div>
      ))}
    </div>
  );
}
