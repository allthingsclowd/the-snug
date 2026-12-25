/** What people see of voice chat: a button at the top, a sheet with everything else, and a mark on whoever is in it. */
import { Sheet } from '../ui/Sheet.tsx';
import type { Talker } from '../api.ts';
import { closeSheet, hearEveryone, join, leave, micOn, openSheet, problemRead, setMic, useTalk, useTalkers } from './call.ts';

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
 * you're in a voice chat, and opens the sheet. The number is how many others are in it, at this table or not, and lights
 * up as one of them speaks.
 */
export function TalkButton({ here, groupId, atTable, nameOf }: {
  /** The group whose page or table this is. Null while that isn't known yet, or if it's nobody's. */
  here: string | null;
  /** The same, if it has voice chat. */
  groupId: string | null;
  atTable: boolean;
  nameOf: (groupId: string) => string;
}) {
  const t = useTalk();
  const people = useTalkers(atTable && !t.groupId ? groupId : null);
  if (t.groupId && t.id) {
    if (t.blocked) return <button type="button" className="talk-button on" aria-label="Hear the voice chat" onClick={hearEveryone}><Phone /></button>;
    const others = (t.talking[t.groupId]?.people ?? []).filter((p) => p.id !== t.id);
    const now = t.mic ? 'on' : 'off';
    // Any other table is no place to talk to this group by mistake, so there it opens the sheet, which says whose it is.
    const itself = atTable && !t.listenOnly && here === t.groupId;
    const count = others.length ? `, ${others.length} ${others.length === 1 ? 'other' : 'others'} in the voice chat` : '';
    return (
      <button
        type="button" className={`talk-button${t.mic ? ' on' : ''}`} onClick={() => (itself ? void setMic(!t.mic) : openSheet(t.groupId!))}
        aria-label={itself ? `Microphone ${now}${count}. Turn it ${t.mic ? 'off' : 'on'}` : `Voice chat with ${nameOf(t.groupId)}, microphone ${now}`}
      >
        <Mic off={!t.mic} />
        {others.length > 0 && <span className={`talk-count${others.some((p) => t.speaking.includes(p.id)) ? ' speaking' : ''}`}>{others.length}</span>}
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

function Joined({ people, instead }: { people: Talker[]; instead: { id: string; name: string } | null }) {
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
      {instead && <button type="button" className="wide" onClick={() => { openSheet(instead.id); void join(instead.id); }}>Join “{instead.name}” instead</button>}
      <button type="button" className="wide danger" onClick={leave}>Leave the voice chat</button>
    </>
  );
}

function NotJoined({ groupId, people }: { groupId: string; people: Talker[] }) {
  const t = useTalk();
  const joining = t.groupId === groupId;
  return (
    <>
      <p>Talk to each other while you play, like a phone call. Your microphone starts off, and nothing is recorded.</p>
      <p><strong>{whoIsIn(people)}.</strong></p>
      {t.problem && <p className="error" role="alert">{t.problem}</p>}
      <button type="button" className="primary wide" disabled={joining} onClick={() => void join(groupId)}>{joining ? 'Joining…' : 'Join the voice chat'}</button>
      <p className="muted">Your phone will ask if The Snug may use the microphone. In the same room as someone who’s in it? Share one phone, or they’ll howl at each other.</p>
    </>
  );
}

/** `here` is the group on show, if it has voice chat. The sheet may be about another. */
export function TalkSheet({ here, nameOf }: { here: string | null; nameOf: (groupId: string) => string }) {
  const { sheet, groupId, id } = useTalk();
  const people = useTalkers(sheet);
  if (!sheet) return null;
  const instead = here && here !== sheet ? { id: here, name: nameOf(here) } : null;
  return (
    <Sheet title={`Voice chat: ${nameOf(sheet)}`} onClose={closeSheet}>
      <div className="stack">{groupId === sheet && id ? <Joined people={people} instead={instead} /> : <NotJoined groupId={sheet} people={people} />}</div>
    </Sheet>
  );
}

/** Why it stopped, when nobody here stopped it. Otherwise somebody would go on talking to no one. */
export function TalkStopped() {
  const { problem, sheet } = useTalk();
  if (!problem || sheet) return null;
  return (
    <div className="note row talk-stopped" role="alert">
      <span>The voice chat has stopped here. {problem}</span>
      <button type="button" className="quiet" onClick={problemRead}>OK</button>
    </div>
  );
}
