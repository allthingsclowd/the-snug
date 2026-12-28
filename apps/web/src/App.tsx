/** Hash routes, so an invite secret after the # never reaches a server log or a link preview. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrandFooter, Mark } from './ui/Brand.tsx';
import { ApiError, api, goLive, onLive } from './api.ts';
import { GroupPage } from './screens/Group.tsx';
import { GroupList } from './screens/Groups.tsx';
import { AllGroups, GroupSettings, NewGame, People } from './screens/GroupAdmin.tsx';
import { HowToPlay, WhatBeatsWhat } from './screens/Help.tsx';
import { Added, BothPage, IsItYours, UseBoth } from './screens/Both.tsx';
import { Join, Waiting, Welcome } from './screens/Join.tsx';
import { Settings } from './screens/Settings.tsx';
import { SoloSetup } from './screens/Solo.tsx';
import { Table } from './table/Table.tsx';
import { onArrival, savedSolo } from './table/kept.ts';
import { follow, heard as progressChanged, look as shareProgress } from './table/progress.ts';
import { serverSource, soloSource } from './table/source.ts';
import type { TableSource } from './table/source.ts';
import { TalkButton, TalkSheet, TalkStopped } from './talk/Talk.tsx';
import { sayWhenTouched, touched, unsure } from './quiet.ts';
import { openSheet, useTalkGroup } from './talk/call.ts';

export interface Me {
  name: string;
  owner: boolean;
  canStartGroups: boolean;
  settings: { tone: string; dial: string; timeZone: string; quietFrom: number; quietUntil: number; slower: boolean };
  device: { id: string; pending: boolean; main: boolean };
  devices: { id: string; label: string; pending: boolean; main: boolean; you: boolean; lastSeen: number; by: string | null }[];
  groups: { id: string; name: string; waiting: boolean; yourGo: boolean; live: boolean; unread: number; muted: boolean; talk: boolean; games: { id: string; name: string; last: string | null; yourGo: boolean }[] }[];
}

/** Long enough for a good connection, and short enough not to keep anybody waiting on a bad one. */
const SOON = 1500;

