/** The local-only test panel at /test. Plain HTML and a script file, so the strict content security policy holds. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle, pretend, sameOrigin } from '../core/index.ts';
import type { Ports } from '../core/index.ts';
import { fromLoopback } from './guard.ts';
import { headersOf, json, readBody } from './http.ts';
import type { LocalLive } from './live.ts';
import type { TestClock } from './parts.ts';

export const panelHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Snug: test panel</title>
<link rel="stylesheet" href="/test/panel.css">
</head>
<body>
<h1>Test panel</h1>
<p class="note">Only this Mac can open this page. Pretend people open in their own tabs, each signed in as that person.</p>
<p>Pretend time: <strong id="now"></strong>
  <button data-skip="3600000">Skip an hour</button>
  <button data-skip="86400000">Skip a day</button></p>

<h2>Make a pretend person</h2>
<form id="make">
  <input name="name" placeholder="Name, such as Mary" required maxlength="40">
  <select name="timeZone"><option>Europe/London</option><option>Europe/Dublin</option><option>America/New_York</option><option>Australia/Sydney</option></select>
  <label><input type="checkbox" name="organiser"> Can start groups</label>
  <button>Make</button>
</form>

<h2>Make a group</h2>
<form id="group">
  <select name="personId" id="organisers"></select>
  <input name="name" placeholder="Group name, such as Family" required maxlength="40">
  <button>Make</button>
</form>

<h2>People</h2>
<table><thead><tr><th>Name</th><th>Groups</th><th>Open</th><th>Connection</th></tr></thead><tbody id="people"></tbody></table>
<script type="module" src="/test/panel.js"></script>
</body>
</html>`;

export const panelScript = `
const $ = (s) => document.querySelector(s);
async function call(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
let groups = new Map();
async function refresh() {
  const state = await call('/test/api/state');
  $('#now').textContent = new Date(state.now).toLocaleString();
  groups = new Map();
  for (const p of state.people) for (const g of p.groups) groups.set(g.id, g.name);
  const organisers = $('#organisers');
  organisers.replaceChildren(...state.people.map((p) => new Option(p.name, p.personId)));
  const rows = state.people.map((p) => {
    const tr = document.createElement('tr');
    const name = document.createElement('td'); name.textContent = p.name;
    const gs = document.createElement('td');
    gs.textContent = p.groups.map((g) => g.name).join(', ') || 'None yet';
    const add = document.createElement('select');
    add.append(new Option('Put in a group…', ''));
    for (const [id, n] of groups) if (!p.groups.some((g) => g.id === id)) add.append(new Option(n, id));
    add.onchange = async () => { if (add.value) { await call('/test/api/join', { personId: p.personId, groupId: add.value }); refresh(); } };
    if (add.options.length > 1) gs.append(document.createElement('br'), add);
    const open = document.createElement('td');
    const b = document.createElement('button'); b.textContent = 'Open a tab as ' + p.name;
    b.onclick = async () => { const { url } = await call('/test/api/tab', { personId: p.personId }); window.open(url, '_blank'); };
    open.append(b);
    const conn = document.createElement('td');
    conn.textContent = p.connected ? p.connected + ' open ' : 'Not connected ';
    if (p.connected) {
      const d = document.createElement('button'); d.textContent = 'Drop connection';
      d.onclick = async () => { await call('/test/api/drop', { personId: p.personId }); refresh(); };
      conn.append(d);
    }
    tr.append(name, gs, open, conn);
    return tr;
  });
  $('#people').replaceChildren(...rows);
}
$('#make').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  await call('/test/api/people', { name: f.get('name'), timeZone: f.get('timeZone'), organiser: f.get('organiser') === 'on' });
  e.target.reset(); refresh();
};
$('#group').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try { await call('/test/api/groups', { personId: f.get('personId'), name: f.get('name') }); e.target.reset(); refresh(); }
  catch (err) { $('#group').append(Object.assign(document.createElement('p'), { textContent: err.message })); }
};
for (const b of document.querySelectorAll('[data-skip]')) b.onclick = async () => { await call('/test/api/skip', { ms: Number(b.dataset.skip) }); refresh(); };
refresh();
setInterval(refresh, 5000);
`;

export const panelCss = `body { font: 18px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 52rem; padding: 0 1rem; background: #f6f1e4; color: #1c2a22; }
h1 { font-size: 1.6rem; } h2 { font-size: 1.2rem; margin-top: 2rem; }
button, input, select { font: inherit; padding: .4rem .8rem; margin: .2rem; }
button { background: #1f4d36; color: #fff; border: 0; border-radius: .4rem; cursor: pointer; }
table { border-collapse: collapse; width: 100%; } td, th { border-bottom: 1px solid #c9bfa3; padding: .4rem; text-align: left; vertical-align: top; }
.note { color: #5a5141; font-size: .9rem; }
`;

/** Loopback address and a loopback Host header: a page on the Wi-Fi can't reach the panel by naming this Mac. */
export function fromThisMac(req: IncomingMessage): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  return fromLoopback(req) && (host === 'localhost' || host === '127.0.0.1' || host === '[::1]');
}

