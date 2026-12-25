/** What people see of voice chat: a button at the top, a sheet with everything else, and a mark on whoever is in it. */
import { useState } from 'react';
import { Sheet } from '../ui/Sheet.tsx';
import type { Talker } from '../api.ts';
import { closeSheet, hearEveryone, join, leave, micOn, openSheet, setMic, useTalk, useTalkers } from './call.ts';

function Mic({ off = false }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
      {off && <path d="M4 3.5 20 20.5" strokeWidth="2.6" />}
    </svg>
  );
}
const Phone = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.4 11.4 0 0 0 .57 3.6 1 1 0 0 1-.25 1z" />
  </svg>
);

/** "Mary and you are in it". */
function whoIsIn(people: Talker[], me: string | null = null): string {
  const names = people.filter((p) => p.id !== me).map((p) => p.name);
  if (names.length < people.length) {
    if (!names.length) return 'Only you are in it so far';
    names.push('you');
  }
  if (!names.length) return 'Nobody is in it yet';
  if (names.length === 1) return `${names[0]} is in it`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are in it`;
}

/**
 * At the top of the screen. At the table it opens the sheet to join from, and after that it is the microphone itself, one
 * tap to talk and one to stop, because that is what's wanted in the middle of a game. Elsewhere it's there only while
 * you're in a voice chat, and opens the sheet.
 */
export function TalkButton({ groupId, atTable }: { groupId: string | null; atTable: boolean }) {
  const t = useTalk();
  const people = useTalkers(atTable && !t.groupId ? groupId : null);
  if (t.groupId && t.id) {
    if (t.blocked) return <button type="button" className="talk-button on" aria-label="Hear the voice chat" onClick={hearEveryone}><Phone /></button>;
    if (atTable && !t.listenOnly) {
      return (
        <button type="button" className={`talk-button${t.mic ? ' on' : ''}`} aria-label={t.mic ? 'Microphone on. Turn it off' : 'Microphone off. Turn it on'} onClick={() => void setMic(!t.mic)}>
          <Mic off={!t.mic} />
        </button>
      );
    }
    return (
      <button type="button" className={`talk-button${t.mic ? ' on' : ''}`} aria-label={`Voice chat, microphone ${t.mic ? 'on' : 'off'}`} onClick={() => openSheet(t.groupId!)}>
        <Mic off={!t.mic} />
      </button>
    );
  }
  if (!groupId || !atTable) return null;
  return (
    <button type="button" className="talk-button" aria-label={people.length ? `Voice chat, ${people.length} in it` : 'Voice chat'} onClick={() => openSheet(groupId)}>
      <Phone />
      {people.length > 0 && <span className="talk-count">{people.length}</span>}
    </button>
  );
}

/** On the group's page. */
export function TalkCard({ groupId }: { groupId: string }) {
  const t = useTalk();
  const people = useTalkers(groupId);
  return (
    <button type="button" className="wide talk-card" onClick={() => openSheet(groupId)}>
      <Phone />
      <span><strong>Voice chat</strong><span className="sub">{whoIsIn(people, t.id)}</span></span>
    </button>
  );
}

/** On somebody's place at the table while they're in the voice chat. It lights up as they speak. */
export function TalkMark({ memberId }: { memberId: string | null | undefined }) {
  const t = useTalk();
  const person = memberId && Object.values(t.talking).flatMap(({ people }) => people).find((p) => p.memberId === memberId);
  if (!person) return null;
  const mic = micOn(t, person);
  return (
    <span className={`talk-mark${mic ? ' on' : ''}${t.speaking.includes(person.id) ? ' speaking' : ''}`}>
      <Mic off={!mic} />
      <span className="sr-only">in the voice chat, microphone {mic ? 'on' : 'off'}</span>
    </span>
  );
}

function Someone({ p }: { p: Talker }) {
  const t = useTalk();
  const mic = micOn(t, p);
  const link = p.id === t.id ? 'connected' : t.links[p.id] ?? 'connecting';
  const how = link === 'connecting' ? 'connecting…' : link === 'stuck' ? 'can’t connect yet' : `microphone ${mic ? 'on' : 'off'}`;
  return (
    <li className={t.speaking.includes(p.id) ? 'speaking' : undefined}>
      <span className={`talk-mark${mic ? ' on' : ''}`}><Mic off={!mic} /></span>
      <strong>{p.id === t.id ? 'You' : p.name}</strong>
      <span className="muted">{how}</span>
    </li>
  );
}

function Joined({ people }: { people: Talker[] }) {
  const { mic, listenOnly, blocked, links } = useTalk();
  return (
    <>
      <ul className="talkers">{people.map((p) => <Someone key={p.id} p={p} />)}</ul>
      {Object.values(links).includes('stuck') && <p className="note">Some phones can’t reach each other over some networks. It keeps trying. Changing between Wi-Fi and mobile data often helps.</p>}
      {blocked && <button type="button" className="primary wide" onClick={hearEveryone}>Let me hear everyone</button>}
      {listenOnly && <p className="note">This phone hasn’t let The Snug use its microphone, so you can listen and not talk. If it doesn’t ask when you tap below, close The Snug, open it again and choose “Allow”.</p>}
      <button type="button" className={`wide${mic || blocked ? '' : ' primary'}`} onClick={() => void setMic(!mic)}>
        Turn my microphone {mic ? 'off' : 'on'}
      </button>
      <p className="muted center">{mic ? 'Everyone in the voice chat can hear you while The Snug is on your screen.' : `Nobody can hear you${listenOnly ? '' : ', even if your phone shows its microphone in use'}.`}</p>
      <button type="button" className="wide danger" onClick={leave}>Leave the voice chat</button>
    </>
  );
}

function NotJoined({ groupId, people }: { groupId: string; people: Talker[] }) {
  const { problem } = useTalk();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <p>Talk to each other while you play, like a phone call. Your microphone starts off, and nothing is recorded.</p>
      <p><strong>{whoIsIn(people)}.</strong></p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <button type="button" className="primary wide" disabled={busy} onClick={() => { setBusy(true); void join(groupId).finally(() => setBusy(false)); }}>{busy ? 'Joining…' : 'Join the voice chat'}</button>
      <p className="muted">Your phone will ask if The Snug may use the microphone. In the same room as someone who’s in it? Share one phone, or they’ll howl at each other.</p>
    </>
  );
}

export function TalkSheet() {
  const { sheet, groupId, id } = useTalk();
  const people = useTalkers(sheet);
  if (!sheet) return null;
  return (
    <Sheet title="Voice chat" onClose={closeSheet}>
      <div className="stack">{groupId === sheet && id ? <Joined people={people} /> : <NotJoined groupId={sheet} people={people} />}</div>
    </Sheet>
  );
}