function useHash(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

export const go = (path: string) => void (location.hash = path);
/** Goes there without leaving this page in the history. Browsers say nothing when it's done this way, so say it for them. */
const goInstead = (path: string) => {
  history.replaceState(null, '', path);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

function TopBar({ title, back, children }: { title: string; back?: string; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      {back !== undefined && <a className="button quiet back" href={back} aria-label="Back">‹<span className="word">Back</span></a>}
      {back === undefined && <Mark />}
      <h1>{title}</h1>
      {children}
      <span id="bar-slot" />
    </header>
  );
}

export function App() {
  const route = useHash();
  const [me, setMe] = useState<Me | null>(null);
  /** What's being played, and by which group. Kept with its table, so the next one never shows the last one's. */
  const [playing, setPlaying] = useState<{ source: TableSource; name: string; groupId: string | null } | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nudge, setNudge] = useState<{ text: string; gameId: string } | null>(null);
  const [tick, setTick] = useState(0);

  const loadMe = useCallback(async () => {
    try {
      const m = await api<Me>('/api/me');
      // What they were playing elsewhere is here before anything shows, if it comes soon.
      await Promise.race([follow(m.device.main && !m.device.pending ? m.device.id : null), new Promise((done) => setTimeout(done, SOON))]);
      setMe(m);
      setSignedOut(false);
      setError(null);
      goLive();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        void follow(null);
        setMe(null);
        setSignedOut(true);
      }
      else setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (route[0] !== 'join' && route[0] !== 'link') void loadMe();
  }, [route[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onLive((m) => {
    if (m.t === 'changed' || m.t === 'ready') {
      void loadMe();
      setTick((t) => t + 1);
    }
    if (m.t === 'ready') void shareProgress();
    if (m.t === 'progress') void progressChanged(m.rev);
    if (m.t === 'nudge') setNudge({ text: m.text, gameId: m.gameId });
    if (m.t === 'message') setTick((t) => t + 1);
  }), [loadMe]);

  const here = me?.device.id;
  const several = (me?.devices.filter((d) => !d.pending).length ?? 0) > 1;
  useEffect(() => {
    if (!several || !here) return;
    // Back after a dropped connection, nobody here knows what was touched meanwhile, so the next touch says so again.
    const off = [onLive((m) => { if (m.t === 'here') touched(m.device, here); if (m.t === 'ready') unsure(); }), sayWhenTouched()];
    return () => off.forEach((stop) => stop());
  }, [several, here]);

  /** One of their own devices, waiting for a yes on this one. */
  const asking = me?.device.main && !me.device.pending ? me.devices.find((d) => d.pending && d.main) : undefined;
  /** The one they have just said yes to. */
  const [added, setAdded] = useState<string | null>(null);

  const slower = me?.settings.slower ?? false;
  const [section, id, sub, extra] = route;

  /** Goes up when another device deals a different game, for a new table in place of this one. */
  const [dealt, setDealt] = useState(0);
  const soloTable = useMemo(() => {
    if (section !== 'solo' || id !== 'play') return null;
    try {
      return soloSource();
    } catch {
      return null;
    }
  }, [section, id, dealt]);
  useEffect(() => onArrival(() => {
    const there = savedSolo();
    if (soloTable && there && there.id !== soloTable.playing()) setDealt((n) => n + 1);
  }), [soloTable]);
  const gameSource = useMemo(() => (section === 'game' && id ? serverSource(id) : null), [section, id]);

  const tableTitle = (source: TableSource) => (playing?.source === source ? playing.name : 'At the table');
  const showTable = (source: TableSource, { name, groupId = null }: { name: string; groupId?: string | null }) =>
    setPlaying((p) => (p?.source === source && p.name === name && p.groupId === groupId ? p : { source, name, groupId }));
  const gameGroup = playing && playing.source === gameSource ? playing.groupId : null;

  const atTable = section === 'game' || (section === 'solo' && id === 'play');
  /** The group whose page or table this is. */
  const groupHere = section === 'g' ? id : section === 'game' ? gameGroup : null;
  /** The same, if it has voice chat. */
  const talkHere = me?.groups.find((g) => g.id === groupHere)?.talk ? groupHere! : null;
  /** The voice chat you're in comes first, whichever group is on show. */
  const talkGroup = useTalkGroup() ?? talkHere;
  const onTalk = talkGroup ? () => openSheet(talkGroup) : undefined;
  const nameOf = (groupId: string) => me?.groups.find((g) => g.id === groupId)?.name ?? 'your group';
  let title = 'The Snug';
  let back: string | undefined;
  let body: React.ReactNode;

  if (section === 'join' || section === 'link') {
    body = <Join secret={id ?? ''} onDone={() => { setSignedOut(false); goInstead('#/'); }} />;
  } else if (asking) {
    body = <IsItYours key={asking.id} device={asking} onDone={(word) => { setAdded(word); void loadMe(); }} />;
  } else if (added) {
    body = <Added word={added} onDone={() => { setAdded(null); if (section === 'both') go('#/'); }} />;
  } else if (section === 'both' && (signedOut || (me && !me.device.pending))) {
    title = 'Phone and tablet';
    back = '#/';
    body = <BothPage me={signedOut ? null : me} />;
  } else if (section === 'rules') {
    title = 'What beats what';
    back = '#/';
    body = <WhatBeatsWhat />;
  } else if (section === 'how') {
    title = 'How to play';
    back = '#/';
    body = <HowToPlay gameId={id ?? 'twenty-five'} />;
  } else if (section === 'solo') {
    title = 'Just me';
    back = '#/';
    if (id === 'play' && soloTable) {
      title = tableTitle(soloTable);
      body = <Table key={dealt} source={soloTable} slower={slower} onLoaded={(t) => showTable(soloTable, t)} onLeave={() => go('#/solo')} onTalk={onTalk} />;
    } else body = <SoloSetup follows={!!me?.device.main && !me.device.pending} onStart={() => go('#/solo/play')} />;
  } else if (signedOut) {
    body = <Welcome />;
  } else if (!me) {
    body = error ? <p className="error" role="alert">{error}</p> : <p>Opening the door…</p>;
  } else if (me.device.pending) {
    body = <Waiting what={me.device.main ? 'own' : 'phone'} />;
  } else if (section === 'settings') {
    title = 'Settings';
    back = '#/';
    body = <Settings me={me} onSaved={loadMe} />;
  } else if (section === 'everyone') {
    title = 'Everyone’s groups';
    back = '#/groups';
    body = <AllGroups tick={tick} />;
  } else if (section === 'g' && id) {
    const g = me.groups.find((x) => x.id === id);
    title = g?.name ?? 'Group';
    back = '#/groups';
    if (g?.waiting) body = <Waiting what="group" name={g.name} />;
    else if (sub === 'people') { title = `${title}: people`; back = `#/g/${id}`; body = <People groupId={id} tick={tick} />; }
    else if (sub === 'new') { title = 'Start a game'; back = `#/g/${id}`; body = <NewGame groupId={id} tick={tick} onStarted={(gid) => go(`#/game/${gid}`)} />; }
    else if (sub === 'settings') { title = `${title}: settings`; back = `#/g/${id}`; body = <GroupSettings groupId={id} />; }
    else body = <GroupPage groupId={id} withMember={sub === 'chat' ? extra ?? null : null} tick={tick} offer={me.groups.length === 1 && <UseBoth me={me} />} />;
  } else if (section === 'game' && gameSource) {
    title = tableTitle(gameSource);
    back = gameGroup ? `#/g/${gameGroup}` : '#/';
    body = <Table key={id} source={gameSource} slower={slower} onLoaded={(t) => showTable(gameSource, t)} onLeave={() => go(gameGroup ? `#/g/${gameGroup}` : '#/')} onTalk={onTalk} />;
  } else {
    const active = me.groups.filter((g) => !g.waiting);
    // Someone with one group goes straight into it.
    if (section !== 'groups' && active.length === 1 && me.groups.length === 1) {
      go(`#/g/${active[0]!.id}`);
      body = null;
    } else body = <GroupList me={me} />;
  }

  return (
    <>
      <TopBar title={title} back={back}><TalkButton here={groupHere ?? null} groupId={talkHere} atTable={atTable} nameOf={nameOf} /></TopBar>
      <main>
        <div className="notices">
          <TalkStopped />
          {nudge && (
            <div className="note row" role="status" style={{ justifyContent: 'space-between' }}>
              <span>{nudge.text}</span>
              <span className="row">
                <a className="button primary" href={`#/game/${nudge.gameId}`} onClick={() => setNudge(null)}>Go to the table</a>
                <button type="button" className="quiet" onClick={() => setNudge(null)}>Later</button>
              </span>
            </div>
          )}
        </div>
        {body}
      </main>
      {!atTable && <BrandFooter />}
      <TalkSheet here={talkHere} nameOf={nameOf} />
    </>
  );
}
