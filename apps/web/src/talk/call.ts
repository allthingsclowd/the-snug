/**
 * The voice chat this phone is in. It belongs to the page and not to a screen, so it carries on from the group to the table
 * and back. The server says who is in it; each of the others gets a connection of their own (peer.ts).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, api, onLive, whyNoGroup } from '../api.ts';
import type { Talker } from '../api.ts';
import { meterOf } from './meter.ts';
import type { Meter } from './meter.ts';
import { LOUD, connectTo } from './peer.ts';
import type { Link, Peer, Signal } from './peer.ts';

/** Who is in one group's voice chat. A later answer has a higher `at`. */
interface Talking {
  at: number;
  people: Talker[];
}

/** What the screens show. Replaced whenever it changes. */
export interface Talk {
  /** Who is in each group's voice chat, as far as this page has heard. */
  talking: Record<string, Talking>;
  /** The group whose voice chat this phone is in. */
  groupId: string | null;
  /** This phone's own id there. Null while it's still joining. */
  id: string | null;
  mic: boolean;
  /** This phone was asked for its microphone and gave none: refused, or there isn't one. */
  listenOnly: boolean;
  /** How the connection to each of the others is, by their id. */
  links: Record<string, Link>;
  /** The ids of those speaking. */
  speaking: string[];
  /** The phone wants a tap before it plays any voices. */
  blocked: boolean;
  /** Why it stopped by itself, or didn't start. It stays until it has been read. */
  problem: string | null;
  /** The group whose sheet is open. */
  sheet: string | null;
}

/** How often to say "still here". The server gives up on a phone after 90 seconds. */
const BEAT = 20_000;
/** How soon to say it again if it didn't get through. */
const SOON = 3_000;
/** Often enough to catch most syllables. */
const TICK = 100;
/** Lit for this long after each sound, so it doesn't flicker between words. */
const GLOW = 600;
/** Away for longer than this, nobody expects to be heard when they come back. */
const AWAY = 60_000;

/** One stay in a voice chat. Another replaces it, so whatever is still on its way for this one comes to nothing. */
interface Visit {
  groupId: string;
  id: string | null;
  microphone: MediaStreamTrack | null;
  /** The phone has been asked for it, and hasn't answered yet. */
  asking: Promise<void> | null;
  /**
   * Only while it's on. An iPhone that takes the microphone for a call never gives the sound back to a page that goes on
   * listening to it.
   */
  meter: Meter | null;
  /** When the phone took it back for a while, if it was on. */
  pausedAt: number | null;
  iceServers: RTCIceServer[];
  peers: Map<string, Peer>;
  heardAt: Map<string, number>;
  outbox: { to: string; signal: Signal }[];
  posting: boolean;
  beating: boolean;
  beatAgain: boolean;
  tickedAt: number;
  timers: ReturnType<typeof setInterval>[];
  retry: ReturnType<typeof setTimeout> | undefined;
  awake: WakeLockSentinel | null;
}

const NOWHERE = { groupId: null, id: null, mic: false, listenOnly: false, links: {}, speaking: [], blocked: false };
let talk: Talk = { ...NOWHERE, talking: {}, problem: null, sheet: null };
let visit: Visit | null = null;

const watchers = new Set<() => void>();
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
function show(change: Partial<Talk>): void {
  talk = { ...talk, ...change };
  for (const w of watchers) w();
}

export const useTalk = (): Talk => useSyncExternalStore(watch, () => talk);
/** Only the group, for a big screen that shouldn't be drawn again each time somebody speaks. */
export const useTalkGroup = (): string | null => useSyncExternalStore(watch, () => talk.groupId);

/**
 * Whether somebody's microphone is on, as far as this phone can tell. It knows its own best. And what the server was told of
 * another may be out of date, but a voice that arrives comes from one that's on.
 */
export const micOn = ({ id, mic, speaking }: Talk, p: Talker): boolean => (p.id === id ? mic : p.mic || speaking.includes(p.id));

