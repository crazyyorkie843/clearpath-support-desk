// ClearPath Support Desk — main app.
(() => {
'use strict';

const STATUSES = ['New', 'Routed', 'Waiting on owner', 'Waiting on customer', 'Done'];
const PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
const CHANNELS = ['Email', 'Phone call', 'Text', 'Video call', 'Slack', 'In person', 'Other'];
const KINDS = ['Question', 'Problem / bug', 'Feature request', 'Feedback', 'Billing / account', 'Training / how-to', 'Coaching (pricing / strategy)', 'Not support'];
const SOURCES = ['Plaud', 'Fathom', 'In-app recording', 'Phone recorder', 'Video call recording', 'Other'];
const OLD_DEFAULT_CATEGORIES = ['Estimating', 'CRM & customers', 'Jobs & scheduling', 'Video tools', 'Billing & account', 'Login & access', 'Bug report', 'Feature request', 'Training / how-to', 'Other'];

// ---------- in-memory cache of the database ----------
const S = { tasks: [], conversations: [], contacts: [], owners: [], categories: [], recordings: [], templates: [], board: null };
async function load() {
  for (const s of DB.STORES) if (s !== 'board') S[s] = await DB.all(s);
  S.board = (await DB.get('board', 'main')) || { id: 'main', nodes: [], edges: [] };
  S.categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
  S.owners.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opts = (list, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') + list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const today = () => localDate(new Date());
function localDate(d) { const z = new Date(d); return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`; }
function fmtDT(iso) { if (!iso) return ''; const d = new Date(iso); return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function fmtD(dateStr) { if (!dateStr) return ''; const d = new Date(dateStr + 'T12:00:00'); return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); }
function fmtDur(sec) { sec = Math.round(sec || 0); const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; }
function dueClass(t) { if (!t.followUpDue || t.status === 'Done') return ''; const d = today(); return t.followUpDue < d ? 'overdue' : t.followUpDue === d ? 'due-today' : ''; }
function dueText(t) { if (!t.followUpDue) return ''; const c = dueClass(t); return (c === 'overdue' ? 'Overdue · ' : c === 'due-today' ? 'Due today · ' : 'Due ') + fmtD(t.followUpDue); }
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, ms); }
function download(name, text, type = 'text/plain') {
  const blob = text instanceof Blob ? text : new Blob([text], { type });
  if (Platform.android) return saveOnPhone(name, blob);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// Android app: files go to Documents/ClearPath Support Desk, with a Share button to send them on.
async function saveOnPhone(name, blob) {
  try {
    const uri = await Platform.saveAndroid(name, blob);
    openModal(`<div class="modal-head"><h2>Saved on this phone</h2></div>
      <p class="small">In <b>Documents › ${esc(Platform.FOLDER)}</b> as <b>${esc(name)}</b>.</p>
      <div class="modal-foot"><button class="btn" id="svShare">Share…</button><button class="btn primary" data-close>OK</button></div>`, root => {
      $('#svShare', root).onclick = async () => { try { await Platform.share(uri, name); } catch (e) { toast('Could not share: ' + e.message); } };
    });
  } catch (e) { toast('Could not save the file: ' + e.message, 5000); }
}
function pickFile(accept) {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
}
function formObj(form) { const o = {}; for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === 'string' ? v.trim() : v; return o; }
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Copied'); } }
const catNames = () => S.categories.map(c => c.name);
const ownerNames = () => S.owners.map(o => o.name);
const stamp = () => new Date().toISOString();

// ---------- modal ----------
let modalClose = null;
function openModal(html, mount) {
  $('#modalBody').innerHTML = html; $('#modal').hidden = false;
  const first = $('#modalBody [autofocus]') || $('#modalBody input, #modalBody textarea, #modalBody select');
  if (first && window.innerWidth > 860) first.focus();
  $$('[data-close]', $('#modalBody')).forEach(b => b.onclick = closeModal);
  modalClose = mount && mount($('#modalBody'));
}
function closeModal() { if (typeof modalClose === 'function') modalClose(); modalClose = null; $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
$('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') e.target.dataset.down = '1'; });
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && e.target.dataset.down) closeModal(); delete e.target.dataset.down; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

// ---------- routing suggestions ----------
function suggestFor(category) {
  if (!category) return { owners: [], actions: [] };
  const r = Board.rules(S.board);
  const key = category.toLowerCase();
  let owners = r.ownerFor[key] || [];
  if (!owners.length) owners = (S.categories.find(c => c.name.toLowerCase() === key)?.owners || []).filter(o => S.owners.some(x => x.name === o));
  if (!owners.length) owners = S.owners.filter(o => (o.handles || []).some(h => h.toLowerCase() === key)).map(o => o.name);
  const actions = [...(r.actionFor[key] || []), ...owners.flatMap(o => r.actionFor[o.toLowerCase()] || [])];
  return { owners: [...new Set(owners)], actions: [...new Set(actions)] };
}

// ---------- navigation ----------
const VIEWS = {
  today: { title: 'Today', icon: '☀️' },
  tasks: { title: 'Tasks', icon: '✅' },
  conversations: { title: 'Conversations', icon: '💬' },
  board: { title: 'Routing board', icon: '🧭' },
  feedback: { title: 'Feedback for builders', icon: '💡' },
  recordings: { title: 'Recordings', icon: '🎙️' },
  contacts: { title: 'Customers', icon: '👥' },
  templates: { title: 'Reply templates', icon: '✉️' },
  digest: { title: 'Owner digest', icon: '📰' },
  data: { title: 'Lock, backup & sync', icon: '🔒' },
  settings: { title: 'Owners & categories', icon: '⚙️' }
};
let current = 'today';
let viewState = { tasks: { status: 'open', owner: '', category: '', kind: '', q: '' }, conv: { q: '', channel: '' } };

function renderNav() {
  const open = S.tasks.filter(t => t.status !== 'Done').length;
  const counts = { tasks: open, conversations: S.conversations.length, recordings: S.recordings.length, contacts: S.contacts.length };
  $('#navlinks').innerHTML = Object.entries(VIEWS).map(([k, v]) =>
    `<a href="#${k}" class="${k === current ? 'active' : ''}"><span>${v.icon} ${esc(v.title)}</span>${counts[k] ? `<span class="count">${counts[k]}</span>` : ''}</a>`).join('');
  // Phone: bottom bar with the main screens, and More for everything else.
  const main = [['today', '☀️', 'Today'], ['tasks', '✅', 'Tasks'], ['conversations', '💬', 'Inbox'], ['board', '🧭', 'Routing']];
  const inMore = !main.some(([k]) => k === current);
  $('#bottomNav').innerHTML = main.map(([k, i, l]) => `<a href="#${k}" class="${k === current ? 'active' : ''}"><span class="bi">${i}</span><span>${l}</span>${k === 'tasks' && open ? `<b class="badge">${open}</b>` : ''}</a>`).join('')
    + `<button type="button" id="moreBtn" class="${inMore ? 'active' : ''}"><span class="bi">☰</span><span>More</span></button>`;
  $('#moreBtn').onclick = () => toggleNav(true);
}
function toggleNav(open) {
  const nav = $('#nav');
  const want = open === undefined ? !nav.classList.contains('open') : open;
  nav.classList.toggle('open', want);
  $('#navBackdrop').hidden = !want;
}
function go() {
  const h = location.hash.slice(1).split('?')[0] || 'today';
  current = VIEWS[h] || h === 'search' ? h : 'today';
  toggleNav(false);
  render();
}
window.addEventListener('hashchange', go);
$('#menuBtn').onclick = () => toggleNav();
$('#navBackdrop').onclick = () => toggleNav(false);
$('#newTaskBtn').onclick = () => taskForm();
$('#callBtn').onclick = () => liveCall();
$('#globalSearch').addEventListener('input', e => { searchQ = e.target.value.trim(); if (searchQ) { if (location.hash !== '#search') location.hash = 'search'; else render(); } else if (current === 'search') location.hash = 'today'; });
let searchQ = '';

function render() {
  renderNav();
  const v = $('#view');
  v.classList.toggle('wide', current === 'board');
  $('#viewTitle').textContent = current === 'search' ? 'Search' : VIEWS[current].title;
  ({ today: viewToday, tasks: viewTasks, conversations: viewConversations, board: viewBoard, feedback: viewFeedback, recordings: viewRecordings, contacts: viewContacts, templates: viewTemplates, digest: viewDigest, data: viewData, settings: viewSettings, search: viewSearch }[current])(v);
  renderBanner();
}

// ---------- shared list renderers ----------
function taskItem(t) {
  const cat = t.category ? `<span class="pill cat">${esc(t.category)}</span>` : '';
  const pr = t.priority === 'Urgent' || t.priority === 'High' ? `<span class="pill p-${slug(t.priority)}">${esc(t.priority)}</span>` : '';
  return `<div class="item" data-task="${t.id}">
    <div><div class="t">${esc(t.title)}</div>
      <div class="meta">${t.customer ? `<span>👤 ${esc(t.customer)}</span>` : ''}${t.channel ? `<span>${esc(t.channel)}</span>` : ''}${cat}${pr}${t.kind ? `<span>${esc(t.kind)}</span>` : ''}${t.votes > 1 ? `<span class="votes">×${t.votes} asks</span>` : ''}</div>
      ${t.followUp ? `<div class="meta">↪ ${esc(t.followUp)} ${t.followUpDue ? `<span class="${dueClass(t)}">· ${esc(dueText(t))}</span>` : ''}</div>` : (t.followUpDue ? `<div class="meta"><span class="${dueClass(t)}">${esc(dueText(t))}</span></div>` : '')}
    </div>
    <div class="side"><span class="pill s-${slug(t.status)}">${esc(t.status)}</span>${t.owner ? `<span class="small">→ <b>${esc(t.owner)}</b>${t.owner2 ? ` + <b>${esc(t.owner2)}</b>` : ''}</span>` : '<span class="small muted">Unassigned</span>'}${t.reply && !t.replySent ? `<span class="small ${t.replyApproved ? '' : 'due-today'}">${t.replyApproved ? 'Reply approved' : 'Reply needs approval'}</span>` : ''}<span class="small muted">${fmtDT(t.createdAt)}</span></div>
  </div>`;
}
function convItem(c) {
  return `<div class="item" data-conv="${c.id}">
    <div><div class="t">${esc(c.subject || c.summary?.slice(0, 80) || '(no subject)')}</div>
      <div class="meta"><span>👤 ${esc(c.customer || 'Unknown')}</span><span>${esc(c.channel || '')}${c.direction ? ' · ' + esc(c.direction) : ''}</span>${c.duration ? `<span>⏱ ${fmtDur(c.duration)}</span>` : ''}${c.category ? `<span class="pill cat">${esc(c.category)}</span>` : ''}</div>
      ${c.summary && c.subject ? `<div class="meta">${esc(c.summary.slice(0, 140))}</div>` : ''}
    </div>
    <div class="side"><span class="small muted">${fmtDT(c.at || c.createdAt)}</span>${(c.taskIds || []).length ? `<span class="small">${c.taskIds.length} task${c.taskIds.length > 1 ? 's' : ''}</span>` : ''}</div>
  </div>`;
}
function bindItems(root) {
  $$('[data-task]', root).forEach(e => e.onclick = () => taskForm(S.tasks.find(t => t.id === e.dataset.task)));
  $$('[data-conv]', root).forEach(e => e.onclick = () => convForm(S.conversations.find(c => c.id === e.dataset.conv)));
  $$('[data-rec]', root).forEach(e => e.onclick = () => recordingForm(S.recordings.find(r => r.id === e.dataset.rec)));
  $$('[data-contact]', root).forEach(e => e.onclick = () => contactForm(S.contacts.find(r => r.id === e.dataset.contact)));
}
const listOrEmpty = (items, fn, emptyMsg) => items.length ? `<div class="list boxed">${items.map(fn).join('')}</div>` : `<div class="empty">${emptyMsg}</div>`;
const byNewest = (a, b) => (b.at || b.createdAt || '').localeCompare(a.at || a.createdAt || '');
function byDue(a, b) { return (a.followUpDue || '9999').localeCompare(b.followUpDue || '9999') || PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || byNewest(a, b); }

// ---------- Today ----------
function viewToday(v) {
  const open = S.tasks.filter(t => t.status !== 'Done');
  const d = today();
  const overdue = open.filter(t => t.followUpDue && t.followUpDue < d);
  const dueToday = open.filter(t => t.followUpDue === d);
  const unassigned = open.filter(t => !t.owner);
  const todays = S.conversations.filter(c => localDate(c.at || c.createdAt) === d);
  const byOwner = {};
  for (const t of open) { (byOwner[t.owner || 'Unassigned'] ||= []).push(t); if (t.owner2) (byOwner[t.owner2] ||= []).push(t); }
  v.innerHTML = `
    <div class="cards">
      <div class="stat" data-go="tasks?open"><b>${open.length}</b><span>Open tasks</span></div>
      <div class="stat ${overdue.length ? 'alert' : ''}" data-go="tasks?overdue"><b>${overdue.length}</b><span>Overdue follow-ups</span></div>
      <div class="stat" data-go="tasks?today"><b>${dueToday.length}</b><span>Due today</span></div>
      <div class="stat ${unassigned.length ? 'alert' : ''}" data-go="tasks?unassigned"><b>${unassigned.length}</b><span>Not routed yet</span></div>
      <div class="stat" data-go="conversations"><b>${todays.length}</b><span>Conversations today</span></div>
    </div>
    ${!S.owners.length ? `<div class="card"><h2>Start here</h2><p>Add the owners and what each one handles, then draw the routes on the routing board. New tasks will then suggest the right person automatically.</p><div class="row"><a class="btn primary" href="#settings">Add owners</a><a class="btn" href="#board">Open routing board</a></div></div>` : ''}
    <div class="grid2">
      <div><h2>Needs attention</h2>${listOrEmpty([...overdue, ...dueToday, ...unassigned.filter(t => !overdue.includes(t) && !dueToday.includes(t))].slice(0, 12), taskItem, 'Nothing overdue or waiting to be routed. Nice work.')}</div>
      <div><h2>Open work by owner</h2>${Object.keys(byOwner).length ? `<div class="card"><table class="simple"><tr><th>Owner</th><th>Open</th><th>Overdue</th></tr>${Object.entries(byOwner).sort((a, b) => b[1].length - a[1].length).map(([o, ts]) => `<tr><td><a href="#tasks" data-owner="${esc(o)}">${esc(o)}</a></td><td>${ts.length}</td><td class="${ts.some(t => dueClass(t) === 'overdue') ? 'overdue' : ''}">${ts.filter(t => dueClass(t) === 'overdue').length}</td></tr>`).join('')}</table></div>` : '<div class="empty">No open tasks.</div>'}
      <h2>Today's conversations</h2>${listOrEmpty(todays.sort(byNewest), convItem, 'No conversations logged today. Use <b>📞 Live call</b> or log an email from Conversations.')}</div>
    </div>`;
  $$('[data-go]', v).forEach(e => e.onclick = () => {
    const [view, f] = e.dataset.go.split('?');
    if (view === 'tasks') viewState.tasks = { ...viewState.tasks, status: f === 'open' || !f ? 'open' : f, owner: '' };
    location.hash = view;
    if (current === view) render();
  });
  $$('[data-owner]', v).forEach(e => e.onclick = () => { viewState.tasks = { ...viewState.tasks, status: 'open', owner: e.dataset.owner }; });
  bindItems(v);
}

// ---------- Tasks ----------
function filterTasks(f) {
  const d = today();
  return S.tasks.filter(t => {
    if (f.status === 'open' && t.status === 'Done') return false;
    if (f.status === 'overdue' && !(t.status !== 'Done' && t.followUpDue && t.followUpDue < d)) return false;
    if (f.status === 'today' && !(t.status !== 'Done' && t.followUpDue === d)) return false;
    if (f.status === 'unassigned' && !(t.status !== 'Done' && !t.owner)) return false;
    if (STATUSES.includes(f.status) && t.status !== f.status) return false;
    if (f.owner && (t.owner || 'Unassigned') !== f.owner && t.owner2 !== f.owner) return false;
    if (f.category && t.category !== f.category) return false;
    if (f.kind && t.kind !== f.kind) return false;
    if (f.q && !JSON.stringify(t).toLowerCase().includes(f.q.toLowerCase())) return false;
    return true;
  });
}
function viewTasks(v) {
  const f = viewState.tasks;
  const list = filterTasks(f).sort(f.status === 'Done' ? byNewest : byDue);
  const statusOpts = [['open', 'All open'], ['overdue', 'Overdue'], ['today', 'Due today'], ['unassigned', 'Not routed'], ...STATUSES.map(s => [s, s]), ['all', 'Everything']];
  v.innerHTML = `
    <div class="filters">
      <select id="fStatus">${statusOpts.map(([k, l]) => `<option value="${esc(k)}" ${f.status === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <select id="fOwner">${opts(['Unassigned', ...ownerNames()], f.owner, 'All owners')}</select>
      <select id="fCat">${opts(catNames(), f.category, 'All categories')}</select>
      <select id="fKind">${opts(KINDS, f.kind, 'All types')}</select>
      <input id="fQ" type="search" placeholder="Filter…" value="${esc(f.q)}">
      <span class="spacer"></span>
      <button class="btn" id="expTasks">Export these to CSV</button>
    </div>
    <p class="muted small">${list.length} task${list.length === 1 ? '' : 's'}</p>
    ${listOrEmpty(list, taskItem, 'No tasks match. Use <b>＋ New task</b> to add one.')}`;
  const upd = () => { viewState.tasks = { status: $('#fStatus').value, owner: $('#fOwner').value, category: $('#fCat').value, kind: $('#fKind').value, q: $('#fQ').value }; viewTasks(v); };
  ['#fStatus', '#fOwner', '#fCat', '#fKind'].forEach(s => $(s, v).onchange = upd);
  $('#fQ', v).oninput = debounce(upd, 250);
  $('#expTasks', v).onclick = () => exportCSV('tasks', list);
  bindItems(v);
  if (f.q) { const q = $('#fQ', v); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function catInfo(name) { return S.categories.find(c => c.name === name) || {}; }
// Warn about things the playbook says never to write down (passwords, card numbers, bank info, EINs).
function sensitiveHits(text) {
  const t = String(text || '');
  const hits = [];
  if (/\b(?:\d[ -]?){13,16}\b/.test(t)) hits.push('a card-like number');
  if (/\b\d{2}-\d{7}\b/.test(t) || /\bEIN\s*[:#]?\s*\d{9}\b/i.test(t)) hits.push('an EIN');
  if (/\b(password|passcode|pwd)\s*[:=]/i.test(t) || /\bpassword is\b/i.test(t)) hits.push('a password');
  if (/\b(routing|account)\s*(number|no\.?|#)\s*[:#]?\s*\d{6,}/i.test(t)) hits.push('bank details');
  return hits;
}
// The playbook's writing rules: no jargon, no fluff, no emojis, start with "Hey [name]".
function styleIssues(text) {
  const t = String(text || ''), low = t.toLowerCase(), out = [];
  const words = PLAYBOOK.jargon.filter(w => new RegExp(`\\b${w.replace(/ /g, '\\s+')}s?\\b`, 'i').test(low));
  if (words.length) out.push(`jargon: ${words.join(', ')}`);
  for (const f of PLAYBOOK.fluff) if (low.includes(f)) out.push(`fluff: "${f}"`);
  if (/\p{Extended_Pictographic}/u.test(t)) out.push('emoji');
  if (t.trim() && !/^hey\b/i.test(t.trim())) out.push('start with "Hey [first name],"');
  if (/\bit'?s fixed\b/i.test(t)) out.push('"it\'s fixed": only once it\'s live and you checked it');
  return out;
}
function taskForm(t, preset = {}) {
  const isNew = !t;
  t = t || { status: 'New', priority: 'Normal', channel: 'Email', votes: 1, history: [], checks: {}, ...preset };
  if (isNew && t.customer) { const ct = S.contacts.find(c => c.name.toLowerCase() === t.customer.toLowerCase()); if (ct) { t.setup = t.setup || ct.setup; t.plan = t.plan || ct.plan; } }
  const conv = t.conversationId && S.conversations.find(c => c.id === t.conversationId);
  const recs = S.recordings.filter(r => (r.taskIds || []).includes(t.id));
  openModal(`
    <form id="tf">
      <div class="modal-head"><h2>${isNew ? 'New task' : 'Task'}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="field"><label>What's the request?</label><input name="title" required value="${esc(t.title)}" placeholder="e.g. Scorecard shows the wrong revenue" autofocus></div>
      <div class="grid3">
        <div class="field"><label>Customer</label><input name="customer" id="tfCust" list="dlContacts" value="${esc(t.customer)}" placeholder="Name or company"></div>
        <div class="field"><label>HighLevel setup</label><select name="setup" id="tfSetup">${opts(PLAYBOOK.setups, t.setup || 'Not checked yet')}</select></div>
        <div class="field"><label>Plan</label><select name="plan" id="tfPlan">${opts(PLAYBOOK.plans, t.plan || 'Unknown')}</select></div>
      </div>
      <div class="grid3">
        <div class="field"><label>Came in by</label><select name="channel">${opts(CHANNELS, t.channel)}</select></div>
        <div class="field"><label>Type</label><select name="kind">${opts(KINDS, t.kind, '—')}</select></div>
        <div class="field"><label>Priority</label><select name="priority">${opts(PRIORITIES, t.priority)}</select></div>
      </div>
      <div class="grid3">
        <div class="field"><label>Category</label><select name="category" id="tfCat"><option value="">— choose —</option>${catGroups(t.category)}</select></div>
        <div class="field"><label>Route to owner</label><select name="owner" id="tfOwner">${opts(ownerNames(), t.owner, 'Unassigned')}</select><div class="suggest" id="tfSuggest"></div></div>
        <div class="field"><label>Also tag</label><select name="owner2" id="tfOwner2">${opts(ownerNames(), t.owner2, '—')}</select></div>
      </div>
      <div id="tfTip"></div>
      <div id="tfChecks"></div>
      <div class="field"><label>Details</label><textarea name="details" id="tfDetails" placeholder="What the customer said and saw. Never write down passwords, card numbers, bank info or EINs.">${esc(t.details)}</textarea><div class="suggest" id="tfSens"></div></div>
      <div class="grid3">
        <div class="field" style="grid-column: span 2"><label>Follow-up action</label><input name="followUp" id="tfFollow" list="dlActions" value="${esc(t.followUp)}" placeholder="e.g. Call customer back"></div>
        <div class="field"><label>Follow-up due</label><input type="date" name="followUpDue" value="${esc(t.followUpDue)}"></div>
      </div>
      <details ${t.reply ? 'open' : ''}><summary class="small" style="cursor:pointer;margin-bottom:8px"><b>Reply to the customer</b> ${t.reply ? (t.replySent ? '· ✅ sent' : t.replyApproved ? '· approved, not sent' : '· waiting for approval') : ''}</summary>
        <div class="row" style="margin-bottom:6px"><select id="tfTpl" style="width:auto"><option value="">Start from a template…</option>${S.templates.map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join('')}</select><button type="button" class="btn small" id="tfReplyCopy">Copy reply</button></div>
        <textarea name="reply" id="tfReply" style="min-height:140px" placeholder="Hey [first name],">${esc(t.reply)}</textarea>
        <div class="suggest" id="tfStyle"></div>
        <div class="row small" style="margin:6px 0 12px"><label style="margin:0"><input type="checkbox" name="replyApproved" value="1" ${t.replyApproved ? 'checked' : ''} style="width:auto"> Exact text approved by ${esc(t.owner || 'the owner')}</label>
        <label style="margin:0"><input type="checkbox" name="replySent" value="1" ${t.replySent ? 'checked' : ''} style="width:auto"> Sent and checked in Sent</label></div>
      </details>
      <div class="grid3">
        <div class="field"><label>Status</label><select name="status">${opts(STATUSES, t.status)}</select></div>
        <div class="field"><label>Times asked (repeat requests)</label><input type="number" min="1" name="votes" value="${esc(t.votes || 1)}"></div>
        <div class="field"><label>Add a note to the history</label><input name="note" placeholder="Optional update…"></div>
      </div>
      ${conv ? `<p class="small">From conversation: <a href="#" id="tfConv">${esc(conv.subject || conv.customer || 'open')}</a></p>` : ''}
      ${recs.length ? `<p class="small">Recordings: ${recs.map(r => `<a href="#" data-rec-link="${r.id}">${esc(r.title)}</a>`).join(', ')}</p>` : ''}
      ${(t.history || []).length ? `<h3>History</h3><div class="history">${[...t.history].reverse().map(h => `<div><span class="muted">${fmtDT(h.at)}</span> — ${esc(h.text)}</div>`).join('')}</div>` : ''}
      <datalist id="dlContacts">${S.contacts.map(c => `<option value="${esc(c.name)}">${esc(c.company || '')}</option>`).join('')}</datalist>
      <datalist id="dlActions">${[...new Set([...S.board.nodes.filter(n => n.type === 'action').map(n => n.label), ...S.categories.map(c => c.followUp).filter(Boolean)])].map(a => `<option value="${esc(a)}">`).join('')}</datalist>
      <div class="modal-foot">
        ${!isNew ? '<button type="button" class="btn danger" id="tfDel">Delete</button><button type="button" class="btn" id="tfVote">＋1 asked again</button><button type="button" class="btn" id="tfCopy">Copy for Slack</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn" data-close>Cancel</button>
        <button class="btn primary" id="tfSave">${isNew ? 'Save task' : 'Save'}</button>
      </div>
    </form>`, root => {
    const cat = $('#tfCat', root), own = $('#tfOwner', root), own2 = $('#tfOwner2', root), sug = $('#tfSuggest', root), fol = $('#tfFollow', root);
    const checks = { ...(t.checks || {}) };
    const showChecks = () => {
      const ci = catInfo(cat.value);
      $('#tfTip', root).innerHTML = ci.tip ? `<p class="small" style="margin:0 0 10px">💡 ${esc(ci.tip)}</p>` : '';
      const items = ci.collect || [];
      $('#tfChecks', root).innerHTML = items.length ? `<div class="field"><label>What to collect (from the playbook)</label><div class="chips">${items.map((x, i) => `<label class="chip" style="padding-right:10px;color:var(--ink)"><input type="checkbox" data-ck="${i}" ${checks[x] ? 'checked' : ''} style="width:auto"> ${esc(x)}</label>`).join('')}</div></div>` : '';
      $$('[data-ck]', root).forEach(b => b.onchange = () => { checks[items[+b.dataset.ck]] = b.checked; });
    };
    const showSuggest = (auto) => {
      const s = suggestFor(cat.value);
      const ci = catInfo(cat.value);
      if (auto && !fol.value && (s.actions[0] || ci.followUp)) fol.value = ci.followUp || s.actions[0];
      if (!s.owners.length) { sug.innerHTML = cat.value ? '<span class="muted">No owner for this one. Handle it yourself or pick someone.</span>' : ''; return; }
      if (auto && !own.value) own.value = s.owners[0];
      if (auto && !own2.value && s.owners[1]) own2.value = s.owners[1];
      sug.innerHTML = 'Route: ' + s.owners.map(o => `<button type="button" class="btn small" data-o="${esc(o)}">${esc(o)}</button>`).join(' ');
      $$('[data-o]', sug).forEach(b => b.onclick = () => { own.value = b.dataset.o; });
    };
    cat.onchange = () => { showSuggest(true); showChecks(); };
    showSuggest(false); showChecks();
    $('#tfCust', root).onchange = e => { const ct = S.contacts.find(c => c.name.toLowerCase() === e.target.value.trim().toLowerCase()); if (ct) { if (ct.setup) $('#tfSetup', root).value = ct.setup; if (ct.plan) $('#tfPlan', root).value = ct.plan; } };
    const sens = () => { const h = sensitiveHits($('#tfDetails', root).value + '\n' + $('#tfReply', root).value); $('#tfSens', root).innerHTML = h.length ? `<span class="overdue">⚠️ This looks like ${h.join(' and ')}. The playbook says never to write these down. Please remove it.</span>` : ''; return h; };
    const style = () => { const s = styleIssues($('#tfReply', root).value); $('#tfStyle', root).innerHTML = s.length && $('#tfReply', root).value.trim() ? `<span class="due-today">Check: ${esc(s.join(' · '))}</span>` : ''; };
    $('#tfDetails', root).oninput = debounce(sens, 300);
    $('#tfReply', root).oninput = debounce(() => { sens(); style(); }, 300);
    sens(); style();
    $('#tfTpl', root).onchange = e => {
      const tp = S.templates.find(x => x.id === e.target.value); if (!tp) return;
      const first = ($('#tfCust', root).value || '').split(/\s+/)[0];
      $('#tfReply', root).value = fillTemplate(tp.body, first); style(); e.target.value = '';
    };
    $('#tfReplyCopy', root).onclick = () => copy($('#tfReply', root).value);
    $('#tf', root).onsubmit = async e => {
      e.preventDefault();
      if (sens().length && !confirmInline($('#tfSave', root))) { toast('Sensitive info found. Tap Save again to keep it anyway.', 4000); return; }
      const o = formObj(e.target);
      const rec = { ...t, ...o, votes: Math.max(1, parseInt(o.votes) || 1), replyApproved: !!o.replyApproved, replySent: !!o.replySent, checks };
      if (rec.owner2 === rec.owner) rec.owner2 = '';
      delete rec.note;
      const hist = [...(t.history || [])];
      const route = [rec.owner, rec.owner2].filter(Boolean).join(' + ');
      if (isNew) hist.push({ at: stamp(), text: `Created${route ? ' and routed to ' + route : ''}` });
      else {
        if ((o.owner || '') !== (t.owner || '') || (o.owner2 || '') !== (t.owner2 || '')) hist.push({ at: stamp(), text: route ? `Routed to ${route}` : 'Unassigned' });
        if (o.status !== t.status) hist.push({ at: stamp(), text: `Status: ${t.status} → ${o.status}` });
        if (rec.replyApproved && !t.replyApproved) hist.push({ at: stamp(), text: 'Reply approved' });
        if (rec.replySent && !t.replySent) hist.push({ at: stamp(), text: 'Reply sent and checked in Sent' });
      }
      if (o.note) hist.push({ at: stamp(), text: o.note });
      if (isNew && rec.owner && rec.status === 'New') rec.status = 'Routed';
      rec.history = hist;
      if (rec.status === 'Done' && !t.doneAt) rec.doneAt = stamp();
      const saved = await DB.put('tasks', rec);
      if (rec.customer) {
        await ensureContact(rec.customer);
        const ct = (await DB.all('contacts')).find(c => c.name.toLowerCase() === rec.customer.toLowerCase());
        if (ct && ((rec.setup && rec.setup !== 'Not checked yet' && ct.setup !== rec.setup) || (rec.plan && rec.plan !== 'Unknown' && ct.plan !== rec.plan)))
          await DB.put('contacts', { ...ct, setup: rec.setup !== 'Not checked yet' ? rec.setup : ct.setup, plan: rec.plan !== 'Unknown' ? rec.plan : ct.plan });
      }
      if (isNew && rec.conversationId) {
        const c = S.conversations.find(x => x.id === rec.conversationId);
        if (c) await DB.put('conversations', { ...c, taskIds: [...new Set([...(c.taskIds || []), saved.id])] });
      }
      closeModal(); toast(isNew ? 'Task saved' : 'Saved');
    };
    if (!isNew) {
      $('#tfDel', root).onclick = async () => { if (confirmInline($('#tfDel', root))) { await DB.remove('tasks', t.id); closeModal(); toast('Task deleted'); } };
      $('#tfVote', root).onclick = async () => { await DB.put('tasks', { ...t, votes: (t.votes || 1) + 1, history: [...(t.history || []), { at: stamp(), text: 'Another customer asked for this' }] }); closeModal(); toast('Counted another ask'); };
      $('#tfCopy', root).onclick = () => copy(taskSummary(t));
    }
    const cl = $('#tfConv', root); if (cl) cl.onclick = e => { e.preventDefault(); convForm(conv); };
    $$('[data-rec-link]', root).forEach(a => a.onclick = e => { e.preventDefault(); recordingForm(S.recordings.find(r => r.id === a.dataset.recLink)); });
  });
}
function catGroups(sel) {
  const groups = {};
  for (const c of S.categories) (groups[c.group || 'Other'] ||= []).push(c.name);
  const order = ['Operations', 'Sales & Marketing', 'Other'];
  return Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9))
    .map(g => `<optgroup label="${esc(g === 'Operations' ? 'Operations (Austin)' : g === 'Sales & Marketing' ? 'Sales & Marketing (Jacob)' : g)}">${opts(groups[g], sel)}</optgroup>`).join('');
}
function fillTemplate(body, first) {
  let out = body;
  if (first) out = out.replace(/\{first name\}/g, first);
  if (mySignoff) out = out.replace(/\{my name\}/g, mySignoff);
  return out;
}
let mySignoff = '';
// Templates contain {placeholders}; ignore those when checking style.
function tplIssues(body) { return styleIssues(String(body || '').replace(/\{[^}]*\}/g, 'x')); }
// Two-tap confirm without a blocking dialog.
function confirmInline(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = 'Tap again to confirm';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3000);
  return false;
}
function taskSummary(t) {
  const checks = Object.entries(t.checks || {}).filter(([, v]) => v).map(([k]) => k);
  return [`*${t.title}*`, t.customer && `Customer: ${t.customer}${t.setup && t.setup !== 'Not checked yet' ? ` (${t.setup})` : ''}${t.plan && t.plan !== 'Unknown' ? ` · ${t.plan}` : ''}`, t.category && `Area: ${t.category}`, t.kind && `Type: ${t.kind}`, t.priority !== 'Normal' && `Priority: ${t.priority}`,
    (t.owner || t.owner2) && `Owner: ${[t.owner, t.owner2].filter(Boolean).join(' + ')}`, t.followUp && `Next: ${t.followUp}${t.followUpDue ? ' (by ' + fmtD(t.followUpDue) + ')' : ''}`, t.votes > 1 && `Asked ${t.votes} times`, checks.length && `Collected: ${checks.join('; ')}`, t.details && `\n${t.details}`].filter(Boolean).join('\n');
}
async function ensureContact(name) {
  if (!name || S.contacts.some(c => c.name.toLowerCase() === name.toLowerCase())) return;
  await DB.put('contacts', { name });
}

// ---------- Conversations ----------
function viewConversations(v) {
  const f = viewState.conv;
  const list = S.conversations.filter(c => (!f.channel || c.channel === f.channel) && (!f.q || JSON.stringify(c).toLowerCase().includes(f.q.toLowerCase()))).sort(byNewest);
  v.innerHTML = `
    <div class="filters">
      <button class="btn primary" id="newConv">＋ Log email / message</button>
      <button class="btn" id="newCall">📞 Live call</button>
      <select id="cCh">${opts(CHANNELS, f.channel, 'All channels')}</select>
      <input id="cQ" type="search" placeholder="Filter…" value="${esc(f.q)}">
      <span class="spacer"></span><button class="btn" id="expConv">Export to CSV</button>
    </div>
    ${listOrEmpty(list, convItem, 'No conversations yet. Log your morning and evening emails here, and use Live call while you\'re on the phone.')}`;
  $('#newConv', v).onclick = () => convForm();
  $('#newCall', v).onclick = () => liveCall();
  $('#cCh', v).onchange = e => { f.channel = e.target.value; viewConversations(v); };
  $('#cQ', v).oninput = debounce(e => { f.q = $('#cQ').value; viewConversations(v); const q = $('#cQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250);
  $('#expConv', v).onclick = () => exportCSV('conversations', list);
  bindItems(v);
}
function callSummary(c) {
  return [`*${c.channel === 'Phone call' ? 'Call' : c.channel || 'Conversation'} with ${c.customer || 'customer'}*${c.subject ? ': ' + c.subject : ''}`,
    c.found && `Found: ${c.found}`, c.fixed && `Fixed: ${c.fixed}`, c.open && `Still open: ${c.open}`, c.nextOwner && `Next step: ${c.nextOwner}`,
    !c.found && !c.fixed && c.summary && c.summary].filter(Boolean).join('\n');
}
function toLocalInput(iso) { const d = iso ? new Date(iso) : new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
function convForm(c, preset = {}) {
  const isNew = !c;
  c = c || { channel: 'Email', direction: 'Inbound', at: stamp(), taskIds: [], ...preset };
  const tasks = S.tasks.filter(t => (c.taskIds || []).includes(t.id) || t.conversationId === c.id);
  const recs = S.recordings.filter(r => r.conversationId === c.id);
  openModal(`
    <form id="cf">
      <div class="modal-head"><h2>${isNew ? 'Log a conversation' : 'Conversation'}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="grid3">
        <div class="field"><label>Customer</label><input name="customer" list="dlContacts2" value="${esc(c.customer)}" autofocus></div>
        <div class="field"><label>Channel</label><select name="channel">${opts(CHANNELS, c.channel)}</select></div>
        <div class="field"><label>Direction</label><select name="direction">${opts(['Inbound', 'Outbound'], c.direction)}</select></div>
      </div>
      <div class="grid3">
        <div class="field" style="grid-column: span 2"><label>Subject</label><input name="subject" value="${esc(c.subject)}"></div>
        <div class="field"><label>When</label><input type="datetime-local" name="at" value="${toLocalInput(c.at)}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>Category</label><select name="category"><option value="">—</option>${catGroups(c.category)}</select></div>
        <div class="field"><label>Duration (minutes, calls)</label><input type="number" min="0" step="0.5" name="durationMin" value="${c.duration ? (c.duration / 60).toFixed(1) : ''}"></div>
      </div>
      <div class="field"><label>Summary / what they need</label><textarea name="summary">${esc(c.summary)}</textarea></div>
      <div class="field"><label>Notes (what you told them, next steps)</label><textarea name="notes">${esc(c.notes)}</textarea></div>
      <div class="grid2">
        <div class="field"><label>What I found</label><input name="found" value="${esc(c.found)}"></div>
        <div class="field"><label>What I fixed</label><input name="fixed" value="${esc(c.fixed)}"></div>
        <div class="field"><label>Still open</label><input name="open" value="${esc(c.open)}"></div>
        <div class="field"><label>Next step owner</label><select name="nextOwner">${opts(ownerNames(), c.nextOwner, '—')}</select></div>
      </div>
      ${tasks.length ? `<h3>Tasks from this conversation</h3><div class="list boxed">${tasks.map(taskItem).join('')}</div>` : ''}
      ${recs.length ? `<p class="small">Recordings: ${recs.map(r => `<a href="#" data-rec-link="${r.id}">${esc(r.title)}</a>`).join(', ')}</p>` : ''}
      <datalist id="dlContacts2">${S.contacts.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <div class="modal-foot">
        ${!isNew ? '<button type="button" class="btn danger" id="cfDel">Delete</button><button type="button" class="btn" id="cfSum">Copy summary for Slack</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn" data-close>Cancel</button>
        <button type="submit" class="btn" name="andTask" value="1">Save + create task</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>`, root => {
    bindItems(root);
    $$('[data-rec-link]', root).forEach(a => a.onclick = e => { e.preventDefault(); recordingForm(S.recordings.find(r => r.id === a.dataset.recLink)); });
    $('#cf', root).onsubmit = async e => {
      e.preventDefault();
      const andTask = e.submitter && e.submitter.name === 'andTask';
      const o = formObj(e.target);
      const rec = { ...c, ...o, at: o.at ? new Date(o.at).toISOString() : stamp(), duration: o.durationMin ? Math.round(parseFloat(o.durationMin) * 60) : (c.duration || 0) };
      delete rec.durationMin;
      const saved = await DB.put('conversations', rec);
      if (rec.customer) await ensureContact(rec.customer);
      closeModal(); toast('Conversation saved');
      if (andTask) taskForm(null, { title: rec.subject || '', customer: rec.customer, channel: rec.channel, category: rec.category, details: rec.summary, conversationId: saved.id });
    };
    if (!isNew) $('#cfSum', root).onclick = () => copy(callSummary(c));
    if (!isNew) $('#cfDel', root).onclick = async () => { if (confirmInline($('#cfDel', root))) { await DB.remove('conversations', c.id); closeModal(); toast('Deleted'); } };
  });
}

// ---------- Live call capture ----------
function liveCall() {
  const started = Date.now();
  let rec = null, chunks = [], recStart = 0, stream = null;
  openModal(`
    <form id="lc">
      <div class="modal-head"><h2>📞 Live call</h2><span class="timer" id="lcTimer">0:00</span></div>
      <div class="grid3">
        <div class="field"><label>Caller</label><input name="customer" list="dlContacts3" autofocus placeholder="Name"></div>
        <div class="field"><label>Company / account email</label><input name="phone"></div>
        <div class="field"><label>Direction</label><select name="direction">${opts(['Inbound', 'Outbound'], 'Inbound')}</select></div>
      </div>
      <div class="grid2">
        <div class="field"><label>What's it about?</label><input name="subject" placeholder="Short subject"></div>
        <div class="field"><label>Category</label><select name="category"><option value="">—</option>${catGroups('')}</select></div>
      </div>
      <div class="row small" style="margin-bottom:10px"><label style="margin:0;color:var(--ink)"><input type="checkbox" name="verified" value="1" style="width:auto"> Verified name, company and account email</label>
        <label style="margin:0;color:var(--ink)"><input type="checkbox" name="consent" value="1" style="width:auto"> Asked "Mind if I record so I don't miss anything?"</label></div>
      <div class="field"><label>Notes (type as you talk)</label><textarea name="summary" style="min-height:120px" placeholder="What they're seeing, what you tried… Never write down passwords, cards or EINs."></textarea></div>
      <div class="grid2">
        <div class="field"><label>What I found</label><input name="found"></div>
        <div class="field"><label>What I fixed live</label><input name="fixed"></div>
        <div class="field"><label>Still open</label><input name="open"></div>
        <div class="field"><label>Next step owner</label><select name="nextOwner">${opts(ownerNames(), '', '—')}</select></div>
      </div>
      <div class="row">
        ${window.MediaRecorder ? '<button type="button" class="btn" id="lcRec">🎙️ Record audio on this device</button><span id="lcRecState" class="small muted"></span>' : ''}
      </div>
      <p class="small muted">Only record with the caller's consent. If you record with Fathom or Plaud instead, add it later under Recordings. Same day: post the summary in #clearpath-support and send the follow-up email.</p>
      <datalist id="dlContacts3">${S.contacts.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <div class="modal-foot">
        <button type="button" class="btn" id="lcCancel">Discard</button>
        <span class="spacer"></span>
        <button type="submit" class="btn" name="andTask" value="1">End call + create task</button>
        <button type="submit" class="btn primary">End call + save</button>
      </div>
    </form>`, root => {
    const tick = setInterval(() => { const el = $('#lcTimer'); if (el) el.textContent = fmtDur((Date.now() - started) / 1000); }, 500);
    const stopRec = () => new Promise(res => {
      if (!rec || rec.state === 'inactive') return res(null);
      rec.onstop = () => { stream && stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); };
      rec.stop();
    });
    const rb = $('#lcRec', root);
    if (rb) rb.onclick = async () => {
      if (rec && rec.state === 'recording') { await stopRec(); rb.textContent = '🎙️ Recording saved with the call'; rb.disabled = true; $('#lcRecState').innerHTML = ''; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        rec = new MediaRecorder(stream, recorderOptions()); chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        rec.start(1000); recStart = Date.now();
        rb.textContent = '⏹ Stop recording'; $('#lcRecState').innerHTML = '<span class="rec-dot"></span> Recording';
      } catch (err) { toast('Microphone not available: ' + err.message); }
    };
    $('#lcCancel', root).onclick = async () => { if (confirmInline($('#lcCancel', root))) { await stopRec(); closeModal(); } };
    $('#lc', root).onsubmit = async e => {
      e.preventDefault();
      const andTask = e.submitter && e.submitter.name === 'andTask';
      const o = formObj(e.target);
      const blob = await stopRec();
      const conv = await DB.put('conversations', { customer: o.customer, channel: 'Phone call', direction: o.direction, subject: o.subject, category: o.category, summary: o.summary, notes: o.phone ? `Company / email: ${o.phone}` : '', found: o.found, fixed: o.fixed, open: o.open, nextOwner: o.nextOwner, verified: !!o.verified, consent: !!o.consent, at: new Date(started).toISOString(), duration: Math.round((Date.now() - started) / 1000), taskIds: [] });
      if (o.customer) await ensureContact(o.customer);
      if (blob) {
        const r = await DB.put('recordings', { title: `Call with ${o.customer || 'caller'} — ${fmtDT(new Date(started).toISOString())}`, source: 'In-app recording', at: new Date(started).toISOString(), customer: o.customer, conversationId: conv.id, duration: Math.round((Date.now() - recStart) / 1000), hasAudio: true, audioDevice: await DB.deviceId(), mime: blob.type, taskIds: [] });
        await DB.blobPut(r.id, blob);
      }
      closeModal(); toast('Call logged');
      if (andTask) taskForm(null, { title: o.subject, customer: o.customer, channel: 'Phone call', category: o.category, details: [o.summary, o.open && `Still open: ${o.open}`].filter(Boolean).join('\n'), owner: o.nextOwner, conversationId: conv.id });
      else if (o.found || o.fixed || o.open) { copy(callSummary(conv)); toast('Call logged. Summary copied for #clearpath-support', 4000); }
    };
    return () => { clearInterval(tick); if (rec && rec.state === 'recording') { rec.stop(); stream && stream.getTracks().forEach(t => t.stop()); } };
  });
}

// ---------- Routing board ----------
function viewBoard(v) {
  v.innerHTML = `
    <div class="filters">
      <button class="btn" id="bLock"></button>
      <button class="btn" data-add="request">＋ Request type</button>
      <button class="btn" data-add="owner">＋ Owner</button>
      <button class="btn" data-add="action">＋ Follow-up action</button>
      <button class="btn" data-add="note">＋ Note</button>
      <button class="btn" id="bImport" title="Add a box for every category and owner that isn't on the board yet">Add my categories & owners</button>
      <span class="spacer"></span>
      <button class="btn small" id="bLayout">Tidy layout</button>
      <button class="btn small" id="bFit">Fit</button>
      <button class="btn small" id="bZin">＋</button><button class="btn small" id="bZout">−</button>
      <button class="btn small" id="bExport">Save image</button>
    </div>
    <div class="board-wrap">
      <div class="board-host" id="boardHost"></div>
      <div class="board-side">
        <div class="card" id="bSel"></div>
        <div class="card"><h3>How it works</h3>
          <p class="small">The board starts <b>locked</b> so nothing moves by accident. Tap <b>Unlock to edit</b>, then drag a box to move it, or drag from the <b>round handle</b> on a box's right edge onto another box to draw an arrow. Tap an arrow or box to edit or delete it. Drag to pan; pinch with two fingers (or use the mouse wheel) to zoom.</p>
          <p class="small"><b>Request type → Owner</b> arrows become routing rules: when you pick that category on a new task, the owner is filled in. <b>Owner → Action</b> or <b>Request type → Action</b> arrows fill in the follow-up.</p>
          <div class="legend"><span><i style="background:var(--n-request);border-color:var(--n-request-b)"></i>Request type (matches a category)</span><span><i style="background:var(--n-owner);border-color:var(--n-owner-b)"></i>Owner</span><span><i style="background:var(--n-action);border-color:var(--n-action-b)"></i>Follow-up action</span><span><i style="background:var(--n-note);border-color:var(--n-note-b)"></i>Note</span></div>
        </div>
        <div class="card" id="bRules"></div>
      </div>
    </div>`;
  const saveBoard = debounce(async st => { S.board = await DB.put('board', { ...st, id: 'main' }); renderRules(); }, 300);
  Board.onSelect = sel => {
    const box = $('#bSel');
    if (!box) return;
    if (!sel || !sel.item) { box.innerHTML = '<h3>Nothing selected</h3><p class="small muted">Tap a box or an arrow.</p>'; return; }
    if (Board.locked) {
      const st = Board.state;
      if (sel.kind === 'node') {
        const n = sel.item;
        const outs = st.edges.filter(e => e.from === n.id).map(e => st.nodes.find(x => x.id === e.to)?.label).filter(Boolean);
        const ins = st.edges.filter(e => e.to === n.id).map(e => st.nodes.find(x => x.id === e.from)?.label).filter(Boolean);
        box.innerHTML = `<h3>${esc(n.label)}</h3><p class="small muted">${esc(Board.TYPES[n.type].label)}</p>${outs.length ? `<p class="small">→ ${outs.map(esc).join(', ')}</p>` : ''}${ins.length ? `<p class="small">From: ${ins.map(esc).join(', ')}</p>` : ''}<p class="small muted">🔒 Unlock the board to change this.</p>`;
      } else {
        const e = sel.item, a = st.nodes.find(n => n.id === e.from), b = st.nodes.find(n => n.id === e.to);
        box.innerHTML = `<h3>Arrow</h3><p class="small">${esc(a?.label)} → ${esc(b?.label)}${e.label ? ` (${esc(e.label)})` : ''}</p><p class="small muted">🔒 Unlock the board to change this.</p>`;
      }
      return;
    }
    if (sel.kind === 'node') {
      const n = sel.item;
      box.innerHTML = `<h3>${esc(Board.TYPES[n.type].label)}</h3>
        <div class="field"><label>Name</label><input id="bLabel" value="${esc(n.label)}"></div>
        <div class="field"><label>Kind</label><select id="bType">${Object.entries(Board.TYPES).map(([k, t]) => `<option value="${k}" ${k === n.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select></div>
        ${n.type === 'request' && !catNames().some(c => c.toLowerCase() === n.label.toLowerCase()) ? '<p class="small">This isn\'t a category yet. <button class="btn small" id="bMkCat">Make it a category</button></p>' : ''}
        ${n.type === 'owner' && !ownerNames().some(c => c.toLowerCase() === n.label.toLowerCase()) ? '<p class="small">This isn\'t in your owners list yet. <button class="btn small" id="bMkOwner">Add to owners</button></p>' : ''}
        <button class="btn danger small" id="bDel">Delete box</button>`;
      $('#bLabel').oninput = debounce(e => Board.updateSelected({ label: e.target.value || '(untitled)' }), 300);
      $('#bType').onchange = e => Board.updateSelected({ type: e.target.value });
      const mc = $('#bMkCat'); if (mc) mc.onclick = async () => { await DB.put('categories', { name: n.label, order: S.categories.length }); toast('Category added'); };
      const mo = $('#bMkOwner'); if (mo) mo.onclick = async () => { await DB.put('owners', { name: n.label, handles: [] }); toast('Owner added'); };
    } else {
      const e = sel.item, a = Board.state.nodes.find(n => n.id === e.from), b = Board.state.nodes.find(n => n.id === e.to);
      box.innerHTML = `<h3>Arrow</h3><p class="small">${esc(a?.label)} → ${esc(b?.label)}</p>
        <div class="field"><label>Label (optional)</label><input id="bELabel" value="${esc(e.label)}" placeholder="e.g. if urgent"></div>
        <div class="row"><button class="btn small" id="bFlip">Reverse direction</button><button class="btn danger small" id="bDel">Delete arrow</button></div>`;
      $('#bELabel').oninput = debounce(ev => Board.updateSelected({ label: ev.target.value }), 300);
      $('#bFlip').onclick = () => Board.updateSelected({ from: e.to, to: e.from });
    }
    $('#bDel').onclick = () => Board.deleteSelected();
  };
  Board.mount($('#boardHost', v), structuredClone(S.board), saveBoard);
  const applyLock = locked => {
    Board.setLocked(locked);
    const b = $('#bLock', v);
    b.innerHTML = locked ? '🔒 Locked · Unlock to edit' : '🔓 Editing · Lock';
    b.classList.toggle('primary', !locked);
    $$('[data-add], #bImport, #bLayout', v).forEach(x => { x.disabled = locked; x.hidden = locked; });
  };
  DB.meta('boardLocked').then(val => applyLock(val !== false));
  $('#bLock', v).onclick = async () => { const nv = !Board.locked; await DB.meta('boardLocked', nv); applyLock(nv); };
  setTimeout(() => Board.fit(), 0);
  $$('[data-add]', v).forEach(b => b.onclick = () => {
    const type = b.dataset.add;
    Board.addNode(type, type === 'note' ? 'Note' : type === 'owner' ? 'New owner' : type === 'action' ? 'New action' : 'New request type');
    setTimeout(() => { const l = $('#bLabel'); if (l) { l.focus(); l.select(); } }, 0);
  });
  $('#bImport', v).onclick = () => {
    let n = 0;
    for (const c of catNames()) if (!Board.has('request', c)) { Board.addNode('request', c); n++; }
    for (const o of ownerNames()) if (!Board.has('owner', o)) { Board.addNode('owner', o); n++; }
    if (n) Board.autoLayout(); toast(n ? `Added ${n} boxes` : 'Everything is already on the board');
  };
  $('#bLayout', v).onclick = () => Board.autoLayout();
  $('#bFit', v).onclick = () => Board.fit();
  $('#bZin', v).onclick = () => Board.zoomAt(1.2);
  $('#bZout', v).onclick = () => Board.zoomAt(1 / 1.2);
  $('#bExport', v).onclick = () => exportBoardSVG();
  function renderRules() {
    const r = Board.rules(Board.state);
    const rows = Object.entries(r.ownerFor);
    const el = $('#bRules'); if (!el) return;
    el.innerHTML = `<h3>Routing rules from your arrows</h3>${rows.length ? `<table class="simple">${rows.map(([k, os]) => {
      const label = Board.state.nodes.find(n => n.type === 'request' && n.label.toLowerCase() === k)?.label || k;
      return `<tr><td>${esc(label)}</td><td>→ ${esc(os.join(', '))}${(r.actionFor[k] || []).length ? `<br><span class="muted small">then: ${esc(r.actionFor[k].join(', '))}</span>` : ''}</td></tr>`;
    }).join('')}</table>` : '<p class="small muted">No request type → owner arrows yet.</p>'}`;
  }
  renderRules();
}
function exportBoardSVG() {
  const svg = $('.board-svg'); if (!svg) return;
  const clone = svg.cloneNode(true);
  const css = `.node rect{stroke-width:1.5}.n-request rect{fill:#e7f0fb;stroke:#2b5f9e}.n-owner rect{fill:#e5efe6;stroke:#2f5d3a}.n-action rect{fill:#fbf0dc;stroke:#a86400}.n-note rect{fill:#f1f1f1;stroke:#8a8a8a;stroke-dasharray:4 3}.node-kind{font:10.5px sans-serif;fill:#66706a;text-transform:uppercase}.node-label{font:600 14px sans-serif;fill:#1d241f}.handle,.edge-hit{display:none}.edge{stroke:#66706a;stroke-width:2}.arrow-head{fill:#66706a}.edge-label{font:12px sans-serif;fill:#1d241f}`;
  const st = document.createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = css; clone.prepend(st);
  const r = svg.getBoundingClientRect();
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); clone.setAttribute('width', r.width); clone.setAttribute('height', r.height);
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#fff'); clone.insertBefore(bg, clone.children[1]);
  download(`routing-board-${today()}.svg`, new XMLSerializer().serializeToString(clone), 'image/svg+xml');
}

// ---------- Feedback for builders ----------
function viewFeedback(v) {
  const fb = S.tasks.filter(t => ['Problem / bug', 'Feature request', 'Feedback'].includes(t.kind));
  const group = kind => fb.filter(t => t.kind === kind).sort((a, b) => (b.votes || 1) - (a.votes || 1) || byNewest(a, b));
  const block = (kind, title) => { const l = group(kind); return `<h2>${title} <span class="muted small">(${l.length})</span></h2>${listOrEmpty(l, taskItem, 'None yet.')}`; };
  v.innerHTML = `<p class="muted">Bugs, feature requests and feedback, ranked by how many customers asked. Set a task's <b>Type</b> to put it here, and use <b>＋1 asked again</b> when another customer brings up the same thing.</p>
    <div class="row" style="margin-bottom:12px"><button class="btn" id="fbCopy">Copy report for the builders</button><button class="btn" id="fbCsv">Export to CSV</button></div>
    ${block('Problem / bug', '🐞 Problems / bugs')}<br>${block('Feature request', '✨ Feature requests')}<br>${block('Feedback', '💬 General feedback')}`;
  $('#fbCopy', v).onclick = () => copy(['Problem / bug', 'Feature request', 'Feedback'].map(k => `${k.toUpperCase()}\n` + (group(k).filter(t => t.status !== 'Done').map(t => `- ${t.title}${t.votes > 1 ? ` (asked ${t.votes}×)` : ''}${t.category ? ` [${t.category}]` : ''}${t.status ? ` — ${t.status}` : ''}`).join('\n') || '- none open')).join('\n\n'));
  $('#fbCsv', v).onclick = () => exportCSV('tasks', fb);
  bindItems(v);
}

// ---------- Recordings ----------
// ---------- Plaud round trip ----------
// Out: the audio goes to Plaud named only with a short code and the date/time (no customer names).
// Back: the transcript or summary comes back by share (Android) or paste, matched by that code.
let plaudOn = true, appStarted = false;
const PLAUD_OK = /(mp4|m4a|mpeg|mp3|wav|aac|3gp|x-m4a)/i;
function plaudCode() {
  const A = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  return 'CP-' + [...crypto.getRandomValues(new Uint8Array(4))].map(x => A[x % A.length]).join('');
}
function plaudFileStem(r) {
  const d = new Date(r.at || r.createdAt || Date.now());
  const p = n => String(n).padStart(2, '0');
  return `${r.plaudCode} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
}
// Recorders: prefer a format Plaud takes directly.
function recorderOptions() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return {};
  for (const t of ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']) if (MediaRecorder.isTypeSupported(t)) return { mimeType: t };
  return {};
}
// Convert audio Plaud may not accept (e.g. WebM) to a 16 kHz mono WAV, which is fine for speech.
async function toWav(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  let audio;
  try { audio = await ctx.decodeAudioData(buf); } finally { ctx.close && ctx.close(); }
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate);
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Blob([out], { type: 'audio/wav' });
}
function extFor(type) {
  if (/wav/.test(type)) return 'wav';
  if (/mpeg|mp3/.test(type)) return 'mp3';
  if (/aac/.test(type)) return 'aac';
  if (/3gp/.test(type)) return '3gp';
  return 'mp4';
}
async function sendToPlaud(rec) {
  let blob = await DB.blobGet(rec.id);
  if (!blob) { toast('The audio for this recording is on your other device. Send it from there.', 5000); return; }
  const r = { ...rec };
  if (!r.plaudCode) r.plaudCode = plaudCode();
  if (!PLAUD_OK.test(blob.type || '')) {
    toast('Getting the audio ready for Plaud…', 8000);
    try { blob = await toWav(blob); } catch (e) { toast('Could not convert this audio: ' + e.message, 6000); return; }
  }
  const name = `${plaudFileStem(r)}.${extFor(blob.type)}`;
  await DB.put('recordings', { ...r, plaudStatus: 'sent', plaudSentAt: stamp() });
  if (Platform.android) {
    try {
      const uri = await Platform.saveAndroid(name, blob, 'Plaud');
      await Platform.share(uri, name);
      toast(`Pick Plaud in the share menu. It's named ${r.plaudCode}.`, 6000);
    } catch (e) { toast('Could not share: ' + e.message, 6000); }
    return;
  }
  download(name, blob);
  openModal(`<div class="modal-head"><h2>Upload it to Plaud</h2></div>
    <p class="small">Saved <b>${esc(name)}</b>. Upload that file on Plaud's website (or in the Plaud app). It only carries the code <b>${esc(r.plaudCode)}</b> and the date, with no names.</p>
    <p class="small muted">When Plaud has transcribed it, copy the transcript in Plaud and use <b>Paste from Plaud</b> here.</p>
    <div class="modal-foot"><button class="btn" data-close>Close</button><button class="btn primary" id="plOpen">Open Plaud</button></div>`, root => {
    $('#plOpen', root).onclick = () => { Platform.openExternal('https://web.plaud.ai/'); closeModal(); };
  });
}
// Decide whether pasted Plaud text is a transcript (timestamps / speakers) or a summary.
function guessKind(text) {
  const lines = text.split('\n').slice(0, 40);
  const ts = lines.filter(l => /\b\d{1,2}:\d{2}(:\d{2})?\b/.test(l) || /^\s*(speaker\s*\d+|[A-Z][a-z]+ ?[A-Z]?[a-z]*)\s*[:：]/i.test(l)).length;
  return ts >= Math.min(3, Math.ceil(lines.length / 4)) ? 'transcript' : 'summary';
}
function findCode(text) { const m = String(text || '').match(/\bCP-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}\b/i); return m ? m[0].toUpperCase() : null; }
// Paste / receive Plaud text. `target` = a recording to attach to (when opened from a recording).
async function plaudPaste(target, shared) {
  let text = shared ? (shared.text || '') : '';
  if (!shared) { try { text = await navigator.clipboard.readText(); } catch {} }
  const code = findCode(`${shared?.subject || ''} ${shared?.name || ''} ${text}`);
  let match = target || (code && S.recordings.find(r => (r.plaudCode || '').toUpperCase() === code));
  const waiting = S.recordings.filter(r => r.plaudCode).sort(byNewest).slice(0, 50);
  const others = S.recordings.filter(r => !r.plaudCode).sort(byNewest).slice(0, 50);
  const label = r => `${r.plaudCode ? r.plaudCode + ' · ' : ''}${r.title}`;
  openModal(`<form id="ppf"><div class="modal-head"><h2>${shared ? 'From Plaud' : 'Paste from Plaud'}</h2><button type="button" class="icon-btn" data-close>✕</button></div>
    <p class="small muted">In Plaud, open the recording and use <b>Copy</b> (transcript or summary), or <b>Export › TXT</b> and share it to Support Desk.</p>
    <div class="field"><label>Attach to</label><select id="ppRec">
      ${match ? '' : '<option value="">— choose the recording —</option>'}
      ${waiting.length ? `<optgroup label="Sent to Plaud">${waiting.map(r => `<option value="${r.id}" ${match && match.id === r.id ? 'selected' : ''}>${esc(label(r))}</option>`).join('')}</optgroup>` : ''}
      ${others.length ? `<optgroup label="Other recordings">${others.map(r => `<option value="${r.id}" ${match && match.id === r.id ? 'selected' : ''}>${esc(label(r))}</option>`).join('')}</optgroup>` : ''}
      <option value="__new">＋ New recording</option></select>
      ${code ? `<p class="small">Found code <b>${esc(code)}</b>${match ? ` → ${esc(match.title)}` : ', but no recording has it on this device'}.</p>` : ''}</div>
    <div class="field"><label>This is the</label><select id="ppKind"><option value="transcript">Transcript</option><option value="summary">Summary / notes</option></select></div>
    <div class="field"><label>Text from Plaud</label><textarea id="ppText" style="min-height:200px" placeholder="Long-press and Paste here">${esc(text)}</textarea>
      <div class="row"><button type="button" class="btn small" id="ppFile">Or open a .txt file…</button></div></div>
    <p class="small"><label style="display:inline;color:var(--ink)"><input type="checkbox" id="ppReplace" style="width:auto"> Replace what's already there (otherwise it's added below)</label></p>
    <div class="modal-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Attach</button></div></form>`, root => {
    const kind = $('#ppKind', root), ta = $('#ppText', root);
    if (text) kind.value = guessKind(text);
    ta.oninput = debounce(() => { kind.value = guessKind(ta.value); const c = findCode(ta.value); const r = c && S.recordings.find(x => (x.plaudCode || '').toUpperCase() === c); if (r) $('#ppRec', root).value = r.id; }, 400);
    $('#ppFile', root).onclick = async () => { const f = await pickFile('.txt,text/plain'); if (f) { ta.value = await f.text(); ta.oninput(); } };
    $('#ppf', root).onsubmit = async e => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body) { toast('Paste the text from Plaud first'); return; }
      if (sensitiveHits(body).length) toast('Heads up: this text may include sensitive numbers. Check it.', 5000);
      let recId = $('#ppRec', root).value;
      let rec;
      if (recId === '__new' || !recId) rec = { title: code ? `Plaud ${code}` : 'Plaud recording', source: 'Plaud', at: stamp(), taskIds: [], plaudCode: code || undefined };
      else rec = S.recordings.find(r => r.id === recId);
      const field = kind.value;
      const val = $('#ppReplace', root).checked || !rec[field] ? body : `${rec[field]}\n\n${body}`;
      await DB.put('recordings', { ...rec, [field]: val, source: rec.source || 'Plaud', plaudStatus: 'back', plaudBackAt: stamp() });
      closeModal(); toast(`${field === 'transcript' ? 'Transcript' : 'Summary'} attached`);
    };
  });
}
// Android: text shared from Plaud into the app ("Share › Support Desk").
async function checkSharedIn() {
  if (!Platform.android || !appStarted || DB.isLocked() || !$('#modal').hidden) return;
  try {
    const res = await window.Capacitor.nativePromise('ShareIn', 'getPending', {});
    if (res && res.share && (res.share.text || '').trim()) plaudPaste(null, res.share);
    else if (res && res.share && res.share.error) toast(res.share.error, 5000);
  } catch {}
}
if (Platform.android) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkSharedIn, 400); });
  setInterval(() => { if (!document.hidden) checkSharedIn(); }, 3000);
}

function viewRecordings(v) {
  const list = [...S.recordings].sort(byNewest);
  v.innerHTML = `
    <div class="filters"><button class="btn primary" id="newRec">＋ Add recording</button>${window.MediaRecorder ? '<button class="btn" id="recNow">🎙️ Record a voice note</button>' : ''}${plaudOn ? '<button class="btn" id="plPaste">📋 Paste from Plaud</button>' : ''}<span class="spacer"></span><button class="btn" id="expRec">Export to CSV</button></div>
    <p class="muted small">Keep track of Plaud recordings, call recordings and voice notes. ${plaudOn ? 'Send a recording to Plaud and it goes with only a code and the date, never names. Bring the transcript back with Paste from Plaud (or share it from Plaud to this app on Android).' : 'Paste the Plaud link and transcript, or attach the audio file.'} Audio files stay on the device they were added on; the details and transcript sync.</p>
    ${listOrEmpty(list, r => `<div class="item" data-rec="${r.id}"><div><div class="t">${r.plaudCode ? `<span class="pill code">${esc(r.plaudCode)}</span> ` : ''}${esc(r.title)}</div><div class="meta"><span>${esc(r.source || '')}</span>${r.plaudStatus === 'sent' ? '<span>⏳ at Plaud</span>' : r.plaudStatus === 'back' ? '<span>✅ back from Plaud</span>' : ''}${r.customer ? `<span>👤 ${esc(r.customer)}</span>` : ''}${r.duration ? `<span>⏱ ${fmtDur(r.duration)}</span>` : ''}${r.transcript ? '<span>📝 transcript</span>' : ''}${r.hasAudio ? '<span>🔊 audio</span>' : ''}${r.link ? '<span>🔗 link</span>' : ''}</div></div><div class="side"><span class="small muted">${fmtDT(r.at || r.createdAt)}</span></div></div>`, 'No recordings yet.')}`;
  $('#newRec', v).onclick = () => recordingForm();
  const rn = $('#recNow', v); if (rn) rn.onclick = () => voiceNote();
  const pp = $('#plPaste', v); if (pp) pp.onclick = () => plaudPaste();
  $('#expRec', v).onclick = () => exportCSV('recordings', list);
  bindItems(v);
}
function voiceNote() {
  let rec, stream, chunks = [], start;
  openModal(`<div class="modal-head"><h2>🎙️ Voice note</h2><span class="timer" id="vnT">0:00</span></div>
    <p class="small muted">Records from this device's microphone. Saved under Recordings.</p>
    <div class="modal-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="vnBtn">Start</button></div>`, root => {
    let tick;
    $('#vnBtn', root).onclick = async () => {
      const b = $('#vnBtn', root);
      if (!rec) {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Microphone not available: ' + e.message); return; }
        rec = new MediaRecorder(stream, recorderOptions()); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(1000); start = Date.now();
        tick = setInterval(() => { const t = $('#vnT'); if (t) t.textContent = fmtDur((Date.now() - start) / 1000); }, 500);
        b.textContent = '⏹ Stop and save';
      } else {
        rec.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          const r = await DB.put('recordings', { title: `Voice note — ${fmtDT(stamp())}`, source: 'In-app recording', at: new Date(start).toISOString(), duration: Math.round((Date.now() - start) / 1000), hasAudio: true, audioDevice: await DB.deviceId(), mime: blob.type, taskIds: [] });
          await DB.blobPut(r.id, blob); closeModal(); recordingForm(S.recordings.find(x => x.id === r.id) || r);
        };
        rec.stop();
      }
    };
    return () => { clearInterval(tick); if (rec && rec.state === 'recording') { rec.onstop = null; rec.stop(); stream.getTracks().forEach(t => t.stop()); } };
  });
}
function recordingForm(r) {
  const isNew = !r;
  r = r || { source: 'Plaud', at: stamp(), taskIds: [] };
  const openTasks = S.tasks.filter(t => t.status !== 'Done' || (r.taskIds || []).includes(t.id)).sort(byNewest).slice(0, 200);
  openModal(`
    <form id="rf">
      <div class="modal-head"><h2>${isNew ? 'Add recording' : 'Recording'}${r.plaudCode ? ` <span class="pill code">${esc(r.plaudCode)}</span>` : ''}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="field"><label>Title</label><input name="title" required value="${esc(r.title)}" autofocus placeholder="e.g. Call with Smith Land Co about estimates"></div>
      <div class="grid3">
        <div class="field"><label>Source</label><select name="source">${opts(SOURCES, r.source)}</select></div>
        <div class="field"><label>When</label><input type="datetime-local" name="at" value="${toLocalInput(r.at)}"></div>
        <div class="field"><label>Customer</label><input name="customer" value="${esc(r.customer)}" list="dlC4"></div>
      </div>
      <div class="field"><label>Link (Plaud share link, cloud drive, etc.)</label><input name="link" type="url" value="${esc(r.link)}" placeholder="https://…"></div>
      <div class="field"><label>Audio file on this device</label>
        <div id="rfAudio">${r.hasAudio ? '<span class="small muted">Loading audio…</span>' : ''}</div>
        <div class="row"><button type="button" class="btn small" id="rfAttach">Attach audio file…</button>${plaudOn ? '<button type="button" class="btn small" id="rfPlaud">📤 Send to Plaud</button><button type="button" class="btn small" id="rfPaste">📋 Paste from Plaud</button>' : ''}</div>
        ${plaudOn && r.plaudCode ? `<p class="small muted">In Plaud this one is named <b>${esc(r.plaudCode)}</b>${r.plaudSentAt ? `, sent ${esc(fmtDT(r.plaudSentAt))}` : ''}.</p>` : ''}</div>
      <div class="field"><label>Summary</label><textarea name="summary">${esc(r.summary)}</textarea></div>
      <div class="field"><label>Transcript</label><textarea name="transcript" style="min-height:140px">${esc(r.transcript)}</textarea></div>
      <div class="grid2">
        <div class="field"><label>Linked tasks</label><select name="taskIds" multiple size="5">${openTasks.map(t => `<option value="${t.id}" ${(r.taskIds || []).includes(t.id) ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select><span class="small muted">Ctrl/long-press to pick several</span></div>
        <div class="field"><label>Conversation</label><select name="conversationId"><option value="">—</option>${S.conversations.slice().sort(byNewest).slice(0, 200).map(c => `<option value="${c.id}" ${c.id === r.conversationId ? 'selected' : ''}>${esc(fmtDT(c.at) + ' · ' + (c.customer || '') + ' · ' + (c.subject || ''))}</option>`).join('')}</select></div>
      </div>
      <datalist id="dlC4">${S.contacts.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <div class="modal-foot">${!isNew ? '<button type="button" class="btn danger" id="rfDel">Delete</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div>
    </form>`, root => {
    let newBlob = null, url;
    const showAudio = async () => {
      const box = $('#rfAudio', root);
      const blob = newBlob || (r.id && r.hasAudio ? await DB.blobGet(r.id) : null);
      if (blob) { url && URL.revokeObjectURL(url); url = URL.createObjectURL(blob); box.innerHTML = `<audio controls src="${url}" style="width:100%"></audio><button type="button" class="btn small" id="rfDl">Download audio</button>`; $('#rfDl', root).onclick = () => download(`${slug(r.title || 'recording')}.${(blob.type.split('/')[1] || 'webm').split(';')[0]}`, blob); }
      else if (r.hasAudio) box.innerHTML = '<span class="small muted">The audio file is on your other device. The details and transcript are here.</span>';
    };
    showAudio();
    $('#rfAttach', root).onclick = async () => { const f = await pickFile('audio/*'); if (f) { newBlob = f; if (!$('[name=title]', root).value) $('[name=title]', root).value = f.name.replace(/\.[^.]+$/, ''); showAudio(); } };
    const save = async () => {
      const form = $('#rf', root);
      if (!form.reportValidity()) return null;
      const fd = new FormData(form);
      const o = formObj(form);
      const cur = (r.id && S.recordings.find(x => x.id === r.id)) || r;
      const rec = { ...cur, ...o, taskIds: fd.getAll('taskIds'), at: o.at ? new Date(o.at).toISOString() : stamp() };
      if (newBlob) { rec.hasAudio = true; rec.audioDevice = await DB.deviceId(); rec.mime = newBlob.type; rec.fileName = newBlob.name || ''; }
      const saved = await DB.put('recordings', rec);
      if (newBlob) { await DB.blobPut(saved.id, newBlob); newBlob = null; }
      return saved;
    };
    const pb = $('#rfPlaud', root);
    if (pb) pb.onclick = async () => {
      if (!newBlob && !(r.id && r.hasAudio && await DB.blobGet(r.id))) { toast(r.hasAudio ? 'The audio is on your other device. Send it from there.' : 'Attach or record the audio first', 4000); return; }
      const saved = await save(); if (!saved) return;
      closeModal(); await sendToPlaud(saved);
    };
    const pst = $('#rfPaste', root);
    if (pst) pst.onclick = async () => { const saved = await save(); if (!saved) return; closeModal(); plaudPaste(saved); };
    $('#rf', root).onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const o = formObj(e.target);
      const rec = { ...r, ...o, taskIds: fd.getAll('taskIds'), at: o.at ? new Date(o.at).toISOString() : stamp() };
      if (newBlob) { rec.hasAudio = true; rec.audioDevice = await DB.deviceId(); rec.mime = newBlob.type; rec.fileName = newBlob.name || ''; }
      const saved = await DB.put('recordings', rec);
      if (newBlob) await DB.blobPut(saved.id, newBlob);
      closeModal(); toast('Recording saved');
    };
    if (!isNew) $('#rfDel', root).onclick = async () => { if (confirmInline($('#rfDel', root))) { await DB.remove('recordings', r.id); await DB.blobDel(r.id); closeModal(); toast('Deleted'); } };
    return () => url && URL.revokeObjectURL(url);
  });
}

// ---------- Customers ----------
function viewContacts(v) {
  const q = (viewState.cq || '').toLowerCase();
  const list = S.contacts.filter(c => !q || JSON.stringify(c).toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const cnt = name => { const n = name.toLowerCase(); return { t: S.tasks.filter(t => (t.customer || '').toLowerCase() === n).length, c: S.conversations.filter(c => (c.customer || '').toLowerCase() === n).length }; };
  v.innerHTML = `<div class="filters"><button class="btn primary" id="newCt">＋ Add customer</button><input id="ctQ" type="search" placeholder="Filter…" value="${esc(viewState.cq || '')}"><span class="spacer"></span><button class="btn" id="expCt">Export to CSV</button></div>
    ${listOrEmpty(list, c => { const n = cnt(c.name); return `<div class="item" data-contact="${c.id}"><div><div class="t">${esc(c.name)}</div><div class="meta">${c.company ? `<span>🏢 ${esc(c.company)}</span>` : ''}${c.setup && c.setup !== 'Not checked yet' ? `<span class="pill cat">${esc(c.setup)}</span>` : ''}${c.email ? `<span>${esc(c.email)}</span>` : ''}${c.phone ? `<span>${esc(c.phone)}</span>` : ''}</div></div><div class="side small muted"><span>${n.t} tasks</span><span>${n.c} conversations</span></div></div>`; }, 'Customers are added automatically when you log a task or conversation.')}`;
  $('#newCt', v).onclick = () => contactForm();
  $('#ctQ', v).oninput = debounce(e => { viewState.cq = $('#ctQ').value; viewContacts(v); const i = $('#ctQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
  $('#expCt', v).onclick = () => exportCSV('contacts', list);
  bindItems(v);
}
function contactForm(c) {
  const isNew = !c; c = c || {};
  const n = (c.name || '').toLowerCase();
  const tasks = n ? S.tasks.filter(t => (t.customer || '').toLowerCase() === n).sort(byNewest) : [];
  const convs = n ? S.conversations.filter(x => (x.customer || '').toLowerCase() === n).sort(byNewest) : [];
  openModal(`<form id="ctf">
    <div class="modal-head"><h2>${isNew ? 'Add customer' : esc(c.name)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
    <div class="grid2"><div class="field"><label>Name</label><input name="name" required value="${esc(c.name)}" autofocus></div><div class="field"><label>Company</label><input name="company" value="${esc(c.company)}"></div></div>
    <div class="grid2"><div class="field"><label>Email</label><input name="email" type="email" value="${esc(c.email)}"></div><div class="field"><label>Phone</label><input name="phone" value="${esc(c.phone)}"></div></div>
    <div class="grid2"><div class="field"><label>HighLevel setup</label><select name="setup">${opts(PLAYBOOK.setups, c.setup || 'Not checked yet')}</select></div><div class="field"><label>Plan</label><select name="plan">${opts(PLAYBOOK.plans, c.plan || 'Unknown')}</select></div></div>
    <div class="field"><label>Notes (plan, setup, preferences)</label><textarea name="notes">${esc(c.notes)}</textarea></div>
    ${tasks.length ? `<h3>Tasks</h3><div class="list boxed">${tasks.map(taskItem).join('')}</div>` : ''}
    ${convs.length ? `<h3 style="margin-top:12px">Conversations</h3><div class="list boxed">${convs.map(convItem).join('')}</div>` : ''}
    <div class="modal-foot">${!isNew ? '<button type="button" class="btn danger" id="ctDel">Delete</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div>
  </form>`, root => {
    bindItems(root);
    $('#ctf', root).onsubmit = async e => { e.preventDefault(); await DB.put('contacts', { ...c, ...formObj(e.target) }); closeModal(); toast('Saved'); };
    if (!isNew) $('#ctDel', root).onclick = async () => { if (confirmInline($('#ctDel', root))) { await DB.remove('contacts', c.id); closeModal(); } };
  });
}

// ---------- Reply templates ----------
function viewTemplates(v) {
  const list = [...S.templates].sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.title.localeCompare(b.title));
  v.innerHTML = `<div class="filters"><button class="btn primary" id="newTpl">＋ New template</button><span class="spacer"></span><button class="btn" id="expTpl">Export to CSV</button></div>
    <p class="muted small">Written the playbook's way: "Hey [first name]," on its own line, 2 to 4 short paragraphs, one clear next step, no jargon or fluff. Fill in the {curly} parts. {my name} becomes your sign-off (set it under Owners &amp; categories). Nothing goes to a customer until the exact text is approved.</p>
    ${list.length ? list.map(t => `<div class="card"><div class="row"><h3 style="flex:1;margin:0">${esc(t.title)}</h3>${t.category ? `<span class="pill cat">${esc(t.category)}</span>` : ''}</div><pre class="digest" style="max-height:140px">${esc(fillTemplate(t.body))}</pre>${tplIssues(t.body).length ? `<p class="small due-today">Check: ${esc(tplIssues(t.body).join(' · '))}</p>` : ''}<div class="row"><button class="btn small" data-tcopy="${t.id}">Copy</button><button class="btn small" data-tmail="${t.id}">Open in email</button><button class="btn small" data-tedit="${t.id}">Edit</button></div></div>`).join('') : '<div class="empty">No templates yet.</div>'}`;
  const get = id => S.templates.find(t => t.id === id);
  $('#newTpl', v).onclick = () => templateForm();
  $('#expTpl', v).onclick = () => exportCSV('templates', list);
  $$('[data-tcopy]', v).forEach(b => b.onclick = () => copy(fillTemplate(get(b.dataset.tcopy).body)));
  $$('[data-tmail]', v).forEach(b => b.onclick = () => { const t = get(b.dataset.tmail); location.href = `mailto:?subject=${encodeURIComponent(t.subject || t.title)}&body=${encodeURIComponent(fillTemplate(t.body))}`; });
  $$('[data-tedit]', v).forEach(b => b.onclick = () => templateForm(get(b.dataset.tedit)));
}
function templateForm(t) {
  const isNew = !t; t = t || {};
  openModal(`<form id="tplf"><div class="modal-head"><h2>${isNew ? 'New template' : 'Edit template'}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
    <div class="grid2"><div class="field"><label>Title</label><input name="title" required value="${esc(t.title)}" autofocus></div><div class="field"><label>Category</label><select name="category"><option value="">—</option>${catGroups(t.category)}</select></div></div>
    <div class="field"><label>Email subject (optional)</label><input name="subject" value="${esc(t.subject)}"></div>
    <div class="field"><label>Reply text</label><textarea name="body" id="tplBody" style="min-height:200px" required>${esc(t.body || 'Hey {first name},\n\n\n\n{my name}')}</textarea><div class="suggest" id="tplStyle"></div></div>
    <div class="modal-foot">${!isNew ? '<button type="button" class="btn danger" id="tplDel">Delete</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, root => {
    const chk = () => { const s = tplIssues($('#tplBody', root).value); $('#tplStyle', root).innerHTML = s.length ? `<span class="due-today">Check: ${esc(s.join(' · '))}</span>` : ''; };
    $('#tplBody', root).oninput = debounce(chk, 300); chk();
    $('#tplf', root).onsubmit = async e => { e.preventDefault(); await DB.put('templates', { ...t, ...formObj(e.target) }); closeModal(); toast('Saved'); };
    if (!isNew) $('#tplDel', root).onclick = async () => { if (confirmInline($('#tplDel', root))) { await DB.remove('templates', t.id); closeModal(); } };
  });
}

// ---------- Owner digest ----------
async function viewDigest(v) {
  const last = await DB.meta('lastDigestAt');
  const h = new Date().getHours();
  const range = viewState.digestRange || 'since';
  v.innerHTML = `
    <div class="filters">
      <select id="dgRange">${[['since', `Since last digest${last ? ' (' + fmtDT(last) + ')' : ''}`], ['today', 'Today'], ['24h', 'Last 24 hours'], ['7d', 'Last 7 days']].map(([k, l]) => `<option value="${k}" ${k === range ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <select id="dgOwner">${opts(ownerNames(), viewState.digestOwner || '', 'All owners')}</select>
      <span class="spacer"></span>
      <button class="btn" id="dgCopy">Copy</button><button class="btn" id="dgMail">Open in email</button><button class="btn" id="dgTxt">Download .txt</button><button class="btn primary" id="dgMark">Mark as sent</button>
    </div>
    <pre class="digest" id="dgText"></pre>
    <p class="small muted">"Mark as sent" sets the starting point for the next digest. A ${h < 12 ? 'morning' : 'evening'} digest is built from everything since then.</p>`;
  const build = () => {
    const r = $('#dgRange').value, owner = $('#dgOwner').value;
    viewState.digestRange = r; viewState.digestOwner = owner;
    const now = new Date();
    const since = r === 'today' ? new Date(today() + 'T00:00:00') : r === '24h' ? new Date(now - 864e5) : r === '7d' ? new Date(now - 7 * 864e5) : new Date(last || today() + 'T00:00:00');
    const s = since.toISOString();
    const mine = t => !owner || t.owner === owner || t.owner2 === owner;
    const newTasks = S.tasks.filter(t => t.createdAt >= s && mine(t));
    const doneTasks = S.tasks.filter(t => t.doneAt && t.doneAt >= s && mine(t));
    const open = S.tasks.filter(t => t.status !== 'Done' && mine(t)).sort(byDue);
    const convs = S.conversations.filter(c => (c.at || c.createdAt) >= s);
    const fb = S.tasks.filter(t => t.status !== 'Done' && ['Problem / bug', 'Feature request'].includes(t.kind) && (t.votes || 1) > 1 && mine(t)).sort((a, b) => b.votes - a.votes).slice(0, 5);
    const line = t => `  • ${t.title}${t.customer ? ` — ${t.customer}` : ''}${t.category ? ` [${t.category}]` : ''}${t.priority === 'Urgent' || t.priority === 'High' ? ` (${t.priority.toUpperCase()})` : ''}${t.followUp ? `\n      Next: ${t.followUp}${t.followUpDue ? ' by ' + fmtD(t.followUpDue) : ''}` : ''}`;
    const byOwner = list => { const g = {}; for (const t of list) { (g[t.owner || 'Unassigned'] ||= []).push(t); if (t.owner2) (g[t.owner2] ||= []).push(t); } return Object.entries(g).map(([o, ts]) => `${o} (${ts.length})\n${ts.map(line).join('\n')}`).join('\n\n'); };
    const part = h < 12 ? 'Morning' : 'Evening';
    const due = open.filter(t => dueClass(t));
    const text = [
      `ClearPath Support — ${part} update, ${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}`,
      `Covering ${fmtDT(s)} to now${owner ? ` · for ${owner}` : ''}`,
      `AT A GLANCE\n  ${convs.length} conversations · ${newTasks.length} new requests · ${doneTasks.length} closed · ${open.length} still open · ${open.filter(t => dueClass(t) === 'overdue').length} overdue`,
      newTasks.length ? `NEW REQUESTS BY OWNER\n${byOwner(newTasks)}` : 'NEW REQUESTS\n  None',
      due.length ? `DUE NOW / OVERDUE\n${due.map(line).join('\n')}` : null,
      doneTasks.length ? `CLOSED\n${doneTasks.map(t => `  ✓ ${t.title}${t.owner ? ` (${t.owner})` : ''}`).join('\n')}` : null,
      fb.length ? `MOST-ASKED FOR (bugs & features)\n${fb.map(t => `  • ${t.title} — asked ${t.votes}×`).join('\n')}` : null,
      `ALL OPEN WORK\n${open.length ? byOwner(open) : '  Nothing open'}`
    ].filter(Boolean).join('\n\n');
    $('#dgText').textContent = text;
    return text;
  };
  build();
  $('#dgRange', v).onchange = build; $('#dgOwner', v).onchange = build;
  $('#dgCopy', v).onclick = () => copy(build());
  $('#dgMail', v).onclick = () => {
    const owner = $('#dgOwner').value;
    const to = S.owners.filter(o => o.email && (!owner || o.name === owner)).map(o => o.email).join(',');
    const text = build();
    location.href = `mailto:${encodeURIComponent(to).replace(/%2C/g, ',')}?subject=${encodeURIComponent(text.split('\n')[0])}&body=${encodeURIComponent(text)}`;
  };
  $('#dgTxt', v).onclick = () => download(`support-digest-${today()}.txt`, build());
  $('#dgMark', v).onclick = async () => { await DB.meta('lastDigestAt', stamp()); toast('Next digest starts from now'); viewDigest(v); };
}

// ---------- CSV ----------
const CSV_SPEC = {
  tasks: { label: 'Tasks', cols: [
    ['id', 'ID'], ['createdAt', 'Created'], ['title', 'Request', ['task', 'subject', 'request', 'title', 'summary', 'issue']], ['customer', 'Customer', ['client', 'name', 'customer name', 'company']], ['channel', 'Channel', ['source', 'via']], ['category', 'Category'], ['kind', 'Type', ['type', 'kind']], ['priority', 'Priority'], ['owner', 'Owner', ['assigned to', 'assignee', 'routed to', 'owner']], ['owner2', 'Also tag'], ['setup', 'HighLevel setup', ['setup']], ['plan', 'Plan'], ['status', 'Status'], ['followUp', 'Follow-up action', ['follow up', 'followup', 'next step', 'action']], ['followUpDue', 'Follow-up due', ['due', 'due date', 'follow-up date']], ['votes', 'Times asked', ['votes', 'count']], ['details', 'Details', ['description', 'notes', 'body']], ['reply', 'Reply draft'], ['history', 'History', null, t => (t.history || []).map(h => `${h.at}: ${h.text}`).join(' | ')], ['updatedAt', 'Updated']] },
  conversations: { label: 'Conversations', cols: [
    ['id', 'ID'], ['at', 'When', ['date', 'time', 'datetime', 'timestamp']], ['customer', 'Customer', ['name', 'client', 'from', 'caller']], ['channel', 'Channel', ['type', 'source']], ['direction', 'Direction'], ['subject', 'Subject'], ['category', 'Category'], ['duration', 'Duration (sec)', ['duration', 'seconds']], ['summary', 'Summary', ['body', 'message', 'description']], ['notes', 'Notes'], ['found', 'Found'], ['fixed', 'Fixed'], ['open', 'Still open'], ['nextOwner', 'Next step owner'], ['updatedAt', 'Updated']] },
  contacts: { label: 'Customers', cols: [
    ['id', 'ID'], ['name', 'Name', ['full name', 'customer', 'contact']], ['company', 'Company', ['business', 'organization']], ['email', 'Email', ['e-mail', 'email address']], ['phone', 'Phone', ['phone number', 'mobile', 'cell']], ['setup', 'HighLevel setup', ['setup']], ['plan', 'Plan'], ['notes', 'Notes'], ['updatedAt', 'Updated']] },
  recordings: { label: 'Recordings', cols: [
    ['id', 'ID'], ['at', 'When', ['date', 'created', 'start time']], ['title', 'Title', ['name', 'file name']], ['source', 'Source'], ['customer', 'Customer'], ['link', 'Link', ['url']], ['duration', 'Duration (sec)', ['duration']], ['summary', 'Summary'], ['transcript', 'Transcript', ['text']], ['updatedAt', 'Updated']] },
  templates: { label: 'Reply templates', cols: [['id', 'ID'], ['title', 'Title', ['name']], ['category', 'Category'], ['subject', 'Subject'], ['body', 'Reply text', ['body', 'text', 'answer', 'response']]] },
  owners: { label: 'Owners', cols: [['id', 'ID'], ['name', 'Name'], ['role', 'Role', ['title']], ['email', 'Email'], ['phone', 'Phone'], ['handles', 'Handles categories', ['handles', 'categories', 'responsible for'], o => (o.handles || []).join('; ')]] }
};
function exportCSV(store, rows) {
  const spec = CSV_SPEC[store];
  rows = rows || S[store];
  const cols = spec.cols.map(([key, label, , get]) => ({ key, label, get }));
  download(`clearpath-${store}-${today()}.csv`, CSV.stringify(rows, cols), 'text/csv');
  toast(`Exported ${rows.length} ${spec.label.toLowerCase()}`);
}
async function importCSV(store) {
  const f = await pickFile('.csv,text/csv');
  if (!f) return;
  const { headers, records } = CSV.parse(await f.text());
  const spec = CSV_SPEC[store];
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const map = {};
  for (const h of headers) {
    const n = norm(h);
    const col = spec.cols.find(([key, label]) => norm(label) === n || norm(key) === n) || spec.cols.find(([, , al]) => (al || []).some(a => norm(a) === n));
    if (col && !Object.values(map).includes(col[0])) map[h] = col[0];
  }
  const extra = headers.filter(h => !map[h]);
  openModal(`<div class="modal-head"><h2>Import ${esc(spec.label)} from CSV</h2><button class="icon-btn" data-close>✕</button></div>
    <p><b>${records.length}</b> rows in <i>${esc(f.name)}</i>. Here's how the columns line up — change any that are wrong:</p>
    <table class="simple">${headers.map(h => `<tr><td>${esc(h)}</td><td><select data-h="${esc(h)}"><option value="">(keep in notes)</option>${spec.cols.filter(c => c[0] !== 'updatedAt').map(([k, l]) => `<option value="${k}" ${map[h] === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}<option value="__skip" >(ignore)</option></select></td><td class="small muted">${esc((records[0] || {})[h] || '').slice(0, 40)}</td></tr>`).join('')}</table>
    <p class="small muted">Rows with an ID that already exists update that record. Columns kept in notes are added to the details/notes field so nothing is lost.</p>
    <div class="modal-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="impGo">Import ${records.length} rows</button></div>`, root => {
    $('#impGo', root).onclick = async () => {
      const m = {}; $$('[data-h]', root).forEach(s => m[s.dataset.h] = s.value);
      const noteField = { tasks: 'details', conversations: 'notes', contacts: 'notes', recordings: 'summary', templates: 'body', owners: 'role' }[store];
      let n = 0;
      for (const row of records) {
        const rec = {}; const extras = [];
        for (const h of headers) {
          const k = m[h], val = row[h];
          if (k === '__skip' || val === '') continue;
          if (!k) { extras.push(`${h}: ${val}`); continue; }
          rec[k] = val;
        }
        if (extras.length) rec[noteField] = [rec[noteField], extras.join('\n')].filter(Boolean).join('\n\n');
        normalizeImported(store, rec);
        if (rec.id) { const existing = await DB.get(store, rec.id); if (existing) Object.assign(existing, rec), Object.assign(rec, existing); }
        if (!rec.title && !rec.name && !rec.subject && !rec.summary) continue;
        await DB.put(store, rec); n++;
        if ((store === 'tasks' || store === 'conversations') && rec.customer && !S.contacts.some(c => c.name.toLowerCase() === rec.customer.toLowerCase())) { await ensureContact(rec.customer); S.contacts.push({ name: rec.customer }); }
      }
      closeModal(); toast(`Imported ${n} ${spec.label.toLowerCase()}`);
    };
  });
}
function normalizeImported(store, r) {
  const pickList = (val, list, fallback) => { if (!val) return fallback; const hit = list.find(x => x.toLowerCase() === String(val).toLowerCase()) || list.find(x => x.toLowerCase().startsWith(String(val).toLowerCase().slice(0, 4))); return hit || fallback; };
  const toISO = v => { if (!v) return undefined; const d = new Date(v); return isNaN(d) ? undefined : d.toISOString(); };
  if (r.createdAt) r.createdAt = toISO(r.createdAt);
  delete r.updatedAt;
  if (store === 'tasks') {
    if (!r.title && r.details) r.title = r.details.split('\n')[0].slice(0, 100);
    r.status = pickList(r.status, STATUSES, r.owner ? 'Routed' : 'New');
    r.priority = pickList(r.priority, PRIORITIES, 'Normal');
    if (r.channel) r.channel = pickList(r.channel, CHANNELS, r.channel);
    if (r.kind) r.kind = pickList(r.kind, KINDS, r.kind);
    r.votes = Math.max(1, parseInt(r.votes) || 1);
    if (r.followUpDue) { const d = new Date(r.followUpDue); if (!isNaN(d)) r.followUpDue = /^\d{4}-\d{2}-\d{2}$/.test(r.followUpDue) ? r.followUpDue : localDate(d); }
    if (typeof r.history === 'string') r.history = r.history ? r.history.split(' | ').map(x => { const i = x.indexOf(': '); return { at: x.slice(0, i), text: x.slice(i + 2) }; }) : [];
    if (!r.history) r.history = [{ at: stamp(), text: 'Imported from CSV' }];
    if (r.status === 'Done' && !r.doneAt) r.doneAt = r.createdAt || stamp();
  }
  if (store === 'conversations' || store === 'recordings') { r.at = toISO(r.at) || stamp(); if (r.duration) r.duration = parseInt(r.duration) || 0; }
  if (store === 'owners' && typeof r.handles === 'string') r.handles = r.handles.split(/[;,]/).map(s => s.trim()).filter(Boolean);
}

// ---------- Backup & sync ----------
async function backupFileName(kind = 'backup') {
  const name = slug((await DB.meta('deviceName')) || 'device');
  const d = new Date();
  return `clearpath-${kind}-${name}-${today()}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.json`;
}
async function downloadBackup(kind = 'backup') {
  const snap = await DB.snapshot();
  download(await backupFileName(kind), JSON.stringify(snap, null, 1), 'application/json');
  await DB.meta('lastBackupAt', stamp());
  renderBanner();
}
const canFolder = Platform.desktop || 'showDirectoryPicker' in window;
async function chooseBackupFolder() {
  if (Platform.desktop) {
    const dir = await window.desktop.chooseFolder();
    if (!dir) return;
    await DB.meta('desktopBackupDir', dir);
    if (await writeFolderBackup(true)) toast('Backups will be saved to that folder automatically');
    render(); return;
  }
  try {
    const dir = await window.showDirectoryPicker({ id: 'clearpath-backup', mode: 'readwrite' });
    await DB.meta('backupDir', dir);
    await writeFolderBackup(true);
    toast('Backups will be saved to that folder automatically');
    render();
  } catch (e) { if (e.name !== 'AbortError') toast('Could not use that folder: ' + e.message); }
}
async function folderPermission(ask) {
  if (Platform.desktop) return null;
  const dir = await DB.meta('backupDir');
  if (!dir) return null;
  let p = await dir.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && ask) p = await dir.requestPermission({ mode: 'readwrite' });
  return p === 'granted' ? dir : false;
}
async function writeFolderBackup(ask = false) {
  const dev = slug((await DB.meta('deviceName')) || 'device');
  const names = [`clearpath-latest-${dev}.json`, `clearpath-daily-${dev}-${today()}.json`];
  if (Platform.android || Platform.desktop) {
    const deskDir = Platform.desktop && (await DB.meta('desktopBackupDir'));
    if (Platform.desktop && !deskDir) return false;
    const snap = JSON.stringify(await DB.snapshot(), null, 1);
    for (const name of names) {
      if (Platform.android) await Platform.saveAndroid(name, new Blob([snap], { type: 'application/json' }), 'Backups');
      else await window.desktop.writeFile(deskDir, name, snap);
    }
    await DB.meta('lastBackupAt', stamp());
    await DB.meta('lastFolderBackupAt', stamp());
    return true;
  }
  const dir = await folderPermission(ask);
  if (!dir) return false;
  const snap = JSON.stringify(await DB.snapshot(), null, 1);
  for (const name of names) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable(); await w.write(snap); await w.close();
  }
  await DB.meta('lastBackupAt', stamp());
  await DB.meta('lastFolderBackupAt', stamp());
  return true;
}
const autoBackup = debounce(async () => { try { if (await writeFolderBackup(false)) renderBannerSoon(); } catch (e) { console.warn('auto-backup', e); } }, 4000);
async function syncFromFile(file) {
  let snap;
  try { snap = JSON.parse(await file.text()); } catch { toast('That file is not a valid backup'); return; }
  try {
    const need = DB.needsSecret(snap);
    let theirKey;
    if (need) {
      theirKey = await askFileSecret(snap, need.join);
      if (!theirKey) return;
    }
    const res = await DB.merge(snap, { theirKey });
    await reload();
    if (need && need.join) { toast('This device now uses the same lock as ' + (snap.deviceName || 'your other device'), 5000); renderLockBtn(); }
    if (res.conflicts.length) return showConflicts(res, snap);
    toast(`Synced: ${res.added} new, ${res.updated} updated`, 4000);
  } catch (e) { toast(e.message, 5000); }
}
function showConflicts(res, snap) {
  const label = c => c.mine.title || c.mine.name || c.mine.subject || c.store;
  const brief = r => { const { history, id, createdAt, updatedAt, device, ...rest } = r; return Object.entries(rest).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'); };
  openModal(`<div class="modal-head"><h2>${res.conflicts.length} item${res.conflicts.length > 1 ? 's were' : ' was'} changed on both devices</h2></div>
    <p class="small">Synced ${res.added} new and ${res.updated} updated items. For each item below, choose which version to keep.</p>
    ${res.conflicts.map((c, i) => `<div class="conflict"><b>${esc(label(c))}</b> <span class="muted small">(${esc(c.store)})</span>
      <div class="grid2"><div><div class="small">This device · ${fmtDT(c.mine.updatedAt)}</div><pre>${esc(brief(c.mine))}</pre><label><input type="radio" name="c${i}" value="mine" checked style="width:auto"> Keep this one</label></div>
      <div><div class="small">${esc(snap.deviceName || 'Other device')} · ${fmtDT(c.theirs.updatedAt)}</div><pre>${esc(brief(c.theirs))}</pre><label><input type="radio" name="c${i}" value="theirs" style="width:auto"> Keep this one</label></div></div></div>`).join('')}
    <div class="modal-foot"><button class="btn primary" id="cfGo">Apply choices</button></div>`, root => {
    $('#cfGo', root).onclick = async () => {
      for (let i = 0; i < res.conflicts.length; i++) await DB.resolveConflict(res.conflicts[i], $(`[name=c${i}]:checked`, root).value);
      closeModal(); toast('Sync finished');
    };
  });
}

async function viewData(v) {
  const devName = (await DB.meta('deviceName')) || '';
  const lastBackup = await DB.meta('lastBackupAt');
  const deskDir = Platform.desktop ? await DB.meta('desktopBackupDir') : null;
  const dir = Platform.desktop ? (deskDir ? { name: deskDir } : null) : await DB.meta('backupDir');
  const perm = Platform.desktop ? (deskDir ? 'granted' : null) : dir ? await dir.queryPermission({ mode: 'readwrite' }) : null;
  const syncLog = (await DB.meta('syncLog')) || {};
  const names = (await DB.meta('deviceNames')) || {};
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
  const vault = DB.vault();
  v.innerHTML = `
    <div class="card"><h2>🔒 Lock & encryption</h2>
      ${vault ? `<p class="small">✅ <b>On.</b> Everything on this device is encrypted, and so are your backup and sync files. You need your passphrase (or recovery key) to open the app or a backup.</p>
        <div class="row"><label style="margin:0">Lock automatically after</label><select id="autoLock" style="width:auto">${[[5, '5 minutes'], [10, '10 minutes'], [30, '30 minutes'], [60, '1 hour'], [0, 'Never (only when I close the app)']].map(([m, l]) => `<option value="${m}" ${m === autoLockMin ? 'selected' : ''}>${l}</option>`).join('')}</select> <span class="small muted">of not using it</span></div>
        <div class="row" style="margin-top:10px"><button class="btn primary" id="lockNow">Lock now</button><button class="btn" id="chgPass">Change passphrase</button><button class="btn" id="newRc">Make a new recovery key</button><button class="btn danger" id="lockOff">Turn off</button></div>`
      : `<p class="small">⚠️ <b>Off.</b> Anyone who can open this device or get one of your backup files can read your notes. Turn on the lock to require a passphrase and encrypt everything, including backup and sync files.</p>
        <button class="btn primary" id="lockOn">Turn on lock & encryption</button>`}
      <p class="small muted">CSV exports are plain spreadsheets and are never encrypted. Delete them once you've used them.</p>
    </div>
    <div class="card"><h2>This device</h2>
      <div class="row"><input id="devName" value="${esc(devName)}" placeholder="e.g. Laptop or Phone" style="max-width:260px"><button class="btn" id="devSave">Save name</button></div>
      <p class="small muted">The name shows up in sync and backup file names so you can tell the devices apart.
      Storage: ${persisted ? '✅ protected from automatic clean-up' : '⚠️ not yet protected'}${est ? ` · using ${(est.usage / 1048576).toFixed(1)} MB` : ''}.
      ${!persisted ? '<button class="btn small" id="persist">Protect storage</button>' : ''}</p>
    </div>
    <div class="card"><h2>Backups</h2>
      <p class="small">Last backup: <b>${lastBackup ? fmtDT(lastBackup) : 'never'}</b></p>
      ${Platform.android ? `<p class="small">✅ Saving automatically to <b>Documents › ${esc(Platform.FOLDER)} › Backups</b> on this phone (a "latest" file plus one per day). To keep a copy off the phone, point Google Drive, Syncthing or similar at that folder.</p><div class="row"><button class="btn" id="nowFolderA">Back up now</button></div>`
        : canFolder ? `<p class="small">${dir ? (perm === 'granted' ? `✅ Saving automatically to the folder <b>${esc(dir.name)}</b> (a "latest" file plus one file per day).` : `Backup folder <b>${esc(dir.name)}</b> needs permission again after a restart.`) : 'Pick a folder (for example a Google Drive, Dropbox, Nextcloud or Syncthing folder, or a USB drive) and the app saves a backup there every time something changes.'}</p>
        <div class="row">${dir && perm !== 'granted' ? '<button class="btn primary" id="reFolder">Reconnect backup folder</button>' : ''}<button class="btn ${dir ? '' : 'primary'}" id="pickFolder">${dir ? 'Change folder' : 'Choose backup folder'}</button>${dir ? '<button class="btn" id="nowFolder">Back up now</button>' : ''}</div>`
        : '<p class="small">On this device, backups are saved to your Downloads folder. Point Google Drive, Syncthing or your file manager at that folder to keep a copy off the phone.</p>'}
      <div class="row" style="margin-top:10px"><button class="btn" id="dlBackup">Download a backup file</button><button class="btn" id="restore">Restore / merge from a backup</button></div>
      <p class="small muted">Restoring merges: nothing on this device is deleted, and the newest version of each item wins. Audio files are not inside backups; keep those in your recordings folder or Plaud. ${vault ? 'Backup files are encrypted.' : '<b>Backup files are not encrypted until you turn on the lock.</b>'}</p>
    </div>
    <div class="card"><h2>Sync between laptop and phone</h2>
      <ol class="small">
        <li>On the device with the newest work, tap <b>Send sync file</b>. It saves a sync file.</li>
        <li>Get that file to the other device. The easy way is <b>Syncthing</b> (free, Linux + Android, syncs over your home Wi‑Fi with no internet needed), or any shared Google Drive/Nextcloud folder, a USB cable, or emailing it to yourself.</li>
        <li>On the other device, tap <b>Receive sync file</b> and pick it. Changes merge both ways; if the same item was edited on both, you choose which version to keep.</li>
        <li>Then do the same in the other direction so both match.</li>
      </ol>
      <div class="row"><button class="btn primary" id="sendSync">Send sync file</button><button class="btn primary" id="recvSync">Receive sync file</button></div>
      ${Object.keys(syncLog).length ? `<p class="small muted">Last synced with: ${Object.entries(syncLog).map(([d, at]) => `${esc(names[d] || 'device ' + d.slice(0, 4))} (${fmtDT(at)})`).join(', ')}</p>` : ''}
    </div>
    <div class="card"><h2>CSV import & export</h2>
      <table class="simple">${Object.entries(CSV_SPEC).map(([k, s]) => `<tr><td>${esc(s.label)}</td><td>${(S[k] || []).length}</td><td><button class="btn small" data-exp="${k}">Export CSV</button> <button class="btn small" data-imp="${k}">Import CSV</button></td></tr>`).join('')}</table>
      <p class="small muted">Imports match columns by name (for example "Assigned to" → Owner, "Due date" → Follow-up due) and let you fix the match before importing. Opens in Excel, LibreOffice and Google Sheets.</p>
    </div>
    <div class="card"><h2>About</h2><p class="small">ClearPath Support Desk ${APP_VERSION} · ${esc(Platform.name)}${Platform.native ? ` · <a href="#" id="relLink">Downloads & updates</a>` : ' · updates automatically'}</p><p class="small muted" id="updNote"></p></div>
    <div class="card"><h2>Danger zone</h2><button class="btn danger" id="wipe">Erase all data on this device</button> <span class="small muted">Download a backup first. This does not touch your other device.</span></div>`;
  if (vault) {
    $('#autoLock', v).onchange = async e => { autoLockMin = +e.target.value; await DB.meta('autoLockMin', autoLockMin); toast('Saved'); };
    $('#lockNow', v).onclick = () => lockNow();
    $('#chgPass', v).onclick = () => changePassFlow();
    $('#newRc', v).onclick = () => newRecoveryFlow();
    $('#lockOff', v).onclick = () => disableLockFlow();
  } else $('#lockOn', v).onclick = () => enableLockFlow();
  const rl = $('#relLink', v); if (rl) rl.onclick = e => { e.preventDefault(); Platform.openExternal(`https://github.com/${REPO}/releases/latest`); };
  $('#devSave', v).onclick = async () => { await DB.meta('deviceName', $('#devName').value.trim()); toast('Saved'); };
  const pe = $('#persist', v); if (pe) pe.onclick = async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Storage protected' : 'The browser said no; installing the app usually allows it'); viewData(v); };
  const pf = $('#pickFolder', v); if (pf) pf.onclick = chooseBackupFolder;
  const rf = $('#reFolder', v); if (rf) rf.onclick = async () => { if (await writeFolderBackup(true)) { toast('Backup folder reconnected'); viewData(v); renderBanner(); } };
  const nfa = $('#nowFolderA', v); if (nfa) nfa.onclick = async () => { if (await writeFolderBackup(true)) { toast('Backed up'); viewData(v); renderBanner(); } };
  const nf = $('#nowFolder', v); if (nf) nf.onclick = async () => { if (await writeFolderBackup(true)) { toast('Backed up'); viewData(v); renderBanner(); } };
  $('#dlBackup', v).onclick = async () => { await downloadBackup('backup'); viewData(v); };
  $('#restore', v).onclick = async () => { const f = await pickFile('.json,application/json'); if (f) syncFromFile(f); };
  $('#sendSync', v).onclick = async () => { await downloadBackup('sync'); toast('Sync file saved. Open it on the other device with Receive sync file.', 4500); };
  $('#recvSync', v).onclick = async () => { const f = await pickFile('.json,application/json'); if (f) syncFromFile(f); };
  $$('[data-exp]', v).forEach(b => b.onclick = () => exportCSV(b.dataset.exp));
  $$('[data-imp]', v).forEach(b => b.onclick = () => importCSV(b.dataset.imp));
  $('#wipe', v).onclick = async () => { if (!confirmInline($('#wipe', v))) return; for (const s of DB.STORES) await DB.clearStore(s); await DB.metaDel('vault'); await DB.loadVault(); DB.lock(); await DB.meta('seedVersion', 0); await DB.meta('syncLog', {}); await seed(); await reload(); toast('All data erased'); };
}

// ---------- Settings: owners & categories ----------
function viewSettings(v) {
  const groups = {};
  for (const c of S.categories) (groups[c.group || 'Other'] ||= []).push(c);
  v.innerHTML = `
    <div class="card"><h2>You</h2><div class="row"><label style="margin:0">Sign-off name for replies</label><input id="signoff" value="${esc(mySignoff)}" placeholder="Your first name" style="max-width:220px"><button class="btn" id="signSave">Save</button></div></div>
    <div class="card"><h2>Plaud</h2><label style="margin:0;color:var(--ink)"><input type="checkbox" id="plaudOn" ${plaudOn ? 'checked' : ''} style="width:auto"> Show Send to Plaud and Paste from Plaud</label><p class="small muted">Turn this off to hide the Plaud buttons. The app never connects to Plaud by itself, so everything else works offline either way. Files sent to Plaud carry only a code and the date, no names.</p></div>
    <div class="card"><h2>ClearPath Support Playbook</h2><p class="small muted">Owners, categories, routes, what-to-collect lists and reply templates come from the playbook (Draft v2, Dec 19). If Jacob and Austin change who owns what, edit it here or on the routing board.</p>
      <div class="row"><button class="btn" id="pbAdd">Add anything missing from the playbook</button><button class="btn" id="pbBoard">Reset routing board to the playbook layout</button></div></div>
    <div class="grid2">
      <div class="card"><div class="row"><h2 style="flex:1">Owners</h2><button class="btn primary small" id="addOwner">＋ Add owner</button></div>
        <p class="small muted">The people requests get routed to, and what each one handles.</p>
        ${S.owners.length ? `<table class="simple">${S.owners.map(o => `<tr><td><b>${esc(o.name)}</b>${o.role ? `<br><span class="small muted">${esc(o.role)}</span>` : ''}</td><td class="small">${(o.handles || []).map(h => `<span class="pill cat">${esc(h)}</span>`).join(' ') || '<span class="muted">—</span>'}</td><td><button class="btn small" data-eo="${o.id}">Edit</button></td></tr>`).join('')}</table>` : '<div class="empty">No owners yet.</div>'}
      </div>
      <div class="card"><div class="row"><h2 style="flex:1">Request categories</h2></div>
        <p class="small muted">Used to sort requests and to route them. Rename or remove any of these.</p>
        ${Object.entries(groups).map(([g, cs]) => `<h3 style="margin-top:10px">${esc(g)}</h3><div class="chips">${cs.map(c => `<span class="chip" title="${esc((c.owners || []).join(' + '))}">${esc(c.name)}${(c.owners || []).length ? ` <span class="muted small">→ ${esc(c.owners.join(' + '))}</span>` : ''}<button title="Rename" data-rc="${c.id}">✎</button><button title="Remove" data-dc="${c.id}">✕</button></span>`).join('')}</div>`).join('')}
        <form class="row" id="addCat" style="margin-top:10px"><input name="name" placeholder="New category" style="flex:1"><button class="btn">Add</button></form>
      </div>
    </div>`;
  $('#addOwner', v).onclick = () => ownerForm();
  $('#plaudOn', v).onchange = async e => { plaudOn = e.target.checked; await DB.meta('plaudOn', plaudOn); toast(plaudOn ? 'Plaud buttons on' : 'Plaud buttons off'); };
  $('#signSave', v).onclick = async () => { mySignoff = $('#signoff').value.trim(); await DB.meta('signoff', mySignoff); toast('Saved'); };
  $('#pbAdd', v).onclick = async () => { const n = await applyPlaybook(); toast(n ? `Added ${n} items from the playbook` : 'Everything from the playbook is already here'); };
  $('#pbBoard', v).onclick = async () => { if (!confirmInline($('#pbBoard', v))) return; await applyPlaybook({ replaceBoard: true }); toast('Routing board reset'); };
  $$('[data-eo]', v).forEach(b => b.onclick = () => ownerForm(S.owners.find(o => o.id === b.dataset.eo)));
  $('#addCat', v).onsubmit = async e => { e.preventDefault(); const n = e.target.name.value.trim(); if (!n || catNames().some(c => c.toLowerCase() === n.toLowerCase())) return; await DB.put('categories', { name: n, order: S.categories.length, group: 'Other', owners: [] }); };
  $$('[data-dc]', v).forEach(b => b.onclick = async () => { if (confirmInline(b)) await DB.remove('categories', b.dataset.dc); });
  $$('[data-rc]', v).forEach(b => b.onclick = () => {
    const c = S.categories.find(x => x.id === b.dataset.rc);
    openModal(`<form id="rcf"><div class="modal-head"><h2>Rename category</h2></div><div class="field"><input name="name" value="${esc(c.name)}" autofocus required></div><label><input type="checkbox" name="cascade" checked style="width:auto"> Also update tasks, conversations and the routing board</label><div class="modal-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Rename</button></div></form>`, root => {
      $('#rcf', root).onsubmit = async e => {
        e.preventDefault(); const n = e.target.name.value.trim(); const old = c.name;
        await DB.put('categories', { ...c, name: n });
        if (e.target.cascade.checked) await renameEverywhere('category', old, n);
        closeModal();
      };
    });
  });
}
async function renameEverywhere(field, oldName, newName) {
  if (!oldName || oldName === newName) return;
  for (const t of S.tasks) if (t[field] === oldName) await DB.put('tasks', { ...t, [field]: newName });
  if (field === 'category') {
    for (const c of S.conversations) if (c.category === oldName) await DB.put('conversations', { ...c, category: newName });
    for (const tp of S.templates) if (tp.category === oldName) await DB.put('templates', { ...tp, category: newName });
    for (const o of S.owners) if ((o.handles || []).includes(oldName)) await DB.put('owners', { ...o, handles: o.handles.map(h => h === oldName ? newName : h) });
  }
  if (field === 'owner') for (const c of S.categories) if ((c.owners || []).includes(oldName)) await DB.put('categories', { ...c, owners: c.owners.map(o => o === oldName ? newName : o) });
  if (field === 'owner') for (const t of S.tasks) if (t.owner2 === oldName) await DB.put('tasks', { ...t, owner2: newName });
  const type = field === 'category' ? 'request' : 'owner';
  const b = structuredClone(S.board); let hit = false;
  for (const n of b.nodes) if (n.type === type && n.label === oldName) { n.label = newName; hit = true; }
  if (hit) await DB.put('board', b);
}
function ownerForm(o) {
  const isNew = !o; o = o || { handles: [] };
  openModal(`<form id="of"><div class="modal-head"><h2>${isNew ? 'Add owner' : 'Edit owner'}</h2><button type="button" class="icon-btn" data-close>✕</button></div>
    <div class="grid2"><div class="field"><label>Name</label><input name="name" required value="${esc(o.name)}" autofocus></div><div class="field"><label>Role</label><input name="role" value="${esc(o.role)}" placeholder="e.g. Co-founder, product"></div></div>
    <div class="grid2"><div class="field"><label>Email (for the digest)</label><input name="email" type="email" value="${esc(o.email)}"></div><div class="field"><label>Phone</label><input name="phone" value="${esc(o.phone)}"></div></div>
    <div class="field"><label>Handles these categories</label><div class="chips">${S.categories.map(c => `<label class="chip" style="padding-right:10px;color:var(--ink)"><input type="checkbox" name="handles" value="${esc(c.name)}" ${(o.handles || []).includes(c.name) ? 'checked' : ''} style="width:auto"> ${esc(c.name)}</label>`).join('')}</div>
    <p class="small muted">Used to suggest the owner when there's no arrow for a category on the routing board.</p></div>
    <div class="modal-foot">${!isNew ? '<button type="button" class="btn danger" id="oDel">Remove</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, root => {
    $('#of', root).onsubmit = async e => {
      e.preventDefault(); const fd = new FormData(e.target); const f = formObj(e.target);
      const rec = { ...o, name: f.name, role: f.role, email: f.email, phone: f.phone, handles: fd.getAll('handles') };
      await DB.put('owners', rec);
      if (!isNew && o.name !== rec.name) await renameEverywhere('owner', o.name, rec.name);
      closeModal(); toast('Saved');
    };
    if (!isNew) $('#oDel', root).onclick = async () => { if (confirmInline($('#oDel', root))) { await DB.remove('owners', o.id); closeModal(); } };
  });
}

// ---------- Search ----------
function viewSearch(v) {
  const q = searchQ.toLowerCase();
  const m = x => JSON.stringify(x).toLowerCase().includes(q);
  const t = S.tasks.filter(m).sort(byNewest), c = S.conversations.filter(m).sort(byNewest), r = S.recordings.filter(m), ct = S.contacts.filter(m);
  v.innerHTML = `<p class="muted">Results for "${esc(searchQ)}"</p>
    <h2>Tasks (${t.length})</h2>${listOrEmpty(t.slice(0, 50), taskItem, 'None')}
    <h2 style="margin-top:16px">Conversations (${c.length})</h2>${listOrEmpty(c.slice(0, 50), convItem, 'None')}
    <h2 style="margin-top:16px">Recordings (${r.length})</h2>${listOrEmpty(r, x => `<div class="item" data-rec="${x.id}"><div class="t">${esc(x.title)}</div><div class="side small muted">${fmtDT(x.at)}</div></div>`, 'None')}
    <h2 style="margin-top:16px">Customers (${ct.length})</h2>${listOrEmpty(ct, x => `<div class="item" data-contact="${x.id}"><div class="t">${esc(x.name)}</div><div class="side small muted">${esc(x.company || '')}</div></div>`, 'None')}`;
  bindItems(v);
}

// ---------- banner, status ----------
let bannerTimer, updateInfo = null;
function renderBannerSoon() { clearTimeout(bannerTimer); bannerTimer = setTimeout(renderBanner, 200); }
async function renderBanner() {
  const net = $('#netstatus');
  net.textContent = navigator.onLine ? '● Online' : '● Offline — saving on this device';
  net.style.color = navigator.onLine ? 'var(--ok)' : 'var(--warn)';
  const last = await DB.meta('lastBackupAt');
  $('#backupstatus').textContent = last ? `Backed up ${fmtDT(last)}` : 'Not backed up yet';
  const b = $('#banner');
  const dir = await DB.meta('backupDir');
  const hasData = S.tasks.length + S.conversations.length > 0;
  let msg = '';
  if (updateInfo) msg = `<span>A new version (${esc(updateInfo.version)}) is ready.</span><button class="btn small" id="bnUpd">Download it</button>`;
  else if (!Platform.desktop && dir && dir.queryPermission && (await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') msg = `<span>Automatic backups are paused until you reconnect the backup folder.</span><button class="btn small" id="bnRe">Reconnect</button>`;
  else if (hasData && (!last || Date.now() - new Date(last) > 864e5)) msg = `<span>⚠️ ${last ? 'No backup in over a day.' : "You haven't backed up yet."}</span><button class="btn small" id="bnBk">Back up now</button><a class="small" href="#data">Set up automatic backups</a>`;
  b.innerHTML = msg ? `<div class="banner">${msg}</div>` : '';
  const up = $('#bnUpd'); if (up) up.onclick = () => Platform.openExternal(updateInfo.url);
  const re = $('#bnRe'); if (re) re.onclick = async () => { if (await writeFolderBackup(true)) { toast('Reconnected'); renderBanner(); } };
  const bk = $('#bnBk'); if (bk) bk.onclick = async () => { if ((dir || Platform.native) && await writeFolderBackup(true)) { toast('Backed up'); renderBanner(); } else downloadBackup('backup'); };
}
window.addEventListener('online', renderBanner); window.addEventListener('offline', renderBanner);

// ---------- lock screen, auto-lock, security flows ----------
let autoLockMin = 10, lastActivity = Date.now(), hiddenAt = 0;
['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (DB.vault() && !DB.isLocked() && autoLockMin && hiddenAt && Date.now() - hiddenAt > autoLockMin * 60000) lockNow();
});
setInterval(() => { if (DB.vault() && !DB.isLocked() && autoLockMin && Date.now() - lastActivity > autoLockMin * 60000) lockNow(); }, 15000);

function renderLockBtn() {
  const f = $('.top-actions'); let b = $('#navLock');
  if (DB.vault() && !b) { b = document.createElement('button'); b.id = 'navLock'; b.className = 'btn'; b.title = 'Lock now'; b.innerHTML = '🔒 <span class="hide-sm">Lock</span>'; b.onclick = () => lockNow(); f.insertBefore(b, $('#callBtn')); }
  if (!DB.vault() && b) b.remove();
}
function lockNow() {
  if (!DB.vault()) return;
  if (typeof modalClose === 'function') try { modalClose(); } catch {}
  modalClose = null; $('#modal').hidden = true; $('#modalBody').innerHTML = '';
  DB.lock();
  for (const k of Object.keys(S)) S[k] = Array.isArray(S[k]) ? [] : null;
  $('#view').innerHTML = ''; $('#navlinks').innerHTML = ''; $('#bottomNav').innerHTML = ''; toggleNav(false);
  showLock();
}
function strengthNote(p) {
  if (!p) return '';
  if (p.length < 10) return 'Too short: use at least 10 characters.';
  const words = p.trim().split(/\s+/).length;
  if (words >= 4 || p.length >= 16) return 'Strong.';
  return 'OK. Four random words (like "maple tractor river 42") is easier to remember and stronger.';
}
function showLock(mode = 'pass') {
  document.body.classList.add('locked');
  const L = $('#lock'); L.hidden = false;
  if (mode === 'pass') {
    L.innerHTML = `<form class="lock-card" id="lockForm"><img src="icons/icon.svg" alt="" width="56" height="56"><h2>Support Desk is locked</h2>
      <input type="password" id="lockPass" placeholder="Passphrase" autocomplete="current-password" autofocus>
      <button class="btn primary" style="width:100%" id="lockGo">Unlock</button><p class="small overdue" id="lockErr"></p>
      <button type="button" class="btn ghost small" id="lockForgot">Forgot your passphrase? Use your recovery key</button></form>`;
    $('#lockPass').focus();
    $('#lockForm').onsubmit = async e => {
      e.preventDefault(); $('#lockGo').disabled = true; $('#lockGo').textContent = 'Unlocking…';
      const ok = await DB.unlock($('#lockPass').value);
      if (ok) await startApp(); else { $('#lockErr').textContent = 'That passphrase didn\'t work.'; $('#lockGo').disabled = false; $('#lockGo').textContent = 'Unlock'; $('#lockPass').select(); }
    };
    $('#lockForgot').onclick = () => showLock('recover');
  } else {
    L.innerHTML = `<form class="lock-card" id="recForm"><h2>Use your recovery key</h2>
      <p class="small muted">It's the 24-character code you saved when you turned on the lock (like ABCD-EFGH-…). Then choose a new passphrase.</p>
      <input id="recCode" placeholder="Recovery key" autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus>
      <input type="password" id="recP1" placeholder="New passphrase" autocomplete="new-password">
      <input type="password" id="recP2" placeholder="New passphrase again" autocomplete="new-password">
      <p class="small muted" id="recStr"></p>
      <button class="btn primary" style="width:100%" id="recGo">Unlock and set new passphrase</button><p class="small overdue" id="recErr"></p>
      <button type="button" class="btn ghost small" id="recBack">Back</button></form>`;
    $('#recP1').oninput = e => $('#recStr').textContent = strengthNote(e.target.value);
    $('#recBack').onclick = () => showLock('pass');
    $('#recForm').onsubmit = async e => {
      e.preventDefault();
      const p1 = $('#recP1').value, p2 = $('#recP2').value;
      if (p1.length < 10) { $('#recErr').textContent = 'Use at least 10 characters for the new passphrase.'; return; }
      if (p1 !== p2) { $('#recErr').textContent = 'The two passphrases don\'t match.'; return; }
      $('#recGo').disabled = true; $('#recGo').textContent = 'Checking…';
      if (!(await DB.unlockWithRecovery($('#recCode').value))) { $('#recErr').textContent = 'That recovery key didn\'t work. Check for typos.'; $('#recGo').disabled = false; $('#recGo').textContent = 'Unlock and set new passphrase'; return; }
      await DB.changePassphrase(p1);
      await startApp();
      toast('New passphrase set. Your recovery key still works. Sync once so your other device gets the new passphrase.', 7000);
    };
  }
}
function passFields(label = 'Passphrase') {
  return `<div class="field"><label>${label}</label><input type="password" id="pp1" autocomplete="new-password" autofocus></div>
    <div class="field"><label>Type it again</label><input type="password" id="pp2" autocomplete="new-password"></div><p class="small muted" id="ppStr">Use at least 10 characters. Four random words works well.</p>`;
}
function readPass(root) {
  const p1 = $('#pp1', root).value, p2 = $('#pp2', root).value;
  if (p1.length < 10) { toast('Use at least 10 characters'); return null; }
  if (p1 !== p2) { toast('The two passphrases don\'t match'); return null; }
  return p1;
}
function showRecoveryKey(code, done) {
  const text = `ClearPath Support Desk recovery key\n\n${code}\n\nUse this if you forget your passphrase: on the lock screen, tap "Forgot your passphrase?".\nIt works on your laptop and your phone, and it opens your encrypted backup files.\nKeep it somewhere safe that isn't this device: a password manager, or printed and put away.\nCreated ${new Date().toLocaleString()}\n`;
  openModal(`<div class="modal-head"><h2>Save your recovery key</h2></div>
    <p>If you forget your passphrase, this key is the <b>only</b> way back in. No one else can recover your data.</p>
    <pre class="digest" style="font-size:20px;text-align:center;letter-spacing:.05em" id="rcCode">${esc(code)}</pre>
    <div class="row"><button class="btn" id="rcCopy">Copy</button><button class="btn" id="rcDl">Download as a file</button>${Platform.android ? '' : '<button class="btn" id="rcPrint">Print</button>'}</div>
    <p class="small muted">Good places: a password manager (Bitwarden, 1Password, Google Password Manager), or printed and kept with your important papers. Don't keep it only on this phone or laptop.</p>
    <label style="color:var(--ink)"><input type="checkbox" id="rcSaved" style="width:auto"> I saved my recovery key somewhere safe</label>
    <div class="modal-foot"><button class="btn primary" id="rcDone" disabled>Done</button></div>`, root => {
    $('#rcCopy', root).onclick = () => copy(code);
    $('#rcDl', root).onclick = () => download('clearpath-recovery-key.txt', text);
    if ($('#rcPrint', root)) $('#rcPrint', root).onclick = () => { const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print, or use Download'); return; } w.document.write(`<pre style="font:16px monospace;white-space:pre-wrap">${esc(text)}</pre>`); w.document.close(); w.focus(); w.print(); };
    $('#rcSaved', root).onchange = e => { $('#rcDone', root).disabled = !e.target.checked; };
    $('#rcDone', root).onclick = () => { closeModal(); done && done(); };
  });
}
function enableLockFlow() {
  openModal(`<form id="elf"><div class="modal-head"><h2>Turn on lock & encryption</h2><button type="button" class="icon-btn" data-close>✕</button></div>
    <p class="small">Choose a passphrase. You'll type it each time you open the app and after it locks itself. Next you'll get a recovery key to save in case you forget it.</p>
    ${passFields('Choose a passphrase')}
    <div class="modal-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary" id="elGo">Continue</button></div></form>`, root => {
    $('#pp1', root).oninput = e => $('#ppStr', root).textContent = strengthNote(e.target.value);
    $('#elf', root).onsubmit = async e => {
      e.preventDefault();
      const p = readPass(root); if (!p) return;
      $('#elGo', root).disabled = true; $('#elGo', root).textContent = 'Encrypting…';
      const code = await DB.enableLock(p);
      await DB.meta('autoLockMin', autoLockMin);
      renderLockBtn();
      showRecoveryKey(code, () => { render(); toast('Lock is on. Send a sync file to your phone and open it there with the same passphrase.', 7000); });
    };
  });
}
function confirmPassModal(title, body, onOk) {
  openModal(`<form id="cpf"><div class="modal-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close>✕</button></div>${body}
    <div class="field"><label>Current passphrase</label><input type="password" id="cpCur" autocomplete="current-password" autofocus></div>
    <div id="cpExtra"></div>
    <div class="modal-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary" id="cpGo">Continue</button></div></form>`, root => {
    $('#cpf', root).onsubmit = async e => {
      e.preventDefault();
      $('#cpGo', root).disabled = true;
      const ok = await DB.unlock($("#cpCur", root).value);
      $('#cpGo', root).disabled = false;
      if (!ok) { toast('That passphrase didn\'t work'); return; }
      await onOk(root);
    };
    return null;
  });
}
function changePassFlow() {
  confirmPassModal('Change passphrase', '', async () => {
    openModal(`<form id="npf"><div class="modal-head"><h2>New passphrase</h2></div>${passFields('New passphrase')}
      <div class="modal-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, root => {
      $('#pp1', root).oninput = e => $('#ppStr', root).textContent = strengthNote(e.target.value);
      $('#npf', root).onsubmit = async e => { e.preventDefault(); const p = readPass(root); if (!p) return; await DB.changePassphrase(p); closeModal(); toast('Passphrase changed. Sync once so your other device uses it too.', 6000); };
    });
  });
}
function newRecoveryFlow() {
  confirmPassModal('Make a new recovery key', '<p class="small">Your old recovery key stops working on this device. Older backup files still open with the old key or your passphrase.</p>', async () => {
    const code = await DB.newRecoveryKey();
    showRecoveryKey(code, () => toast('New recovery key saved. Sync once so your other device uses it too.', 6000));
  });
}
function disableLockFlow() {
  confirmPassModal('Turn off lock & encryption', '<p class="small">Your data on this device will be stored unencrypted, and new backup and sync files won\'t be encrypted. Turn it off on your other device too.</p>', async () => {
    await DB.disableLock(); closeModal(); renderLockBtn(); render(); toast('Lock is off');
  });
}
// Encrypted sync/backup file from a lock this device doesn't share yet.
function askFileSecret(snap, join) {
  return new Promise(resolve => {
    let done = false;
    openModal(`<form id="fsf"><div class="modal-head"><h2>This file is locked</h2></div>
      <p class="small">${join ? `It was encrypted on ${esc(snap.deviceName || 'your other device')}. Enter that passphrase (or the recovery key). This device will then use the same lock, so both open with one passphrase.` : `It was encrypted with a different lock. Enter the passphrase or recovery key used on ${esc(snap.deviceName || 'that device')}.`}</p>
      <div class="field"><input type="password" id="fsP" placeholder="Passphrase or recovery key" autocomplete="off" autofocus></div>
      <div class="modal-foot"><button type="button" class="btn" id="fsCancel">Cancel</button><button class="btn primary" id="fsGo">Open file</button></div></form>`, root => {
      $('#fsCancel', root).onclick = () => { done = true; closeModal(); resolve(null); };
      $('#fsf', root).onsubmit = async e => {
        e.preventDefault(); $('#fsGo', root).disabled = true; $('#fsGo', root).textContent = 'Checking…';
        const key = await DB.keyFor(snap.vault, $('#fsP', root).value);
        $('#fsGo', root).disabled = false; $('#fsGo', root).textContent = 'Open file';
        if (!key) { toast('That didn\'t open the file'); return; }
        done = true; closeModal(); resolve(key);
      };
      return () => { if (!done) resolve(null); };
    });
  });
}

// ---------- startup ----------
// Starter data from the ClearPath Support Playbook. Fixed ids and the playbook's date as the
// timestamp, so the laptop and the phone end up with one copy each instead of two.
const PB_STAMP = '2026-12-19T12:00:00.000Z';
async function applyPlaybook({ replaceBoard = false } = {}) {
  const base = { createdAt: PB_STAMP, updatedAt: PB_STAMP, device: 'playbook' };
  let added = 0;
  const owners = await DB.all('owners');
  for (const o of PLAYBOOK.owners) {
    if ((await DB.get('owners', o.id)) || owners.some(x => x.name.toLowerCase() === o.name.toLowerCase())) continue;
    const handles = PLAYBOOK.categories.filter(c => c.owners[0] === o.name).map(c => c.name);
    await DB.putRaw('owners', { ...base, ...o, handles }); added++;
  }
  const cats = await DB.all('categories');
  for (const [i, c] of PLAYBOOK.categories.entries()) {
    const id = 'cat-' + slug(c.name);
    if ((await DB.get('categories', id)) || cats.some(x => x.name.toLowerCase() === c.name.toLowerCase())) continue;
    await DB.putRaw('categories', { ...base, id, order: i, ...c }); added++;
  }
  for (const t of PLAYBOOK.templates) {
    const cur = await DB.get('templates', t.id);
    // Replace the old generic starter template; keep anything the user edited.
    if (cur && !(cur.device === 'seed')) continue;
    await DB.putRaw('templates', { ...base, ...t }); added++;
  }
  // Remove the generic starter categories from v1 if nothing uses them.
  const tasks = await DB.all('tasks'), convs = await DB.all('conversations');
  for (const name of OLD_DEFAULT_CATEGORIES) {
    const cur = await DB.get('categories', 'cat-' + slug(name));
    if (!cur || cur.deleted || cur.device !== 'seed') continue;
    if (tasks.some(t => t.category === name) || convs.some(c => c.category === name)) continue;
    await DB.putRaw('categories', { id: cur.id, name, createdAt: cur.createdAt, updatedAt: PB_STAMP, device: 'playbook', deleted: true });
  }
  const board = await DB.get('board', 'main');
  if (replaceBoard || !board || !(board.nodes || []).length) {
    await DB.putRaw('board', { ...structuredClone(PLAYBOOK.board), createdAt: PB_STAMP, updatedAt: replaceBoard ? new Date().toISOString() : PB_STAMP, device: replaceBoard ? await DB.deviceId() : 'playbook' });
    added++;
  }
  DB.changed();
  return added;
}
async function seed() {
  if (((await DB.meta('seedVersion')) || 0) >= PLAYBOOK.version) return;
  await applyPlaybook();
  await DB.meta('seedVersion', PLAYBOOK.version);
}
let reloading = false, again = false;
async function reload() {
  if (DB.isLocked()) return;
  if (reloading) { again = true; return; }
  reloading = true;
  try { await load(); if (current !== 'board' || !Board.state) render(); else { renderNav(); renderBanner(); } } finally { reloading = false; }
  if (again) { again = false; reload(); }
}
DB.onChange(debounce(() => { reload(); autoBackup(); }, 60));

async function startApp() {
  await seed();
  mySignoff = (await DB.meta('signoff')) || '';
  plaudOn = (await DB.meta('plaudOn')) !== false;
  if (!(await DB.meta('deviceName'))) await DB.meta('deviceName', /Android/i.test(navigator.userAgent) ? 'Phone' : 'Laptop');
  await load();
  $('#lock').hidden = true;
  document.body.classList.remove('locked');
  go();
  lastActivity = Date.now();
  renderLockBtn();
  appStarted = true; checkSharedIn();
}
(async () => {
  await DB.loadVault();
  autoLockMin = (await DB.meta('autoLockMin')) ?? 10;
  if (DB.isLocked()) showLock(); else await startApp();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!Platform.native) { /* packaged apps */ } else setTimeout(async () => { updateInfo = await Platform.latestRelease(); if (updateInfo) renderBanner(); }, 3000);
  if (!Platform.native && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
})();

window.__app = { S, reload, exportCSV, importCSV, syncFromFile };
})();
