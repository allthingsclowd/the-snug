/** Playing on two devices: how to add the second, and the question the first one asks. */
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import type { Me } from '../App.tsx';
import { bothLines } from '../coach/both-lines.ts';
import { useReading } from '../coach/reading.ts';
import { Said } from '../coach/Said.tsx';
import { deviceLabel, hasOther, otherWord, wordFor } from '../device.ts';
import { Qr } from '../ui/Qr.tsx';

const an = (word: string) => (/^i/i.test(word) ? `An ${word}` : `A ${word}`);

/** "Use my iPad too": on the first page until they have both. */
export function UseBoth({ me }: { me: Me }) {
  if (!me.device.main || hasOther(me.devices)) return null;
  return <a className="button wide" href="#/both">Use my {otherWord(deviceLabel())} too</a>;
}

/** A phone, or something bigger, held sideways, with something on its screen. */
function Drawn({ word, x, y, children }: { word: string; x: number; y: number; children?: React.ReactNode }) {
  const [w, h] = word === 'phone' ? [58, 104] : [146, 104];
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx="11" fill="#17201b" />
      <rect x="6" y="6" width={w - 12} height={h - 12} rx="6" fill="#1a4433" />
      <g transform={`translate(${w / 2} ${h / 2})`}>{children}</g>
    </g>
  );
}
const Key = ({ lines, w }: { lines: string[]; w: number }) => (
  <>
    <rect x={-w / 2} y={-9 - lines.length * 6} width={w} height={18 + lines.length * 12} rx="8" fill="#f0c654" />
    {lines.map((l, i) => <text key={l} y={4 + (i - (lines.length - 1) / 2) * 13} textAnchor="middle" fontSize={w > 60 ? 15 : 9.5} fontWeight="700" fill="#2a1a03">{l}</text>)}
  </>
);
const Code = ({ size }: { size: number }) => (
  <g transform={`translate(${-size / 2} ${-size / 2}) scale(${size / 11})`}>
    <rect x="-1" y="-1" width="13" height="13" rx="1" fill="#fff" />
    <path d="M0 0h4v4H0zM7 0h4v4H7zM0 7h4v4H0zM5 0h1v2H5zM5 3h1v3H5zM7 5h2v1H7zM10 5h1v2h-1zM5 7h1v1H5zM6 8h2v2H6zM9 8h1v1H9zM10 9h1v2h-1zM5 10h1v1H5zM8 10h1v1H8zM1 5h2v1H1z" fill="#17201b" />
    <path d="M1 1h2v2H1zM8 1h2v2H8zM1 8h2v2H1z" fill="#fff" /><path d="M1.5 1.5h1v1h-1zM8.5 1.5h1v1h-1zM1.5 8.5h1v1h-1z" fill="#17201b" />
  </g>
);

/** The words beside it say the same, so a screen reader passes it by. */
function Drawing({ step, has, adding }: { step: number; has: string; adding: string }) {
  const wide = (word: string) => (word === 'phone' ? 58 : 146);
  const middle = (word: string) => (240 - wide(word)) / 2;
  return (
    <svg className="both-drawing" viewBox="0 0 240 116" aria-hidden="true">
      {step === 1 && (
        <>
          <Drawn word={has} x={2} y={6}><Code size={36} /></Drawn>
          <path d={`M${wide(has) + 8} 58h16m-6-6l6 6-6 6`} fill="none" stroke="#9a6f14" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <Drawn word={adding} x={238 - wide(adding)} y={6}>
            <Code size={26} />
            <path d="M-24-14v-10h10M14-24h10v10M24 14v10H14M-14 24h-10V14" fill="none" stroke="#fbe39a" strokeWidth="3" strokeLinecap="round" />
          </Drawn>
        </>
      )}
      {step === 2 && <Drawn word={adding} x={middle(adding)} y={6}><Key lines={adding === 'phone' ? ['Sit', 'down'] : ['Sit down']} w={adding === 'phone' ? 40 : 100} /></Drawn>}
      {step === 3 && <Drawn word={has} x={middle(has)} y={6}><Key lines={has === 'phone' ? ['Yes,', 'that’s my', adding] : ['Yes, that’s', `my ${adding}`]} w={has === 'phone' ? 45 : 112} /></Drawn>}
    </svg>
  );
}