/** Who is in a group's voice chat, kept up to date. */
export function useTalkers(groupId: string | null): Talker[] {
  const { talking } = useTalk();
  useEffect(() => {
    if (!groupId) return;
    const look = () => {
      const knew = talk.talking[groupId];
      void api<Talking>(`/api/groups/${groupId}/talk`).then((now) => heardWho(groupId, now, knew), () => undefined);
    };
    look();
    return onLive((m) => { if (m.t === 'ready') look(); });
  }, [groupId]);
  return (groupId && talking[groupId]?.people) || [];
}

export const openSheet = (groupId: string): void => show({ sheet: groupId });
export const closeSheet = (): void => { if (talk.sheet) show({ sheet: null, problem: null }); };
export const problemRead = (): void => show({ problem: null });

/** Turned off to start with: nobody is heard until they mean to be. If there's none, or it's refused, this phone only listens. */
async function openMicrophone(v: Visit): Promise<void> {
  let track: MediaStreamTrack | undefined;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    track = stream.getAudioTracks()[0];
  } catch {
    // Listening only.
  }
  if (!track) return;
  track.enabled = false;
  if (visit !== v) return track.stop();
  v.microphone = track;
  // The phone may take it back, for good or for a while.
  track.onended = () => {
    closeMicrophone(v);
    void turnMic(v, false);
  };
  track.onmute = () => pause(v);
  track.onunmute = () => resume(v);
  for (const peer of v.peers.values()) peer.speakWith(track);
}

function closeMicrophone(v: Visit): void {
  if (!v.microphone) return;
  listenTo(v, false);
  v.microphone.onended = v.microphone.onmute = v.microphone.onunmute = null;
  v.microphone.stop();
  v.microphone = null;
}

/** Lets the microphone be heard, by the others and by this phone's own meter, or by nobody. */
function listenTo(v: Visit, on: boolean): void {
  v.meter?.stop();
  v.meter = null;
  if (!v.microphone) return;
  v.microphone.enabled = on;
  if (on) v.meter = meterOf(v.microphone, LOUD);
}

/** A second tap waits for the answer to the first. Two microphones would be one too many to turn off. */
const askForMicrophone = (v: Visit): Promise<void> => (v.asking ??= openMicrophone(v).finally(() => { v.asking = null; }));

/** Must follow a tap: phones ask about the microphone, and let sound play, only then. */
export async function join(groupId: string): Promise<void> {
  leave();
  const v: Visit = {
    groupId, id: null, microphone: null, asking: null, meter: null, pausedAt: null, iceServers: [], peers: new Map(), heardAt: new Map(), outbox: [],
    posting: false, beating: false, beatAgain: false, tickedAt: Date.now(), timers: [], retry: undefined, awake: null,
  };
  visit = v;
  show({ ...NOWHERE, groupId, problem: null });
  await askForMicrophone(v);
  if (visit !== v) return;
  show({ listenOnly: !v.microphone });
  await beat(v);
  if (visit !== v) return;
  v.timers.push(setInterval(() => void beat(v), BEAT), setInterval(() => tick(v), TICK));
  void stayAwake(v);
}

/** A tap on the microphone. */
export async function setMic(on: boolean): Promise<void> {
  if (!visit) return;
  visit.pausedAt = null;
  await turnMic(visit, on);
}

/** The phone isn't using it for something else, and The Snug is on the screen. Only then does anyone mean to be heard. */
const usable = (v: Visit): boolean => !!v.microphone && !v.microphone.muted && document.visibilityState === 'visible';

async function turnMic(v: Visit, on: boolean): Promise<void> {
  if (visit !== v) return;
  // One that was taken away for a phone call may stay silent for good, so ask for another.
  if (on && v.microphone?.muted) closeMicrophone(v);
  if (on && !v.microphone) await askForMicrophone(v);
  if (visit !== v) return;
  const mic = on && usable(v);
  listenTo(v, mic);
  show(on ? { mic, listenOnly: !v.microphone } : { mic });
  void beat(v);
}

