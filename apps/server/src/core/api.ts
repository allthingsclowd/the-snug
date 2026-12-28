/**
 * The HTTP routes, with no web framework, so the same function serves the Mac version and, in Stage 4, Lambda.
 * Commands come in by POST; the live channel only sends.
 */
import { HttpError, notFound, report } from './errors.ts';
import * as chat from './chat.ts';
import * as games from './games.ts';
import * as groups from './groups.ts';
import * as people from './people.ts';
import * as progress from './progress.ts';
import * as talk from './talk.ts';
import type { Who } from './people.ts';
import type { Ports } from './ports.ts';

export interface Request {
  method: string;
  /** Path without the query, such as /api/groups/abc. */
  path: string;
  query: URLSearchParams;
  headers: Record<string, string | undefined>;
  body: unknown;
  /** True when the request came over HTTPS, so the cookie can be marked Secure. */
  secure: boolean;
}

export interface Response {
  status: number;
  body: unknown;
  /** The sign-in token to set as a cookie. */
  setToken?: string;
}

export const COOKIE = 'snug';

/**
 * The sign-in token, from the HttpOnly cookie or, for test tabs and the phone apps later, a bearer header. A cookie
 * that won't decode counts as no token.
 */
export function tokenOf(headers: Record<string, string | undefined>): string | null {
  const auth = headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookie = headers.cookie ?? '';
  for (const part of cookie.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== COOKIE) continue;
    try {
      return decodeURIComponent(v.join('='));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * POSTs must come from this site. Browsers always send Origin on a cross-site POST, so a missing or foreign one is
 * refused. `host` is the Host header the request arrived with.
 */
export function sameOrigin(headers: Record<string, string | undefined>): boolean {
  const origin = headers.origin;
  const host = headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

type Handler = (ctx: { ports: Ports; who: Who | null; req: Request; p: string[] }) => Promise<unknown>;
interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
}

const id = '([\\w-]{1,64})';
const routes: Route[] = [];
const on = (method: string, path: string, handler: Handler) =>
  routes.push({ method, pattern: new RegExp(`^${path.replaceAll(':id', id)}$`), handler });

// Signing in
on('GET', '/api/invites/:id', ({ ports, who, p }) => people.peekInvite(ports, p[0], who));
on('GET', '/api/me', async ({ ports, who }) => {
  const w = people.needWho(who);
  const mine = await people.devices(ports, w.person.id);
  return {
    name: w.person.name, owner: people.isOwner(w), canStartGroups: await groups.mayStartGroups(ports, w), settings: w.person.settings,
    device: { id: w.device.id, pending: w.device.pending, main: w.device.groups === 'all' },
    devices: people.isMain(w.device)
      ? mine.map((d) => ({ id: d.id, label: d.label, pending: d.pending, main: d.groups === 'all', you: d.id === w.device.id, lastSeen: d.lastSeen }))
      : [],
    groups: await groups.myGroups(ports, who),
  };
});
on('POST', '/api/me', ({ ports, who, req }) => people.updateSettings(ports, who, req.body).then(() => ({ ok: true })));
on('POST', '/api/me/devices', async ({ ports, who }) => ({ secret: await people.linkDevice(ports, who) }));
on('POST', '/api/me/devices/:id/approve', ({ ports, who, p }) => people.approveDevice(ports, who, p[0]!).then(() => ({ ok: true })));
on('POST', '/api/me/devices/:id/remove', ({ ports, who, p }) => people.removeDevice(ports, who, p[0]!).then(() => talk.recheck(ports)).then(() => ({ ok: true })));

on('POST', '/api/me/here', async ({ ports, who }) => {
  const w = people.needWho(who);
  ports.live.send(w.person.id, { t: 'here', device: w.device.id });
  return { ok: true };
});
on('GET', '/api/me/progress', ({ ports, who }) => progress.getProgress(ports, who));
on('POST', '/api/me/progress', ({ ports, who, req }) => progress.saveProgress(ports, who, req.body));

// Groups

/** For anything that may put someone out of a group, or stop its voice chat: the others' phones hang up on them at once. */
const thenHangUp = (handler: Handler): Handler => async (ctx) => {
  const out = await handler(ctx);
  await talk.recheck(ctx.ports, ctx.p[0]!);
  return out;
};
on('GET', '/api/all-groups', ({ ports, who }) => groups.allGroups(ports, who));
on('POST', '/api/groups', ({ ports, who, req }) => groups.createGroup(ports, who, req.body));
on('GET', '/api/groups/:id', ({ ports, who, p }) => groups.groupPage(ports, who, p[0]!));
on('POST', '/api/groups/:id', thenHangUp(({ ports, who, req, p }) => groups.updateGroup(ports, who, p[0]!, req.body)));
on('POST', '/api/groups/:id/kids', ({ ports, who, p }) => groups.kidsInRoom(ports, who, p[0]!));
on('POST', '/api/groups/:id/invites', ({ ports, who, req, p }) => groups.inviteSomeone(ports, who, p[0]!, req.body));
on('POST', '/api/groups/:id/invites/:id/cancel', ({ ports, who, p }) => groups.cancelInvite(ports, who, p[0]!, p[1]!));
on('GET', '/api/groups/:id/phones', ({ ports, who, p }) => groups.waitingPhones(ports, who, p[0]!));
on('POST', '/api/groups/:id/members/:id/approve', ({ ports, who, p }) => groups.approveMember(ports, who, p[0]!, p[1]!));
on('POST', '/api/groups/:id/members/:id/new-phone', ({ ports, who, p }) => groups.newPhone(ports, who, p[0]!, p[1]!));
on('POST', '/api/groups/:id/members/:id/tablet', ({ ports, who, p }) => groups.addTablet(ports, who, p[0]!, p[1]!));
on('POST', '/api/groups/:id/members/:id/phones/:id/confirm', thenHangUp(({ ports, who, p }) => groups.confirmPhone(ports, who, p[0]!, p[1]!, p[2]!)));
on('POST', '/api/groups/:id/members/:id/remove', thenHangUp(async ({ ports, who, req, p }) => {
  const { asOwner } = await groups.requireInCharge(ports, who, p[0]!);
  await groups.removeMember(ports, p[0]!, p[1]!, (_person, memberId) => games.removedFromGroup(ports, p[0]!, memberId), { asOwner, close: (req.body as { close?: unknown } | null)?.close === true });
  return { ok: true };
}));
on('POST', '/api/groups/:id/members/:id/organiser', ({ ports, who, p }) => groups.handOver(ports, who, p[0]!, p[1]!));
on('POST', '/api/groups/:id/close', thenHangUp(({ ports, who, req, p }) => groups.closeForAll(ports, who, p[0]!, req.body)));
on('POST', '/api/groups/:id/leave', thenHangUp(async ({ ports, who, p }) => {
  const { me } = await people.requireMember(ports, who, p[0]!);
  await groups.removeMember(ports, p[0]!, me.memberId, (_person, memberId) => games.removedFromGroup(ports, p[0]!, memberId), { left: true });
  return { ok: true };
}));
on('POST', '/api/groups/:id/mute', ({ ports, who, req, p }) => groups.setMuted(ports, who, p[0]!, (req.body as { muted?: unknown })?.muted !== false));

// Chat
on('GET', '/api/groups/:id/messages', ({ ports, who, req, p }) => chat.history(ports, who, p[0]!, req.query.get('with'), req.query.get('before')));
on('POST', '/api/groups/:id/messages', ({ ports, who, req, p }) => chat.send(ports, who, p[0]!, req.body));
on('POST', '/api/groups/:id/messages/:id/edit', ({ ports, who, req, p }) => chat.edit(ports, who, p[0]!, p[1]!, req.body));
on('POST', '/api/groups/:id/messages/:id/delete', ({ ports, who, req, p }) => chat.remove(ports, who, p[0]!, p[1]!, req.body));
on('POST', '/api/groups/:id/read', ({ ports, who, req, p }) => {
  const w = (req.body as { with?: unknown } | null)?.with;
  return chat.markRead(ports, who, p[0]!, typeof w === 'string' ? w : null);
});

// Voice chat
on('GET', '/api/groups/:id/talk', ({ ports, who, p }) => talk.whoIsIn(ports, who, p[0]!));
on('POST', '/api/groups/:id/talk', ({ ports, who, req, p }) => talk.here(ports, who, p[0]!, req.body));
on('POST', '/api/groups/:id/talk/leave', ({ ports, who, req, p }) => talk.leave(ports, who, p[0]!, req.body));
on('POST', '/api/groups/:id/talk/signal', ({ ports, who, req, p }) => talk.signal(ports, who, p[0]!, req.body));

// Games
on('POST', '/api/groups/:id/games', ({ ports, who, req, p }) => games.startGame(ports, who, p[0]!, req.body));
on('GET', '/api/games/:id', ({ ports, who, req, p }) => {
  const since = req.query.get('since');
  return games.getGame(ports, who, p[0]!, since === null ? null : Number(since));
});
on('POST', '/api/games/:id/move', ({ ports, who, req, p }) => games.move(ports, who, p[0]!, req.body));
on('POST', '/api/games/:id/mind', ({ ports, who, req, p }) => games.mind(ports, who, p[0]!, req.body));
on('POST', '/api/games/:id/take-back', ({ ports, who, p }) => games.takeBack(ports, who, p[0]!));
on('POST', '/api/games/:id/leave', ({ ports, who, p }) => games.leave(ports, who, p[0]!));

/** Handles one API request. Sitting down is separate because it sets the cookie. */
export async function handle(ports: Ports, req: Request): Promise<Response> {
  try {
    if (req.method === 'POST' && !sameOrigin(req.headers)) return { status: 403, body: { error: 'Refused' } };
    const who = await people.signIn(ports, tokenOf(req.headers));
    const sit = /^\/api\/invites\/([\w-]{1,200})\/sit$/.exec(req.path);
    if (sit && req.method === 'POST') {
      const given = (req.body ?? {}) as { device?: unknown; name?: unknown };
      const { token, waiting } = await people.sitDown(ports, sit[1], String(given.device ?? ''), who, given.name);
      // The token goes only into the HttpOnly cookie, never to the page's scripts. None when they stay signed in as they were.
      return { status: 200, body: { ok: true, waiting }, ...(token ? { setToken: token } : {}) };
    }
    for (const route of routes) {
      if (route.method !== req.method) continue;
      const m = route.pattern.exec(req.path);
      if (!m) continue;
      const body = await route.handler({ ports, who, req, p: m.slice(1) });
      // Opening the app starts the cookie's 400 days again. Every time, as Safari and the Home Screen each have a copy of their own.
      const renew = who && req.path === '/api/me' && req.method === 'GET' && !req.headers.authorization ? tokenOf(req.headers) : null;
      if (renew) await people.noteSeen(ports, who!);
      return { status: 200, body, ...(renew ? { setToken: renew } : {}) };
    }
    throw notFound();
  } catch (error) {
    if (error instanceof HttpError) return { status: error.status, body: { error: error.message } };
    report('answering a request', error);
    return { status: 500, body: { error: 'Something went wrong on our side. Please try again.' } };
  }
}

/** Live connections authenticate once, with the same token. Returns the person and device, or null. */
export async function liveSignIn(ports: Ports, token: string | null): Promise<{ personId: string; deviceId: string } | null> {
  const who = await people.signIn(ports, token);
  return who ? { personId: who.person.id, deviceId: who.device.id } : null;
}

/** Whether one live connection may be sent a message about this group. See `people.mayHear`. */
export const mayHear = people.mayHear;
