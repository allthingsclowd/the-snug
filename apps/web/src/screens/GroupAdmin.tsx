/** People in a group, starting a game, and the group's settings. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { GAMES, gameName } from '@snug/engine';
import { GamePicker } from '../ui/GamePicker.tsx';
import { api } from '../api.ts';

interface Member { memberId: string; name: string; status: string; organiser: boolean }
interface GroupData {
  group: { id: string; name: string; tone: 'clean' | 'cheeky' | 'rude'; kids: boolean; houseRules: Record<string, Record<string, string>> };
  you: { memberId: string; organiser: boolean };
  members: Member[];
}

function useGroup(groupId: string, tick = 0) {
  const [data, setData] = useState<GroupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = () => api<GroupData>(`/api/groups/${groupId}`).then(setData, (e) => setError(e.message));
  useEffect(() => void reload(), [groupId, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload };
}

function LinkCard({ secret, kind, who }: { secret: string; kind: 'join' | 'new-phone'; who: string }) {
  const link = `${location.origin}/#/${kind === 'join' ? 'join' : 'join'}/${secret}`;
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg, () => setSvg(''));
  }, [link]);
  return (
    <div className="panel stack" role="status">
      <h3>{kind === 'join' ? `An invite for ${who}` : `A new-phone link for ${who}`}</h3>
      <p>Send this to {who} only. It works once, for a week. They can scan the code with their phone’s camera, or open the link.</p>
      {/* The QR code is drawn by a library from the link alone. */}
      {svg && <div className="qr" aria-label="QR code for the link" dangerouslySetInnerHTML={{ __html: svg }} />}
      <p className="link-box">{link}</p>
      <div className="row">
        <button type="button" className="primary" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy the link'}</button>
        {'share' in navigator && <button type="button" onClick={() => navigator.share({ text: `Your invite to The Snug: ${link}` }).catch(() => undefined)}>Share</button>}
      </div>
    </div>
  );
}

