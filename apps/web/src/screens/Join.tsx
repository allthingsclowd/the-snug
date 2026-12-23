/** Getting in: only ever by a link made for you by name, used up by one tap on "Sit down". */
import { useEffect, useState } from 'react';
import { api } from '../api.ts';

export function Welcome() {
  return (
    <div className="stack" style={{ maxWidth: '36rem', margin: '0 auto' }}>
      <div className="panel">
        <h2>Welcome to The Snug</h2>
        <p>A private card room for family and friends. There are no adverts, no strangers and nothing to buy.</p>
        <p>To come in, you need an invite link sent to you by someone in your family or group. Open that link on this phone.</p>
      </div>
      <a className="button primary wide" href="#/solo">Play the computer while you wait</a>
      <p className="muted-light">The Snug never asks for money, passwords or codes.</p>
    </div>
  );
}

export function Waiting({ what, name }: { what: 'phone' | 'group'; name?: string }) {
  return (
    <div className="panel" role="status">
      <h2>Nearly there</h2>
      {what === 'phone' ? (
        <p>This phone is waiting to be approved. Ask the organiser of your group, or open The Snug on your other phone and approve it in Settings.</p>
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
}

const deviceLabel = (): string => {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Computer';
};

export function Join({ secret, onDone }: { secret: string; onDone: () => void }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Looking doesn't use the invite up, so a link preview can't spend it.
    api<Invite>(`/api/invites/${encodeURIComponent(secret)}`).then(setInvite, (e) => setError(e.message));
  }, [secret]);

  async function sit() {
    setBusy(true);
    try {
      await api(`/api/invites/${encodeURIComponent(secret)}/sit`, { device: deviceLabel() });
      // Forget the link: it's used up, and it shouldn't sit in the address bar.
      history.replaceState(null, '', '#/');
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (error) return <div className="panel"><h2>That link doesn’t work</h2><p>{error}</p></div>;
  if (!invite) return <p>Checking your invite…</p>;

  const heading = {
    owner: 'Set up The Snug',
    join: `${invite.name}, you’re invited`,
    'new-phone': `A new phone for ${invite.name}`,
    device: 'Add this phone or tablet',
  }[invite.kind];
  const text = {
    owner: 'This link makes you the owner of this Snug. It works once.',
    join: `${invite.by ?? 'Someone'} has invited you to ${invite.group ?? 'their group'}. Tap “Sit down” to come in. They’ll then let you in.`,
    'new-phone': `This puts ${invite.name} back in ${invite.group ?? 'the group'} on this phone, once the organiser says yes.`,
    device: `This adds this device for ${invite.name}. Approve it on your other phone afterwards.`,
  }[invite.kind];

  return (
    <div className="panel stack" style={{ maxWidth: '36rem', margin: '0 auto' }}>
      <h2>{heading}</h2>
      <p>{text}</p>
      <p className="muted">No password, email or phone number needed. There are no adverts and nothing to buy.</p>
      <button type="button" className="primary wide" disabled={busy} onClick={sit}>Sit down</button>
    </div>
  );
}