/** The app went out of sight, or the phone wants the microphone for a call. */
function pause(v: Visit): void {
  if (visit !== v || !talk.mic) return;
  v.pausedAt = Date.now();
  void turnMic(v, false);
}

/** Back in a moment, they're still in the conversation. After longer than that, it takes a tap. */
function resume(v: Visit): void {
  if (visit !== v || v.pausedAt === null || !usable(v)) return;
  const brief = Date.now() - v.pausedAt < AWAY;
  v.pausedAt = null;
  if (brief) void turnMic(v, true);
}

/** After a tap, for a phone that wanted one. */
export function hearEveryone(): void {
  for (const peer of visit?.peers.values() ?? []) void peer.play();
}

export function leave(): void {
  const v = visit;
  if (!v) return;
  hangUp(v);
  if (v.id) sayGone(v.groupId, v.id);
}

const sayGone = (groupId: string, id: string) => void api(`/api/groups/${groupId}/talk/leave`, { id }, { evenIfClosing: true }).catch(() => undefined);

function hangUp(v: Visit, problem: string | null = null): void {
  if (visit !== v) return;
  visit = null;
  for (const t of v.timers) clearInterval(t);
  clearTimeout(v.retry);
  closePeers(v);
  closeMicrophone(v);
  void v.awake?.release().catch(() => undefined);
  show({ ...NOWHERE, problem });
}

function closePeers(v: Visit): void {
  for (const peer of v.peers.values()) peer.close();
  v.peers.clear();
  v.heardAt.clear();
  v.outbox = [];
}

/**
 * Tells the server this phone is here, and whether its microphone is on, and learns who else is. One at a time, so that two
 * changes can't arrive the wrong way round: one made while it's on its way is sent straight after.
 */
async function beat(v: Visit): Promise<void> {
  // After goodbye, "still here" would be taken for somebody new.
  if (visit !== v) return;
  if (v.beating) {
    v.beatAgain = true;
    return;
  }
  v.beating = true;
  v.beatAgain = false;
  clearTimeout(v.retry);
  const joining = v.id === null;
  const knew = talk.talking[v.groupId];
  try {
    const r = await api<Talking & { id: string; iceServers: RTCIceServer[] }>(`/api/groups/${v.groupId}/talk`, joining ? { join: true, mic: talk.mic } : { id: v.id, mic: talk.mic });
    if (visit !== v) return sayGone(v.groupId, r.id);
    v.iceServers = r.iceServers;
    // A new id: this phone had been given up on, so everything starts again.
    if (v.id !== r.id) {
      closePeers(v);
      v.id = r.id;
      show({ id: r.id, links: {}, speaking: [] });
    }
    heardWho(v.groupId, { at: r.at, people: r.people }, knew);
  } catch (e) {
    const { status } = e as ApiError;
    // The voices don't pass through the server, so losing it for a while needn't stop them. Being told no does.
    if (joining || (status >= 400 && status < 500 && status !== 429)) hangUp(v, whyNoGroup(e as Error));
    else if (status !== 429) v.retry = setTimeout(() => void beat(v), SOON);
  } finally {
    v.beating = false;
  }
  if (v.beatAgain && visit === v) await beat(v);
}

/**
 * Word of who is in a group's voice chat. If it was overtaken by later word, it changes nothing. `knew` goes with an answer:
 * what this phone knew when it asked. If it has heard nothing since, the answer is the latest word whatever its time says,
 * because a server that has started again may have an earlier clock.
 */
function heardWho(groupId: string, now: Talking, knew?: Talking): void {
  const before = talk.talking[groupId];
  if (!before || before === knew || now.at >= before.at) show({ talking: { ...talk.talking, [groupId]: now } });
  const v = visit?.groupId === groupId && visit.id !== null ? visit : null;
  if (v) connectAll(v, talk.talking[groupId]!.people);
}