/** Answers everything under /test. `server.ts` loads this file only when the panel is wanted. */
export function testPanel({ ports, clock, reminders, live }: { ports: Ports; clock: TestClock; reminders: { tick(): Promise<void> }; live: LocalLive }) {
  /** The panel's own API calls the real API as each pretend person, so it tests the same paths a phone uses. */
  async function asPerson(token: string, method: string, path: string, body: unknown, host: string) {
    return handle(ports, {
      method, path, query: new URLSearchParams(), body, secure: false,
      headers: { authorization: `Bearer ${token}`, origin: `http://${host}`, host },
    });
  }

  return async function answer(req: IncomingMessage, res: ServerResponse, url: URL): Promise<unknown> {
    if (!fromThisMac(req)) return json(res, 404, { error: 'Not found' });
    const host = req.headers.host ?? 'localhost';
    if (url.pathname === '/test') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(panelHtml);
    }
    if (url.pathname === '/test/panel.js') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      return res.end(panelScript);
    }
    if (url.pathname === '/test/panel.css') {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      return res.end(panelCss);
    }
    if (req.method === 'POST' && !sameOrigin(headersOf(req))) return json(res, 403, { error: 'Refused' });
    const body = ((await readBody(req)) ?? {}) as Record<string, unknown>;
    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /test/api/state') {
      const people = await pretend.everyone(ports);
      const withGroups = [];
      for (const p of people) withGroups.push({ ...p, groups: await pretend.allGroups(ports, p.personId), connected: live.connected(p.personId) });
      return json(res, 200, { now: clock.now(), people: withGroups });
    }
    if (route === 'POST /test/api/people') {
      const p = await pretend.person(ports, String(body.name ?? 'Someone'), { owner: !!body.organiser, ...(typeof body.timeZone === 'string' ? { timeZone: body.timeZone } : {}) });
      await pretend.remember(ports, p);
      return json(res, 200, { personId: p.personId });
    }
    const personId = String(body.personId ?? '');
    const token = personId ? await pretend.tokenFor(ports, personId) : null;
    if (route === 'POST /test/api/tab') {
      // The tab keeps this token for itself, so several pretend people can share one browser.
      return token ? json(res, 200, { url: `/#/as/${token}` }) : json(res, 404, { error: 'No such person' });
    }
    if (route === 'POST /test/api/groups') {
      if (!token) return json(res, 404, { error: 'No such person' });
      const out = await asPerson(token, 'POST', '/api/groups', { name: body.name }, host);
      return json(res, out.status, out.body);
    }
    if (route === 'POST /test/api/join') {
      if (!token || typeof body.groupId !== 'string') return json(res, 404, { error: 'No such person or group' });
      const name = (await pretend.everyone(ports)).find((p) => p.personId === personId)?.name ?? 'Someone';
      const memberId = await pretend.addToGroup(ports, body.groupId, { personId, name, token });
      return json(res, 200, { memberId });
    }
    if (route === 'POST /test/api/skip') {
      const ms = Number(body.ms);
      if (!Number.isFinite(ms) || ms <= 0 || ms > 30 * 86_400_000) return json(res, 400, { error: 'Bad time' });
      clock.skip(ms);
      await reminders.tick();
      return json(res, 200, { now: clock.now() });
    }
    if (route === 'POST /test/api/drop') return json(res, 200, { dropped: live.drop(personId) });
    return json(res, 404, { error: 'Not found' });
  };
}
