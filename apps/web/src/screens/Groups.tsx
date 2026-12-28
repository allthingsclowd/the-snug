/** Your groups: one list, with "Your go" at the top. */
import { initial, SuitIcon } from '../ui/cards.tsx';
import { useState } from 'react';
import { api } from '../api.ts';
import type { Me } from '../App.tsx';
import { go } from '../App.tsx';
import { UseBoth } from './Both.tsx';

export function GroupList({ me }: { me: Me }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      const { id } = await api<{ id: string }>('/api/groups', { name });
      go(`#/g/${id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: '40rem', margin: '0 auto' }}>
      <h2>Your groups</h2>
      <ul className="groups">
        {me.groups.map((g) => {
          const go1 = g.games.find((x) => x.yourGo);
          const first = go1 ?? g.games[0];
          return (
            <li key={g.id}>
              <a className="button group-link" href={`#/g/${g.id}`}>
                <span className="crest" aria-hidden="true">{initial(g.name)}</span>
                <span className="name">
                  <span>{g.name}</span>
                  {g.waiting ? <span className="badge">Waiting</span> : g.yourGo ? <span className="badge go">Your go</span> : g.live ? <span className="badge">Live now</span> : null}
                </span>
                <span className="sub">
                  {g.waiting ? 'Waiting for the organiser to let you in' : first ? `${first.name}${first.last ? ` · ${first.last}` : ''}` : 'No game running'}
                  {g.unread > 0 && ` · ${g.unread} new ${g.unread === 1 ? 'message' : 'messages'}`}
                </span>
              </a>
            </li>
          );
        })}
        <li>
          <a className="button group-link" href="#/solo">
            <span className="crest" aria-hidden="true"><SuitIcon suit="S" /></span>
            <span className="name">Just me</span>
            <span className="sub">Play the computer</span>
          </a>
        </li>
      </ul>
      <UseBoth me={me} />
      {me.canStartGroups && (
        naming ? (
          <form className="panel stack" onSubmit={create}>
            <label htmlFor="gname">What shall we call the group?</label>
            <input id="gname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="Family" autoFocus />
            <p className="muted">You’ll be its organiser, and choose who’s invited. Whoever runs The Snug can see who’s in each group, and can remove people.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="row">
              <button className="primary">Make the group</button>
              <button type="button" className="quiet" onClick={() => setNaming(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" className="quiet wide" onClick={() => setNaming(true)}>+ New group</button>
        )
      )}
      <div className="row">
        <a className="button quiet" href="#/settings">Settings</a>
        {me.owner && <a className="button quiet" href="#/everyone">Everyone’s groups</a>}
        <a className="button quiet" href="#/how">How to play</a>
      </div>
    </div>
  );
}
