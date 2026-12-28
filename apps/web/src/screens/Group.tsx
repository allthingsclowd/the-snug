/** A group: its games on top, its chat below. Side by side on a tablet. */
import { useEffect, useRef, useState } from 'react';
import { MAX_TEXT, QUICK_REPLIES, lengthOf, segments } from '@snug/messages';
import type { Message } from '@snug/messages';
import { api, whyNoGroup, onLive } from '../api.ts';
import { TalkCard } from '../talk/Talk.tsx';
import { Awaiting } from './GroupAdmin.tsx';

interface GroupData {
  group: { id: string; name: string; tone: string; kids: boolean; talk: boolean };
  you: { memberId: string; organiser: boolean };
  members: { memberId: string; name: string; status: string; organiser: boolean }[];
  invites: { id: string; name: string; state: 'awaiting' | 'expired' | 'joined'; left: number }[];
  games: { id: string; name: string; pace: string; turn: string[]; over: boolean; result: string | null; last: string | null; seats: { memberId: string | null; name: string }[] }[];
}

export function GroupPage({ groupId, withMember, tick, offer }: { groupId: string; withMember: string | null; tick: number; offer?: React.ReactNode }) {
  const [data, setData] = useState<GroupData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<GroupData>(`/api/groups/${groupId}`).then(setData, (e) => setError(whyNoGroup(e)));
  useEffect(() => void load(), [groupId, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p>Opening the group…</p>;
  const nameOf = (m: string) => (m === data.you.memberId ? 'You' : data.members.find((x) => x.memberId === m)?.name ?? 'Someone who left');
  const running = data.games.filter((g) => !g.over);
  const finished = data.games.filter((g) => g.over).slice(0, 5);

  return (
    <div className="group-page">
      <section aria-labelledby="games-h" className="stack">
        <h2 id="games-h">Games</h2>
        <Awaiting groupId={groupId} data={data} onChange={() => void load()} />
        {running.length === 0 && <p className="muted-light">No game running yet.</p>}
        <ul className="games">
          {running.map((g) => {
            const yours = g.turn.includes(data.you.memberId);
            const playing = g.seats.some((s) => s.memberId === data.you.memberId);
            return (
              <li key={g.id}>
                <a className="button group-link" href={`#/game/${g.id}`}>
                  <span className="name">
                    <span>{g.name}{g.pace === 'slow' ? ' · over a few days' : ''}</span>
                    {yours ? <span className="badge go">Your go</span> : g.pace === 'live' ? <span className="badge">Live</span> : null}
                  </span>
                  <span className="sub">{g.last ?? 'Just started'}{!yours && g.turn.length ? ` · waiting for ${g.turn.map(nameOf).join(', ')}` : ''}{playing ? '' : ' · watch'}</span>
                </a>
              </li>
            );
          })}
        </ul>
        <a className="button primary wide" href={`#/g/${groupId}/new`}>Start a game</a>
        {offer}
        {data.group.talk && <TalkCard groupId={groupId} />}
        {finished.length > 0 && (
          <details className="panel">
            <summary>Finished games</summary>
            <ul>{finished.map((g) => <li key={g.id}>{g.name}: {g.result ?? 'finished'}</li>)}</ul>
          </details>
        )}
        <div className="row">
          <a className="button quiet" href={`#/g/${groupId}/people`}>People ({data.members.filter((m) => m.status === 'active').length})</a>
          {data.you.organiser && <a className="button quiet" href={`#/g/${groupId}/settings`}>Group settings</a>}
          {!data.group.kids && (
            <button type="button" className="quiet" onClick={() => api(`/api/groups/${groupId}/kids`, {}).then(() => setData({ ...data, group: { ...data.group, kids: true } }))}>Kids in the room</button>
          )}
        </div>
        {data.group.kids && <p className="note">Kids in the room: the dealer keeps it clean.</p>}
      </section>
      <Chat data={data} withMember={withMember} nameOf={nameOf} />
    </div>
  );
}

function Text({ text }: { text: string }) {
  // Links are shown as plain text and never open.
  return <>{segments(text).map((s, i) => (s.t === 'link' ? <span key={i} className="link">{s.text}</span> : <span key={i}>{s.text}</span>))}</>;
}

function readAloud(text: string): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-IE';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

type Act = (what: 'edit' | 'delete', m: Message, text?: string) => Promise<boolean>;

/** One message. Your own can be changed or deleted, and the organiser can delete anyone's from the group's chat. */
function Said({ m, name, mine, canDelete, act }: { m: Message; name: string; mine: boolean; canDelete: boolean; act: Act }) {
  const [doing, setDoing] = useState<'edit' | 'delete' | null>(null);
  const [text, setText] = useState(m.text);
  const [busy, setBusy] = useState(false);
  const about = m.text.slice(0, 40);
  const run = async (what: 'edit' | 'delete') => {
    setBusy(true);
    if (await act(what, m, text)) setDoing(null);
    setBusy(false);
  };
  return (
    <li className={`msg${mine ? ' mine' : ''}${m.dealer ? ' dealer' : ''}`}>
      <div className="who">
        {m.dealer ? <><span className="badge brass">Dealer</span> The dealer</> : name}
        <span className="muted" style={{ fontWeight: 400 }}>{new Date(m.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}{m.edited ? ' · changed' : ''}</span>
      </div>
      {doing === 'edit' ? (
        <form className="change" onSubmit={(e) => { e.preventDefault(); void run('edit'); }}>
          <label htmlFor={`edit-${m.id}`} className="sr-only">Change your message</label>
          <textarea id={`edit-${m.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_TEXT * 2} autoFocus />
          <div className="does">
            <button className="primary" disabled={busy || !text.trim() || lengthOf(text) > MAX_TEXT}>Save</button>
            <button type="button" onClick={() => setDoing(null)}>Cancel</button>
          </div>
        </form>
      ) : <div className="text"><Text text={m.text} /></div>}
      {doing === 'delete' && (
        <div className="does">
          <button type="button" className="danger" disabled={busy} onClick={() => void run('delete')}>Yes, delete it</button>
          <button type="button" onClick={() => setDoing(null)}>Keep it</button>
        </div>
      )}
      {doing === null && (
        <div className="does">
          <button type="button" className="quiet" onClick={() => readAloud(m.text)} aria-label={`Read aloud: ${about}`}>Read aloud</button>
          {mine && <button type="button" className="quiet" onClick={() => { setText(m.text); setDoing('edit'); }} aria-label={`Change: ${about}`}>Change</button>}
          {(mine || canDelete) && <button type="button" className="quiet" onClick={() => setDoing('delete')} aria-label={`Delete: ${about}`}>Delete</button>}
        </div>
      )}
    </li>
  );
}

/** Puts a message in the list, or in place of the one it changes. A change to one that isn't showing is left alone: it's older, or gone. */
const put = (list: Message[], m: Message): Message[] => (list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : m.edited ? list : [...list, m]);

function Chat({ data, withMember, nameOf }: { data: GroupData; withMember: string | null; nameOf: (m: string) => string }) {
  const groupId = data.group.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const others = data.members.filter((m) => m.status === 'active' && m.memberId !== data.you.memberId);
  const thread = withMember ? `?with=${encodeURIComponent(withMember)}` : '';

  useEffect(() => {
    let alive = true;
    const load = () => api<{ messages: Message[] }>(`/api/groups/${groupId}/messages${thread}`).then((r) => {
      if (!alive) return;
      setMessages(r.messages);
      void api(`/api/groups/${groupId}/read`, { with: withMember });
    }, (e) => setError(e.message));
    void load();
    const off = onLive((m) => {
      if (m.t === 'message' && m.groupId === groupId) {
        const msg = m.message as Message;
        const inThread = withMember === null ? msg.to === null : (msg.to === withMember || msg.from === withMember) && msg.to !== null;
        if (inThread) setMessages((list) => put(list, msg));
      }
      if (m.t === 'message-gone' && m.groupId === groupId) setMessages((list) => list.filter((x) => x.id !== m.id));
      if (m.t === 'ready') void load();
    });
    return () => {
      alive = false;
      off();
    };
  }, [groupId, withMember, thread]);

  // Down to the newest when there's a new one, and not when an old one is changed or deleted.
  const last = Math.max(0, ...messages.map((m) => m.at));
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);

  async function send(body: { text?: string; quick?: string }) {
    setError(null);
    // Clear the box at once, so what's typed while this is on its way is kept. If it doesn't get there, put it back.
    if (body.text !== undefined) setText('');
    try {
      const msg = await api<Message>(`/api/groups/${groupId}/messages`, { ...body, to: withMember });
      setMessages((l) => put(l, msg));
    } catch (e) {
      if (body.text !== undefined) setText((now) => now || body.text!);
      setError((e as Error).message);
    }
  }

  const act: Act = async (what, m, words) => {
    setError(null);
    try {
      const path = `/api/groups/${groupId}/messages/${m.id}/${what}`;
      const where = { at: m.at, with: withMember };
      if (what === 'edit') {
        const changed = await api<Message>(path, { ...where, text: words });
        setMessages((l) => put(l, changed));
      } else {
        await api(path, where);
        setMessages((l) => l.filter((x) => x.id !== m.id));
      }
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const count = lengthOf(text);
  return (
    <section className="panel chat" aria-labelledby="chat-h">
      <h2 id="chat-h" style={{ margin: 0 }}>{withMember ? `Just you and ${nameOf(withMember)}` : 'Chat'}</h2>
      <div className="row">
        <label htmlFor="to" style={{ margin: 0 }}>To</label>
        <select id="to" value={withMember ?? ''} onChange={(e) => (location.hash = e.target.value ? `#/g/${groupId}/chat/${e.target.value}` : `#/g/${groupId}`)} style={{ width: 'auto', flex: 1 }}>
          <option value="">Everyone in {data.group.name}</option>
          {others.map((m) => <option key={m.memberId} value={m.memberId}>Just {m.name}</option>)}
        </select>
      </div>
      <ol className="messages" ref={list} aria-live="polite">
        {messages.length === 0 && <li className="muted">No messages yet. Say hello!</li>}
        {messages.map((m) => (
          <Said key={m.id} m={m} name={nameOf(m.from)} mine={m.from === data.you.memberId} canDelete={data.you.organiser && withMember === null} act={act} />
        ))}
      </ol>
      <div className="quick" aria-label="Quick replies">
        {QUICK_REPLIES.map((q) => <button key={q.id} type="button" onClick={() => send({ quick: q.id })}>{q.text}</button>)}
      </div>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send({ text }); }}>
        <label htmlFor="msg" className="sr-only">Your message</label>
        <textarea id="msg" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" maxLength={MAX_TEXT * 2} />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className={count > MAX_TEXT ? 'error' : 'muted'}>{count} of {MAX_TEXT}</span>
          <button className="primary" disabled={!text.trim() || count > MAX_TEXT}>Send{withMember ? ` to ${nameOf(withMember)}` : ''}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
      <p className="muted" style={{ fontSize: '0.85rem' }}>Messages aren’t locked end to end yet: whoever runs The Snug could read them.</p>
    </section>
  );
}