/** How it's done, in three pictures, read aloud on asking. With a device that can add another, the first is the code itself. */
export function BothPage({ me }: { me: Me | null }) {
  const here = deviceLabel();
  // On one not signed in, it is the other that has The Snug on it.
  const has = me ? wordFor(here) : otherWord(here);
  const adding = me ? otherWord(here) : wordFor(here);
  const lines = bothLines(has, adding);
  const { step, word, speaking, read, pause } = useReading(lines);
  const [link, setLink] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const asked = useRef(false);
  const main = me?.device.main ?? false;

  useEffect(() => {
    if (!main || asked.current) return;
    asked.current = true;
    api<{ secret: string }>('/api/me/devices', {}).then((r) => setLink(`${location.origin}/#/link/${r.secret}`), (e) => setProblem(e.message));
  }, [main]);

  const says = (i: number) => <span className={speaking && step === i ? 'now' : undefined}><Said text={lines[i]!} at={speaking && step === i ? word : -1} /></span>;
  return (
    <div className="stack" style={{ maxWidth: '40rem', margin: '0 auto' }}>
      <section className="panel stack both" aria-labelledby="both-h">
        <h2 id="both-h">Play on your {has} and your {adding}</h2>
        <p>{says(0)}</p>
        <button type="button" onClick={() => (speaking ? pause() : read(0))}>{speaking ? 'Pause' : 'Read it to me'}</button>
        {me && !main && <p className="note">This {has} can’t add your {adding} yet. Ask whoever runs your group to help.</p>}
        {problem && <p className="error" role="alert">{problem}</p>}
        <ol className="both-steps">
          {[1, 2, 3].map((i) => (
            <li key={i}>
              {i === 1 && link ? <Qr link={link} /> : <Drawing step={i} has={has} adding={adding} />}
              <p>{says(i)}</p>
            </li>
          ))}
        </ol>
        <p>{says(4)}</p>
        {link && (
          <p className="row">
            <span className="muted">Can’t scan it? Send yourself the link, and open it on your {adding}.</span>
            <button type="button" className="quiet" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy the link'}</button>
          </p>
        )}
      </section>
      <p className="muted-light">Want The Snug’s picture on your {adding}’s home screen? Sit down first. Then tap Share, and “Add to Home Screen”.</p>
    </div>
  );
}

/** Asked on the device already in use, whatever it was showing, when a new one sits down. Their yes is what lets it in. */
export function IsItYours({ device, onDone }: { device: { id: string; label: string; by: string | null }; onDone: (added: string | null) => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const word = wordFor(device.label);
  const answer = (what: 'approve' | 'remove') => {
    setBusy(true);
    api(`/api/me/devices/${device.id}/${what}`, {}).then(() => onDone(what === 'approve' ? word : null), (e) => setProblem(e.message)).finally(() => setBusy(false));
  };
  return (
    <div className="panel stack yours" role="alertdialog" aria-labelledby="yours-h" aria-describedby="yours-p">
      <h2 id="yours-h">Is this your {word}?</h2>
      <p id="yours-p">{an(word)} wants to play as you{device.by ? `, with a link from ${device.by}` : ''}. Say yes only if it’s yours, and you’ve just tapped “Sit down” on it.</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <button type="button" className="primary wide" disabled={busy} onClick={() => answer('approve')}>Yes, that’s my {word}</button>
      <button type="button" className="quiet wide" disabled={busy} onClick={() => answer('remove')}>No, it isn’t mine</button>
    </div>
  );
}

/** Straight after a yes. */
export function Added({ word, onDone }: { word: string; onDone: () => void }) {
  return (
    <div className="panel stack yours" role="status">
      <h2>Your {word} is ready</h2>
      <p>Your games are on it now. Stop on one and carry on with the other, whenever you like.</p>
      <button type="button" className="primary wide" onClick={onDone}>Carry on here</button>
    </div>
  );
}
