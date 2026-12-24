/** The stand-alone play-the-computer page: one file, no server. Later the public demo. */
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { BrandFooter, Mark } from './ui/Brand.tsx';
import { createRoot } from 'react-dom/client';
import { HowToPlay, WhatBeatsWhat } from './screens/Help.tsx';
import { SoloSetup } from './screens/Solo.tsx';
import { Table } from './table/Table.tsx';
import { soloSource } from './table/source.ts';
import './styles.css';

function Solo() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // Plain #names, as the page's host passes only those through; #/play still works too.
  const [section, id] = hash.replace(/^#\/?/, '').split(/[/-](.*)/);
  const source = useMemo(() => {
    if (section !== 'play') return null;
    try { return soloSource(); } catch { return null; }
  }, [section]);
  const [slower, setSlower] = useState(false);
  let title = 'The Snug';
  let body;
  if (section === 'rules') { title = 'What beats what'; body = <WhatBeatsWhat />; }
  else if (section === 'how') { title = 'How to play'; body = <HowToPlay gameId={id ?? 'twenty-five'} />; }
  else if (section === 'play' && source) {
    title = 'Just me';
    body = (
      <Table source={source} slower={slower} onSlower={setSlower} onLeave={() => (location.hash = '')} links={{ rules: '#rules', howTo: '#how' }} />
    );
  } else { title = 'Play the computer'; body = <SoloSetup onStart={() => (location.hash = '#play')} />; }
  return (
    <>
      <header className="topbar">
        {section && <a className="button quiet back" href="#">‹ Back</a>}
        {!section && <Mark />}
        <h1>{title}</h1>
        <span id="bar-slot" />
      </header>
      <main>{body}</main>
      {section !== 'play' && <BrandFooter />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Solo /></StrictMode>);
