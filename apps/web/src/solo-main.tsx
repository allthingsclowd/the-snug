/**
 * PROTOTYPE, never to be merged. Three ways for a table to use an iPad held sideways, on the real table with real games.
 * The bar at the bottom changes the layout and the game. See issue #39.
 */
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { seededRng, spoilFive } from '@snug/engine';
import { Table } from './table/Table.tsx';
import { freshSolo, soloSource } from './table/source.ts';
import './styles.css';
import './prototype.css';

const LAYOUTS = [['now', 'As now'], ['a', '1 Wide table'], ['b', '2 Side by side'], ['c', '3 Round the table']] as const;
const GAMES = [['twenty-five', 'Twenty-Five, 10 players', 9], ['rummy', 'Rummy, 6 players', 5], ['solitaire', 'Solitaire', 0]] as const;
const MORE = ['Christopher', 'Mary', 'Dave', 'Aoife', 'Biddy', 'Seamus', 'Nora', 'Tadhg', 'Peig'];

function deal(gameId: string, computers: number) {
  localStorage.setItem('snug-coached', JSON.stringify(GAMES.map(([id]) => id)));
  const setup = { gameId, computers, level: 'gentle', tone: 'clean', options: {} };
  if (gameId !== 'twenty-five') { localStorage.setItem('snug-solo-game', JSON.stringify(freshSolo(setup as never))); return; }
  // Nine have played, so the table is as full as it gets.
  const { state } = spoilFive.twentyFive.start({ players: 10, options: {} }, seededRng(1));
  const played = ['5C', 'KH', '3S', 'QC', '10C', '4H', '8D', 'JC', '9C'];
  const over = {
    phase: 'play', dealer: 0, turn: 0, trumps: 'C', turnUp: '2C', dealNo: 3, trick: played.map((card, i) => ({ seat: i + 1, card })),
    hands: [['KS', '4C', '9S', '9D', '6H'], ...['2D 3D 4D 5D', '6D 7D 10D JD', 'QD KD 2H 3H', '5H 7H 8H 9H', '10H JH QH 2S', '4S 5S 6S 7S', '8S 10S JS QS', '3C 6C 7C 8C', 'KC AS AD AC'].map((h) => h.split(' '))],
    scores: (state as { scores: number[] }).scores.map((_, i) => [10, 5, 0, 15, 20][i % 5]), tricks: [],
  };
  localStorage.setItem('snug-solo-game', JSON.stringify({ setup, state: { ...state, ...over }, seq: 5, minded: false, names: ['You', ...MORE.map((n) => `${n} (computer)`)] }));
}

function Prototype() {
  const start = location.hash.slice(1).split('-');
  const [layout, setLayout] = useState<string>(LAYOUTS.some(([k]) => k === start[0]) ? start[0]! : 'a');
  const [game, setGame] = useState(Number(start[1] ?? 0));
  const [round, setRound] = useState(0);
  const source = useMemo(() => { deal(GAMES[game]![0], GAMES[game]![2]); return soloSource(); }, [game, round]);
  // The table works out its fit when the window changes size, so tell it.
  useEffect(() => { document.documentElement.dataset.layout = layout; window.dispatchEvent(new Event('resize')); }, [layout]);
  const again = () => setRound((r) => r + 1);
  return (
    <>
      <header className="topbar"><h1>{GAMES[game]![1]}</h1><span id="bar-slot" /></header>
      <main><Table key={`${game}-${round}`} source={source} slower={false} onLeave={again} /></main>
      <nav className="proto" aria-label="Try the layouts">
        <span role="group" aria-label="Layout">{LAYOUTS.map(([k, name]) => <button key={k} type="button" aria-pressed={layout === k} onClick={() => setLayout(k)}>{name}</button>)}</span>
        <span role="group" aria-label="Game">{GAMES.map(([id, name], i) => <button key={id} type="button" aria-pressed={game === i} onClick={() => { setGame(i); again(); }}>{name.split(',')[0]}</button>)}</span>
      </nav>
    </>
  );
}
document.documentElement.dataset.layout = 'a';
createRoot(document.getElementById('root')!).render(<StrictMode><Prototype /></StrictMode>);
