/** People in a group, starting a game, and the group's settings. */
import { useEffect, useState } from 'react';
import { GAMES, gameName } from '@snug/engine';
import { GamePicker } from '../ui/GamePicker.tsx';
import { Left, inWords, useLeft } from '../ui/Left.tsx';
import { Qr } from '../ui/Qr.tsx';
import { api, whyNoGroup } from '../api.ts';

interface Member { memberId: string; name: string; status: string; organiser: boolean }
interface GroupData {
  group: { id: string; name: string; tone: 'clean' | 'cheeky' | 'rude'; kids: boolean; talk: boolean; houseRules: Record<string, Record<string, string>> };
  you: { memberId: string; organiser: boolean; canRemove: boolean };
  members: Member[];
  invites: { id: string; name: string; state: 'awaiting' | 'expired' | 'joined'; left: number }[];
}

function useGroup(groupId: string, tick = 0) {
  const [data, setData] = useState<GroupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = () => api<GroupData>(`/api/groups/${groupId}`).then(setData, (e) => setError(whyNoGroup(e)));
  useEffect(() => void reload(), [groupId, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload };
}

interface Link { id?: string; secret: string; left: number; kind: 'join' | 'new-phone' | 'device'; who: string }

/** The message to send. WhatsApp and Messages open with it ready; the person sending picks who it goes to. */
const invitation = (who: string, link: string, left: number): string =>
  `${who}, you’re invited to play cards in The Snug. Open this ${left > 3_600_000 ? 'within a week' : `in the next ${Math.round(left / 60_000)} minutes`} and tap “Sit down”: ${link}`;

function LinkCard({ secret, left, kind, who, onAgain }: Link & { onAgain?: () => void }) {
  const link = `${location.origin}/#/join/${secret}`;
  const [copied, setCopied] = useState(false);
  const now = useLeft(left);
  const text = encodeURIComponent({
    join: invitation(who, link, left),
    'new-phone': `${who}, this puts you back in The Snug on your new phone: ${link}`,
    device: `${who}, open this on your iPad or tablet, not on your phone, and tap “Sit down”. Then open The Snug on your phone and tap “Yes”: ${link}`,
  }[kind]);
  const on = kind === 'device' ? 'tablet' : 'phone';

  if (now === 0) {
    return (
      <div className="panel stack" role="status">
        <h3>{who}’s link ran out</h3>
        <p>Nobody used it, and it no longer works.</p>
        {onAgain && <button type="button" className="primary" onClick={onAgain}>Make {who} a new link</button>}
      </div>
    );
  }
  return (
    <div className="panel stack">
      <h3>{{ join: `An invite for ${who}`, 'new-phone': `A new-phone link for ${who}`, device: `A tablet for ${who}` }[kind]}</h3>
      <p>{kind === 'join' && <><strong>Awaiting {who}: {inWords(now)} left.</strong> </>}Send it to {who} only. It works once, on {who}’s own {on} and not this one.</p>
      {kind === 'device' && <p>{who} opens it on the tablet, then says yes on their phone. The phone goes on working, and any game is on both.</p>}
      <div className="row">
        <a className="button primary" href={`https://wa.me/?text=${text}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className="button primary" href={`sms:?&body=${text}`}>Text message</a>
        <button type="button" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy the link'}</button>
      </div>
      <p>Together? {who} can point their {on}’s camera at this.</p>
      <Qr link={link} />
    </div>
  );
}

/** Who is still to come: links not used yet, and people at the door for the organiser to let in. */
export function Awaiting({ groupId, data, onChange }: { groupId: string; data: Pick<GroupData, 'members' | 'invites'> & { you: { organiser: boolean } }; onChange: () => void }) {
  const door = data.you.organiser ? data.members.filter((m) => m.status === 'waiting') : [];
  const awaited = data.invites.filter((i) => i.state === 'awaiting');
  if (!door.length && !awaited.length) return null;
  return (
    <ul className="links awaiting" aria-label="Still to come">
      {door.map((m) => (
        <li key={m.memberId} className="row" style={{ justifyContent: 'space-between' }}>
          <span><strong>{m.name}</strong> is at the door</span>
          <button type="button" className="primary" onClick={() => api(`/api/groups/${groupId}/members/${m.memberId}/approve`, {}).then(onChange, onChange)}>Let {m.name} in</button>
        </li>
      ))}
      {awaited.map((i) => <li key={i.id}>Awaiting <strong>{i.name}</strong> · <Left left={i.left} over="their link ran out" /></li>)}
    </ul>
  );
}

export function People({ groupId, tick }: { groupId: string; tick: number }) {
  const { data, error, reload } = useGroup(groupId, tick);
  const [name, setName] = useState('');
  const [life, setLife] = useState<'now' | 'week'>('now');
  const [link, setLink] = useState<Link | null>(null);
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

  const invite = (who: string, replaces?: string) => {
    setProblem(null);
    return api<{ id: string; secret: string; left: number }>(`/api/groups/${groupId}/invites`, { name: who, life, replaces })
      .then((r) => { setLink({ ...r, kind: 'join', who }); setName(''); void reload(); }, (e) => setProblem(e.message));
  };
  // Once they've sat down, the link is done with.
  const showLink = link && !data.invites.some((i) => i.id === link.id && i.state === 'joined') ? link : null;

  return (
    <div className="stack" style={{ maxWidth: '42rem', margin: '0 auto' }}>
      {problem && <p className="error" role="alert">{problem}</p>}
      {showLink && <LinkCard key={showLink.secret} {...showLink} onAgain={showLink.kind === 'join' ? () => void invite(showLink.who, showLink.id) : undefined} />}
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
                <button type="button" className="quiet" onClick={() => api<{ secret: string }>(`/api/groups/${groupId}/members/${m.memberId}/new-phone`, {}).then((r) => setLink({ secret: r.secret, left: 7 * 86_400_000, kind: 'new-phone', who: m.name }), (e) => setProblem(e.message))}>{m.name} has a new phone</button>
              )}
              {org && m.status === 'active' && m.memberId !== data.you.memberId && (
                <button type="button" className="quiet" onClick={() => { setProblem(null); api<{ secret: string; left: number }>(`/api/groups/${groupId}/members/${m.memberId}/device`, {}).then((r) => setLink({ ...r, kind: 'device', who: m.name }), (e) => { setLink(null); setProblem(e.message); }); }}>Add a tablet for {m.name}</button>
              )}
              {data.you.canRemove && m.memberId !== data.you.memberId && (
                <Remove m={m} members={data.members} asking={confirm === m.memberId} ask={(yes) => setConfirm(yes ? m.memberId : null)} onYes={() => act(api(`/api/groups/${groupId}/members/${m.memberId}/remove`, {}))} />
              )}
            </div>
          </li>
        ))}
      </ul>
      {org && data.invites.length > 0 && (
        <section className="panel stack" aria-labelledby="links-h">
          <h3 id="links-h">Links you’ve made</h3>
          <ul className="links">
            {data.invites.map((i) => (
              <li key={i.id} className="row" style={{ justifyContent: 'space-between' }}>
                <span><strong>{i.name}</strong> · {i.state === 'joined' ? 'Used' : i.state === 'expired' ? 'Ran out' : <Left left={i.left} />}</span>
                {i.state !== 'joined' && (
                  <span className="row">
                    <button type="button" className="quiet" aria-label={`A new link for ${i.name}`} onClick={() => void invite(i.name, i.id)}>New link</button>
                    <button type="button" className="quiet" aria-label={`Cancel ${i.name}’s link`} onClick={() => { if (link?.id === i.id) setLink(null); act(api(`/api/groups/${groupId}/invites/${i.id}/cancel`, {})); }}>{i.state === 'expired' ? 'Clear' : 'Cancel'}</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {org ? (
        <form className="panel stack" onSubmit={(e) => {
          e.preventDefault();
          void invite(name);
        }}>
          <label htmlFor="invite-name">Invite someone by name</label>
          <input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="Mary" />
          <fieldset className="plain">
            <legend>How long should it last?</legend>
            <label className="choice"><input type="radio" name="life" checked={life === 'now'} onChange={() => setLife('now')} /><span><strong>4 minutes</strong>: they’re ready to play now</span></label>
            <label className="choice"><input type="radio" name="life" checked={life === 'week'} onChange={() => setLife('week')} /><span><strong>A week</strong>: they’ll get to it later</span></label>
          </fieldset>
          <button className="primary">Make an invite link</button>
        </form>
      ) : (
        <p className="muted-light">Only the organiser can add people.</p>
      )}
      {org && (
        <details className="panel">
          <summary>Finished with this group?</summary>
          <div className="stack" style={{ marginTop: '0.8rem' }}>
            {data.members.some((m) => m.status === 'active' && !m.organiser) && <p>To leave, hand the group to someone else first. They become the organiser, and you stay in it until you leave.</p>}
            {data.members.filter((m) => m.status === 'active' && !m.organiser).map((m) => (confirm === `hand-${m.memberId}` ? (
              <div key={m.memberId} className="stack">
                <p className="note">{m.name} will decide who’s in the group and how it’s run. You can’t take it back yourself. Links you’ve made that haven’t been used stop working, and a new phone still waiting to be let in needs a new link from {m.name}.</p>
                <div className="row">
                  <button type="button" className="danger" onClick={() => act(api(`/api/groups/${groupId}/members/${m.memberId}/organiser`, {}).then(() => { setLink(null); setPhones([]); }))}>Yes, hand it to {m.name}</button>
                  <button type="button" className="quiet" onClick={() => setConfirm(null)}>Stay organiser</button>
                </div>
              </div>
            ) : <button key={m.memberId} type="button" className="quiet" onClick={() => setConfirm(`hand-${m.memberId}`)}>Hand the group to {m.name}</button>))}
            <CloseGroup name={data.group.name} members={data.members} asking={confirm === 'close'} ask={(yes) => setConfirm(yes ? 'close' : null)} onYes={() => { setProblem(null); void api(`/api/groups/${groupId}/close`, { close: true }).then(() => (location.hash = '#/groups'), (e) => setProblem(e.message)); }} />
          </div>
        </details>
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

/** Takes someone out of a group, once you've said you're sure, and says what becomes of a group whose organiser goes. */
function Remove({ m, members, from, asking, ask, onYes }: { m: Member; members: Member[]; from?: string; asking: boolean; ask: (yes: boolean) => void; onYes: (closes: boolean) => void }) {
  const closes = m.organiser && !members.some((x) => x.status === 'active' && x !== m);
  if (!asking) return <button type="button" className="quiet" aria-label={from && `Remove ${m.name} from ${from}`} onClick={() => ask(true)}>Remove</button>;
  return (
    <span className="row">
      {m.organiser && <span className="muted">{closes ? 'Nobody else is in it, so the group will close, and its games and messages will go.' : 'Someone else in the group becomes its organiser.'}</span>}
      <button type="button" className="danger" onClick={() => onYes(closes)}>Yes, remove {m.name}</button>
      <button type="button" className="quiet" onClick={() => ask(false)}>Keep</button>
    </span>
  );
}

/** Closes a group for everyone in it, once you've said you're sure. */
function CloseGroup({ name, members, asking, ask, onYes }: { name: string; members: Member[]; asking: boolean; ask: (yes: boolean) => void; onYes: () => void }) {
  if (!asking) return <button type="button" className="quiet" onClick={() => ask(true)}>Close {name}</button>;
  return (
    <div className="stack">
      <p className="note">This closes {name} for everyone in it: {members.map((m) => m.name).join(', ')}. Its games and all its messages, private ones too, go for good.</p>
      <div className="row">
        <button type="button" className="danger" onClick={onYes}>Yes, close {name}</button>
        <button type="button" className="quiet" onClick={() => ask(false)}>Keep it</button>
      </div>
    </div>
  );
}

/** For whoever runs The Snug: everyone, in every group, with a way to put them out. */
export function AllGroups({ tick }: { tick: number }) {
  const [groups, setGroups] = useState<{ id: string; name: string; members: (Member & { you: boolean })[] }[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = () => api('/api/all-groups').then(setGroups, (e) => setProblem(e.message));
  useEffect(() => void load(), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!groups) return problem ? <p className="error" role="alert">{problem}</p> : <p>Loading…</p>;
  const done = (p: Promise<unknown>) => {
    setProblem(null);
    void p.catch((e) => setProblem(e.message)).then(() => { setConfirm(null); void load(); });
  };
  const close = (groupId: string) => done(api(`/api/groups/${groupId}/close`, { close: true }));
  const remove = (groupId: string, memberId: string, closes: boolean) => done(api(`/api/groups/${groupId}/members/${memberId}/remove`, { close: closes }));
  return (
    <div className="stack" style={{ maxWidth: '42rem', margin: '0 auto' }}>
      <p>You run The Snug, so you can remove anyone from any group, or close it. You can’t see the chat or games of groups you’re not in.</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      {groups.map((g) => (
        <section key={g.id} className="panel stack" aria-label={g.name}>
          <h2 style={{ margin: 0 }}>{g.name}</h2>
          <ul className="links">
            {g.members.map((m) => (
              <li key={m.memberId} className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row"><strong>{m.you ? `${m.name} (you)` : m.name}</strong>{m.organiser && <span className="badge">Organiser</span>}{m.status === 'waiting' && <span className="badge go">Waiting</span>}</span>
                {!m.you && <Remove m={m} members={g.members} from={g.name} asking={confirm === m.memberId} ask={(yes) => setConfirm(yes ? m.memberId : null)} onYes={(closes) => remove(g.id, m.memberId, closes)} />}
              </li>
            ))}
          </ul>
          <CloseGroup name={g.name} members={g.members} asking={confirm === g.id} ask={(yes) => setConfirm(yes ? g.id : null)} onYes={() => close(g.id)} />
        </section>
      ))}
    </div>
  );
}

export function NewGame({ groupId, tick, onStarted }: { groupId: string; tick: number; onStarted: (id: string) => void }) {
  const { data, error, reload } = useGroup(groupId, tick);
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
        <Awaiting groupId={groupId} data={data} onChange={() => void reload()} />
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
      api(`/api/groups/${groupId}`, { name: draft.name, tone: draft.tone, kids: draft.kids, talk: draft.talk, houseRules: draft.houseRules }).then(() => { setSaved(true); void reload(); }, (err) => setProblem(err.message));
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
      <fieldset className="panel">
        <legend>Talking to each other</legend>
        <label className="choice"><input type="checkbox" checked={draft.talk} onChange={(e) => setDraft({ ...draft, talk: e.target.checked })} /><span><strong>Voice chat</strong>: people in this group can talk while they play, like a phone call. Nobody has to join it, and nothing is recorded. The voices go from phone to phone, so someone who knew how could find another person’s internet address.</span></label>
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
