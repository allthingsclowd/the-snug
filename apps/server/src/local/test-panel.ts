/** The local-only test panel at /test. Plain HTML and a script file, so the strict content security policy holds. */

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
