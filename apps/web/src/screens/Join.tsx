/** Getting in: only ever by a link made for you by name, used up by one tap on "Sit down". */
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { deviceLabel, otherWord, wordFor } from '../device.ts';
import { secretIn } from '../invite-link.ts';
import { inWords, useLeft } from '../ui/Left.tsx';

export function Welcome() {
  const here = wordFor(deviceLabel());
  const other = otherWord(deviceLabel());
  return (
    <div className="stack" style={{ maxWidth: '36rem', margin: '0 auto' }}>
      <div className="panel">
        <h2>Welcome to The Snug</h2>
        <p>A private card room for family and friends. There are no adverts, no strangers and nothing to buy.</p>
        <p>To come in, you need an invite link sent to you by someone in your family or group. Tap the link, or copy it and paste it here.</p>
        <PasteInvite />
      </div>
      <div className="panel stack">
        <h2>Already play on your {other}?</h2>
        <p>Open The Snug on your {other}, and tap “Use my {here} too”. It shows you a code to scan with this {here}.</p>
        <a className="button wide" href="#/both">Show me how</a>
      </div>
      <a className="button wide" href="#/solo">Play the computer while you wait</a>
      <p className="muted-light">The Snug never asks for money, passwords or codes.</p>
    </div>
  );
}

/** For someone whose link opens in another browser, or who has The Snug on their Home Screen: each keeps its own sign-in. */
function PasteInvite() {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);

  function open(e: React.FormEvent) {
    e.preventDefault();
    const secret = secretIn(text);
    if (secret) location.hash = `#/join/${secret}`;
    else setWrong(true);
  }

  return (
    <form className="stack" onSubmit={open}>
      <div>
        <label htmlFor="invite-link">Your invite link</label>
        <input
          id="invite-link" value={text} placeholder="Paste it here" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          aria-invalid={wrong} aria-describedby={wrong ? 'invite-link-wrong' : undefined}
          onChange={(e) => { setText(e.target.value); setWrong(false); }}
        />
      </div>
      {wrong && <p id="invite-link-wrong" className="error" role="alert">There’s no invite link in that. Copy the whole message you were sent and paste it here.</p>}
      <button type="submit" className="primary wide" disabled={!text.trim()}>Open my invite</button>
    </form>
  );
}

/** The Home Screen app has no back button of its own. */
const TryAnother = () => <a className="button wide" href="#/">Back to the front door</a>;

export function Waiting({ what, name }: { what: 'phone' | 'own' | 'group'; name?: string }) {
  const here = wordFor(deviceLabel());
  const other = otherWord(deviceLabel());
  return (
    <div className="panel" role="status">
      <h2>Nearly there</h2>
      {what === 'own' ? (
        <p>Open The Snug on your {other}, or wherever you already play, and tap <strong>“Yes, that’s my {here}”</strong>. This page will open by itself when you do.</p>
      ) : what === 'phone' ? (
        <p>This {here} is waiting for the organiser of your group to say it’s yours. This page will open by itself when they do.</p>
      ) : (
        <p>You’re waiting for the organiser of {name} to let you in. This page will open by itself when they do.</p>
      )}
      <p><a href="#/solo">Play the computer while you wait</a></p>
    </div>
  );
}

interface Invite {
  kind: 'owner' | 'join' | 'new-phone' | 'device';
  name: string;
  group: string | null;
  by: string | null;
  /** The name of the person this phone already belongs to in that group. */
  already: string | null;
  left: number;
}

export function Join({ secret, onDone }: { secret: string; onDone: () => void }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Looking doesn't use the invite up, so a link preview can't spend it.
    api<Invite>(`/api/invites/${encodeURIComponent(secret)}`).then(setInvite, (e) => setError(e.message));
  }, [secret]);

  if (error) return <div className="panel stack"><h2>That link doesn’t work</h2><p>{error}</p><TryAnother /></div>;
  if (!invite) return <p>Checking your invite…</p>;
  return <Ready invite={invite} secret={secret} onDone={onDone} onError={setError} />;
}

function Ready({ invite, secret, onDone, onError }: { invite: Invite; secret: string; onDone: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const left = useLeft(invite.left);
  const here = wordFor(deviceLabel());

  async function sit() {
    setBusy(true);
    try {
      await api(`/api/invites/${encodeURIComponent(secret)}/sit`, { device: deviceLabel() });
      onDone();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  if (invite.already) {
    return (
      <div className="panel stack">
        <h2>This link is for {invite.name}</h2>
        {invite.kind === 'device'
          ? <p>{invite.already === invite.name ? `You already play on this ${here}` : `This ${here} is already ${invite.already}’s`}. Open the link on the other device, not this one. It hasn’t been used up.</p>
          : <p>This phone is already {invite.already}’s, and each phone is one person. Open the link on {invite.kind === 'join' ? `${invite.name}’s phone` : 'the new phone, not this one'}. It hasn’t been used up.</p>}
        <a className="button primary wide" href="#/">Go to The Snug</a>
      </div>
    );
  }
  // Going by what the server said was left. It has the last word if someone taps right at the end.
  if (left === 0) return <div className="panel stack"><h2>That link has run out</h2><p>Ask {invite.by ?? 'whoever sent it'} for a new one. It only takes them a tap.</p><TryAnother /></div>;

  const heading = {
    owner: 'Set up The Snug',
    join: `${invite.name}, you’re invited`,
    'new-phone': `A new phone for ${invite.name}`,
    device: `${invite.name}, play on this ${here} too`,
  }[invite.kind];
  const text = {
    owner: 'This link makes you the owner of this Snug. It works once.',
    join: `${invite.by ?? 'Someone'} has invited you to ${invite.group ?? 'their group'}. Tap “Sit down” to come in. They’ll then let you in.`,
    'new-phone': `This puts ${invite.name} back in ${invite.group ?? 'the group'} on this phone, once the organiser says yes.`,
    device: `Tap “Sit down”. Then tap “Yes, that’s my ${here}” on your ${otherWord(deviceLabel())}, or wherever you already play.`,
  }[invite.kind];

  return (
    <div className="panel stack" style={{ maxWidth: '36rem', margin: '0 auto' }}>
      <h2>{heading}</h2>
      <p>{text}</p>
      {invite.kind === 'join' && <p className="note">{left > 3_600_000 ? `You have ${inWords(left)} to do this.` : <>You have <strong role="timer">{inWords(left)}</strong> to sit down.</>}</p>}
      <p className="muted">No password, email or phone number needed. There are no adverts and nothing to buy.</p>
      <button type="button" className="primary wide" disabled={busy} onClick={sit}>Sit down</button>
    </div>
  );
}