export function People({ groupId, tick }: { groupId: string; tick: number }) {
  const { data, error, reload } = useGroup(groupId, tick);
  const [name, setName] = useState('');
  const [link, setLink] = useState<{ secret: string; kind: 'join' | 'new-phone'; who: string } | null>(null);
  const [phones, setPhones] = useState<{ memberId: string; name: string; phone: string }[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (data?.you.organiser) api(`/api/groups/${groupId}/phones`).then(setPhones, () => undefined);
  }, [data, groupId]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p>Loading…</p>;
  const org = data.you.organiser;
  const act = (p: Promise<unknown>) => p.then(() => { setConfirm(null); void reload(); }, (e) => setProblem(e.message));

  return (
    <div className="stack" style={{ maxWidth: '42rem', margin: '0 auto' }}>
      {problem && <p className="error" role="alert">{problem}</p>}
      {link && <LinkCard {...link} />}
      {phones.map((p) => (
        <div className="panel row" key={p.phone} style={{ justifyContent: 'space-between' }}>
          <span>{p.name} has a new phone waiting. Is it really them?</span>
          <button type="button" className="primary" onClick={() => act(api(`/api/groups/${groupId}/members/${p.memberId}/phones/${p.phone}/confirm`, {}))}>Yes, it’s {p.name}</button>
        </div>
      ))}
      <ul className="groups">
        {data.members.map((m) => (
          <li key={m.memberId} className="panel">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{m.memberId === data.you.memberId ? `${m.name} (you)` : m.name}</strong>
              {m.organiser && <span className="badge">Organiser</span>}
              {m.status === 'waiting' && <span className="badge go">Waiting</span>}
            </div>
            <div className="row" style={{ marginTop: '0.5rem' }}>
              {m.memberId !== data.you.memberId && m.status === 'active' && <a className="button quiet" href={`#/g/${groupId}/chat/${m.memberId}`}>Message {m.name}</a>}
              {org && m.status === 'waiting' && <button type="button" className="primary" onClick={() => act(api(`/api/groups/${groupId}/members/${m.memberId}/approve`, {}))}>Let {m.name} in</button>}
              {org && m.status === 'active' && m.memberId !== data.you.memberId && (
                <button type="button" className="quiet" onClick={() => api<{ secret: string }>(`/api/groups/${groupId}/members/${m.memberId}/new-phone`, {}).then((r) => setLink({ secret: r.secret, kind: 'new-phone', who: m.name }), (e) => setProblem(e.message))}>{m.name} has a new phone</button>
              )}
              {org && !m.organiser && (
                confirm === m.memberId ? (
                  <>
                    <button type="button" className="danger" onClick={() => act(api(`/api/groups/${groupId}/members/${m.memberId}/remove`, {}))}>Yes, remove {m.name}</button>
                    <button type="button" className="quiet" onClick={() => setConfirm(null)}>Keep</button>
                  </>
                ) : (
                  <button type="button" className="quiet" onClick={() => setConfirm(m.memberId)}>Remove</button>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
      {org ? (
        <form className="panel stack" onSubmit={(e) => {
          e.preventDefault();
          api<{ secret: string }>(`/api/groups/${groupId}/invites`, { name }).then((r) => { setLink({ secret: r.secret, kind: 'join', who: name }); setName(''); }, (err) => setProblem(err.message));
        }}>
          <label htmlFor="invite-name">Invite someone by name</label>
          <input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="Mary" />
          <button className="primary">Make an invite link</button>
        </form>
      ) : (
        <p className="muted-light">Only the organiser can add people.</p>
      )}
      {!org && (
        confirm === 'leave' ? (
          <div className="row">
            <button type="button" className="danger" onClick={() => api(`/api/groups/${groupId}/leave`, {}).then(() => (location.hash = '#/groups'))}>Yes, leave {data.group.name}</button>
            <button type="button" className="quiet" onClick={() => setConfirm(null)}>Stay</button>
          </div>
        ) : (
          <button type="button" className="quiet" onClick={() => setConfirm('leave')}>Leave this group</button>
        )
      )}
    </div>
  );
}

export function NewGame({ groupId, onStarted }: { groupId: string; onStarted: (id: string) => void }) {
  const { data, error } = useGroup(groupId);
  const [gameId, setGameId] = useState('twenty-five');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [computers, setComputers] = useState<('gentle' | 'sharp')[]>([]);
  const [pace, setPace] = useState<'live' | 'slow'>('live');
  const [problem, setProblem] = useState<string | null>(null);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p>Loading…</p>;
  const people = data.members.filter((m) => m.status === 'active');
  const chosen = picked ?? [data.you.memberId];
  const game = GAMES.find((g) => g.id === gameId)!;
  const total = chosen.length + (chosen.length >= 2 ? 0 : computers.length);
  const ok = total >= game.players.min && total <= game.players.max;

  return (
    <form className="stack" style={{ maxWidth: '40rem', margin: '0 auto' }} onSubmit={(e) => {
      e.preventDefault();
      api<{ id: string }>(`/api/groups/${groupId}/games`, { gameId, pace, seats: [...chosen, ...(chosen.length >= 2 ? [] : computers)] }).then((r) => onStarted(r.id), (err) => setProblem(err.message));
    }}>
      <GamePicker games={GAMES.filter((g) => g.players.max > 1)} value={gameId} kids={data.group.kids} onChange={setGameId} />
      <fieldset className="panel">
        <legend>Who’s playing?</legend>
        {people.map((m) => (
          <label key={m.memberId} className="choice">
            <input type="checkbox" checked={chosen.includes(m.memberId)} onChange={(e) => setPicked(e.target.checked ? [...chosen, m.memberId] : chosen.filter((x) => x !== m.memberId))} />
            <span>{m.memberId === data.you.memberId ? `${m.name} (you)` : m.name}</span>
          </label>
        ))}
        {chosen.length >= 2 ? (
          <p className="muted" style={{ marginTop: '0.8rem' }}>With two or more of you, it’s people only. The computer only minds a hand for someone who has stepped away.</p>
        ) : (
          <>
            <p style={{ marginTop: '0.8rem' }}>Computer players: {computers.length === 0 ? 'none' : computers.map((c) => (c === 'sharp' ? 'sharp' : 'gentle')).join(', ')}</p>
            <div className="row">
              <button type="button" onClick={() => setComputers([...computers, 'gentle'])}>+ A gentle computer</button>
              <button type="button" onClick={() => setComputers([...computers, 'sharp'])}>+ A sharp computer</button>
              {computers.length > 0 && <button type="button" className="quiet" onClick={() => setComputers(computers.slice(0, -1))}>Take one away</button>}
            </div>
          </>
        )}
      </fieldset>
      <fieldset className="panel">
        <legend>How fast?</legend>
        <label className="choice"><input type="radio" name="pace" checked={pace === 'live'} onChange={() => setPace('live')} /><span><strong>Now</strong>: everyone at the table together</span></label>
        <label className="choice"><input type="radio" name="pace" checked={pace === 'slow'} onChange={() => setPace('slow')} /><span><strong>Over a few days</strong>: play when it suits you. Reminders wait for your morning</span></label>
      </fieldset>
      {!ok && <p className="note">{gameName(game, data.group.kids)} needs {game.players.min} to {game.players.max} players. You have {total}.</p>}
      {problem && <p className="error" role="alert">{problem}</p>}
      <button className="primary wide" disabled={!ok}>Start {gameName(game, data.group.kids)} with {total} {total === 1 ? 'player' : 'players'}</button>
    </form>
  );
}

const TONES = [
  { value: 'clean', label: 'Clean', help: 'Suitable for children.' },
  { value: 'cheeky', label: 'Cheeky', help: 'Gentle slagging.' },
  { value: 'rude', label: 'Rude', help: 'Swearing and slagging about how you play, never who you are. Only if everyone at the table has chosen it too.' },
] as const;

export function GroupSettings({ groupId }: { groupId: string }) {
  const { data, error, reload } = useGroup(groupId);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<GroupData['group'] | null>(null);
  useEffect(() => { if (data) setDraft(data.group); }, [data]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data || !draft) return <p>Loading…</p>;
  if (!data.you.organiser) return <p>Only the organiser can change these.</p>;
  const setRule = (gid: string, id: string, value: string) =>
    setDraft({ ...draft, houseRules: { ...draft.houseRules, [gid]: { ...(draft.houseRules[gid] ?? {}), [id]: value } } });

  return (
    <form className="stack" style={{ maxWidth: '44rem', margin: '0 auto' }} onSubmit={(e) => {
      e.preventDefault();
      setSaved(false);
      api(`/api/groups/${groupId}`, { name: draft.name, tone: draft.tone, kids: draft.kids, houseRules: draft.houseRules }).then(() => { setSaved(true); void reload(); }, (err) => setProblem(err.message));
    }}>
      <div className="panel stack">
        <label htmlFor="gn">Group name</label>
        <input id="gn" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={40} required />
      </div>
      <fieldset className="panel">
        <legend>The dealer’s tone</legend>
        {TONES.map((t) => (
          <label key={t.value} className="choice">
            <input type="radio" name="tone" checked={draft.tone === t.value} onChange={() => setDraft({ ...draft, tone: t.value })} />
            <span><strong>{t.label}</strong>: {t.help}</span>
          </label>
        ))}
        <label className="choice"><input type="checkbox" checked={draft.kids} onChange={(e) => setDraft({ ...draft, kids: e.target.checked })} /><span><strong>Kids in the room</strong>: always clean, whatever else is chosen</span></label>
      </fieldset>
      {GAMES.filter((g) => g.players.max > 1).map((g) => (
        <details key={g.id} className="panel">
          <summary><strong>House rules: {gameName(g, draft.kids)}</strong></summary>
          {g.options.map((o) => (
            <div key={o.id} style={{ marginTop: '0.8rem' }}>
              <label htmlFor={`${g.id}-${o.id}`}>{o.label}</label>
              {o.help && <p className="muted" style={{ margin: '0 0 0.3rem' }}>{o.help}</p>}
              <select id={`${g.id}-${o.id}`} value={draft.houseRules[g.id]?.[o.id] ?? o.default} onChange={(e) => setRule(g.id, o.id, e.target.value)}>
                {o.choices.map((c) => <option key={c.value} value={c.value}>{c.label}{c.value === o.default ? ' (usual)' : ''}</option>)}
              </select>
            </div>
          ))}
        </details>
      ))}
      {problem && <p className="error" role="alert">{problem}</p>}
      {saved && <p className="note" role="status">Saved. New games use these rules.</p>}
      <button className="primary wide">Save</button>
    </form>
  );
}
