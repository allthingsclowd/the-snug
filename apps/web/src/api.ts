/**
 * Talking to the server. Phones sign in with an HttpOnly cookie the page can't read. Test tabs opened from the test
 * panel keep a token for their own tab only, so several pretend people can share one browser.
 */

const TAB_KEY = 'snug-tab-token';

export function tabToken(): string | null {
  try {
    return sessionStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
}

export function setTabToken(token: string): void {
  sessionStorage.setItem(TAB_KEY, token);
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Why a group's page can't be shown, in words. The server says only "not found", closed or not. */
export const whyNoGroup = (e: Error): string =>
  e instanceof ApiError && e.status === 404 ? 'This group has closed, or you’re no longer in it.' : e.message;

/** `evenIfClosing` is for a last word as the page goes away: the browser sends it anyway. */
export async function api<T = any>(path: string, body?: unknown, { evenIfClosing = false } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tabToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers, credentials: 'same-origin', keepalive: evenIfClosing, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Can’t reach The Snug just now. Check your internet connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong');
  return data as T;
}

// ---------- The live channel ----------

/** Somebody in a voice chat. The id is new each time they join. */
export interface Talker {
  id: string;
  memberId: string;
  name: string;
  mic: boolean;
}

export type LiveMessage =
  | { t: 'frames'; gameId: string; groupId: string; frames: any[] }
  | { t: 'message'; groupId: string; message: any }
  | { t: 'message-gone'; groupId: string; id: string }
  | { t: 'changed'; groupId: string | null }
  | { t: 'nudge'; groupId: string; gameId: string; text: string }
  /** What this person plays alone has changed on one of their devices. */
  | { t: 'progress'; rev: number }
  /** The device of theirs that was touched last. */
  | { t: 'here'; device: string }
  | { t: 'talk'; groupId: string; at: number; people: Talker[] }
  | { t: 'signal'; groupId: string; from: string; to: string; signals: any[] }
  /** The live channel has just opened, for the first time or again. Nothing before this was heard, so look again. */
  | { t: 'ready' }
  /** It had dropped. Comes just before that `ready`. */
  | { t: 'reconnected' };

type Listener = (m: LiveMessage) => void;
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let retry = 0;
let wanted = false;

function connect(): void {
  if (!wanted || socket) return;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`;
  const ws = new WebSocket(url);
  socket = ws;
  let opened = false;
  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'hello', token: tabToken() }));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(String(e.data)) as LiveMessage;
    if (msg.t === 'ready') {
      if (retry > 0) for (const l of listeners) l({ t: 'reconnected' });
      opened = true;
      retry = 0;
    }
    for (const l of listeners) l(msg);
  };
  ws.onclose = ({ code }) => {
    socket = null;
    // Signed out, from another phone. Look again now, not the next time something is tapped.
    if (opened && code === 4003) for (const l of listeners) l({ t: 'changed', groupId: null });
    if (!wanted) return;
    retry = opened ? 1 : retry + 1;
    setTimeout(connect, Math.min(15_000, 500 * 2 ** Math.min(retry, 5)));
  };
}

export function goLive(): void {
  wanted = true;
  connect();
}

export function onLive(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Coming back to the app after the phone slept: reconnect at once.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wanted && !socket) {
      retry = 1;
      connect();
    }
  });
}
