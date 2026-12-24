/** Your own settings: name, how the dealer talks to you, night-time, and your phones. */
import { useState } from 'react';
import { api } from '../api.ts';
import type { Me } from '../App.tsx';
import { CoachChoice } from '../coach/Coach.tsx';
import { coachWhen, setCoachWhen } from '../coach/speech.ts';

const ZONES = ['Europe/London', 'Europe/Dublin', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'Asia/Dubai'];
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

export function Settings({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [name, setName] = useState(me.name);
  const [s, setS] = useState(me.settings);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = [...new Set([s.timeZone, here, ...ZONES])];

  const [coach, setCoach] = useState(coachWhen);
  return (
    <div className="stack" style={{ maxWidth: '40rem', margin: '0 auto' }}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        api('/api/me', { name, settings: s }).then(() => { setSaved(true); onSaved(); }, (err) => setProblem(err.message));
      }}>
        <div className="panel stack">
          <label htmlFor="nm">Your name</label>
          <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </div>
        <CoachChoice value={coach} onChange={(v) => { setCoach(v); setCoachWhen(v); }} />
        <fieldset className="panel">
          <legend>How much the dealer talks to you</legend>
          {[
            ['quiet', 'Quiet', 'Only what the game needs. No reminders, no banter.'],
            ['reminders', 'Reminders', 'Tells you when it’s your go. No banter.'],
            ['friendly', 'Friendly', 'Reminders, and the dealer’s banter at the table.'],
          ].map(([v, l, h]) => (
            <label key={v} className="choice"><input type="radio" name="dial" checked={s.dial === v} onChange={() => setS({ ...s, dial: v! })} /><span><strong>{l}</strong>: {h}</span></label>
          ))}
        </fieldset>
        <fieldset className="panel">
          <legend>The roughest the dealer may be when you’re at the table</legend>
          {[
            ['clean', 'Clean'], ['cheeky', 'Cheeky'], ['rude', 'Rude: only if everyone at the table chooses it'],
          ].map(([v, l]) => (
            <label key={v} className="choice"><input type="radio" name="tone" checked={s.tone === v} onChange={() => setS({ ...s, tone: v! })} /><span>{l}</span></label>
          ))}
        </fieldset>
        <div className="panel stack">
          <label htmlFor="tz">Where you are</label>
          <select id="tz" value={s.timeZone} onChange={(e) => setS({ ...s, timeZone: e.target.value })}>
            {zones.map((z) => <option key={z} value={z}>{z.replace('_', ' ')}</option>)}
          </select>
          <p className="muted" style={{ margin: 0 }}>No reminders at night. Night-time for you is:</p>
          <div className="row">
            <label htmlFor="qf" style={{ margin: 0 }}>From</label>
            <select id="qf" value={s.quietFrom} onChange={(e) => setS({ ...s, quietFrom: Number(e.target.value) })} style={{ width: 'auto' }}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}
            </select>
            <label htmlFor="qu" style={{ margin: 0 }}>until</label>
            <select id="qu" value={s.quietUntil} onChange={(e) => setS({ ...s, quietUntil: Number(e.target.value) })} style={{ width: 'auto' }}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}
            </select>
          </div>
        </div>
        <div className="panel">
          <label className="choice"><input type="checkbox" checked={s.slower} onChange={(e) => setS({ ...s, slower: e.target.checked })} /><span><strong>Take it slower</strong>: show each card played for longer</span></label>
        </div>
        {problem && <p className="error" role="alert">{problem}</p>}
        {saved && <p className="note" role="status">Saved.</p>}
        <button className="primary wide">Save</button>
      </form>

      {me.device.main && (
        <section className="panel stack" aria-labelledby="dev-h">
          <h2 id="dev-h">Your phones and tablets</h2>
          <ul className="recent">
            {me.devices.map((d) => (
              <li key={d.id} className="row" style={{ justifyContent: 'space-between' }}>
                <span>{d.label}{d.you ? ' (this one)' : ''}{d.pending ? ' · waiting for you to approve' : ''}</span>
                <span className="row">
                  {d.pending && <button type="button" className="primary" onClick={() => api(`/api/me/devices/${d.id}/approve`, {}).then(onSaved)}>Approve</button>}
                  {!d.you && <button type="button" className="quiet" onClick={() => api(`/api/me/devices/${d.id}/remove`, {}).then(onSaved)}>Cut it off</button>}
                </span>
              </li>
            ))}
          </ul>
          {link ? (
            <p className="link-box">Open this on your other device: {location.origin}/#/link/{link}</p>
          ) : (
            <button type="button" onClick={() => api<{ secret: string }>('/api/me/devices', {}).then((r) => setLink(r.secret), (e) => setProblem(e.message))}>Add another phone or tablet</button>
          )}
          <p className="muted">Lost a phone? Cut it off here and it can’t open The Snug again.</p>
        </section>
      )}
      <p className="muted-light">The Snug never asks for money, passwords or codes. Messages aren’t locked end to end yet.</p>
    </div>
  );
}