/** After a drop, whatever the server says next is news, even if its clock has gone back. */
const forgetWhen = () => show({ talking: Object.fromEntries(Object.entries(talk.talking).map(([id, t]) => [id, { ...t, at: 0 }])) });

/** Gives everyone else in it a connection of their own, and hangs up on whoever has gone. */
function connectAll(v: Visit, people: Talker[]): void {
  const mine = people.findIndex((p) => p.id === v.id);
  if (mine < 0) {
    // Put out, or given up on. Hang up now, and ask which.
    closePeers(v);
    void beat(v);
    return;
  }
  for (const [id, peer] of v.peers) {
    if (people.some((p) => p.id === id)) continue;
    peer.close();
    v.peers.delete(id);
  }
  for (const [i, { id }] of people.entries()) {
    if (i === mine || v.peers.has(id)) continue;
    v.peers.set(id, connectTo({
      starts: mine > i,
      microphone: v.microphone,
      iceServers: () => v.iceServers,
      send: (signal) => {
        v.outbox.push({ to: id, signal });
        void post(v);
      },
    }));
  }
}

/** Sends what is waiting, in order. What gathers while one lot is on its way goes together in the next. */
async function post(v: Visit): Promise<void> {
  if (v.posting) return;
  v.posting = true;
  while (visit === v && v.outbox.length) {
    const { to } = v.outbox[0]!;
    const signals = v.outbox.filter((o) => o.to === to).slice(0, 10).map((o) => o.signal);
    v.outbox = v.outbox.filter((o) => !signals.includes(o.signal));
    // One that is lost is made up for by the next try.
    await api(`/api/groups/${v.groupId}/talk/signal`, { from: v.id, to, signals }).catch(() => undefined);
  }
  v.posting = false;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function tick(v: Visit): void {
  const now = Date.now();
  // Asleep all that time, without a word that it was going to be.
  if (now - v.tickedAt > AWAY && talk.mic) void turnMic(v, false);
  v.tickedAt = now;
  const links: Record<string, Link> = {};
  for (const [id, peer] of v.peers) {
    peer.tick(now);
    links[id] = peer.link(now);
    if (peer.loud()) v.heardAt.set(id, now);
  }
  if (v.id && v.meter?.loud()) v.heardAt.set(v.id, now);
  const people = talk.talking[v.groupId]?.people ?? [];
  const live = (id: string) => (id === v.id ? talk.mic : links[id] === 'connected');
  const speaking = people.filter((p) => live(p.id) && now - (v.heardAt.get(p.id) ?? 0) < GLOW).map((p) => p.id);
  const next = { links, speaking, blocked: [...v.peers.values()].some((p) => p.blocked()) };
  if (!same(next, { links: talk.links, speaking: talk.speaking, blocked: talk.blocked })) show(next);
}

/** A phone that locks itself cuts the voice chat off, so don't let it while you're in one. */
async function stayAwake(v: Visit): Promise<void> {
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  if (!lock) return;
  if (visit === v) v.awake = lock;
  else void lock.release().catch(() => undefined);
}

onLive((m) => {
  if (m.t === 'reconnected') forgetWhen();
  if (m.t === 'talk') heardWho(m.groupId, { at: m.at, people: m.people });
  if (m.t === 'signal' && visit?.id === m.to) for (const s of m.signals) visit.peers.get(m.from)?.receive(s);
  if (m.t === 'ready' && visit?.id) void beat(visit);
  // Something about this phone or its groups. It may have been signed out, or lost its place to another: ask, and hang up.
  if (m.t === 'changed' && m.groupId === null && visit?.id) void beat(visit);
});

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!visit) return;
    if (document.visibilityState !== 'visible') return pause(visit);
    resume(visit);
    if (!visit.id) return;
    void beat(visit);
    void stayAwake(visit);
    hearEveryone();
  });
  // Closing the page is leaving, so the others know at once.
  window.addEventListener('pagehide', leave);
  // A swipe back would otherwise change the page behind the sheet and leave it open.
  window.addEventListener('popstate', closeSheet);
}
