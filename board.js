// Routing board: boxes for request types, owners and follow-up actions, joined by arrows.
// Arrows from a request type to an owner become the routing rule that suggests who gets a new task.
const Board = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 200, H = 52;
  const TYPES = {
    request: { label: 'Request type', cls: 'n-request' },
    owner: { label: 'Owner', cls: 'n-owner' },
    action: { label: 'Follow-up action', cls: 'n-action' },
    note: { label: 'Note', cls: 'n-note' }
  };
  let state, svg, gRoot, gEdges, gNodes, tmpLine, host, onSave;
  let view = { x: 0, y: 0, k: 1 };
  let selected = null; // {kind:'node'|'edge', id}
  let drag = null;
  let locked = true;          // locked: boxes and arrows can't be moved or changed; you can still look, pan and zoom
  const pts = new Map();      // active pointers, for two-finger pinch zoom
  let pinch = null;
  let globalListeners = false;

  function el(name, attrs = {}, parent) {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }

  function mount(container, board, save) {
    host = container; onSave = save;
    state = board || { id: 'main', nodes: [], edges: [] };
    state.nodes = state.nodes || []; state.edges = state.edges || [];
    host.innerHTML = '';
    svg = el('svg', { class: 'board-svg' }, host);
    const defs = el('defs', {}, svg);
    const m = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head' }, m);
    const ms = el('marker', { id: 'arrow-sel', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head sel' }, ms);
    gRoot = el('g', {}, svg);
    gEdges = el('g', {}, gRoot);
    gNodes = el('g', {}, gRoot);
    tmpLine = el('line', { class: 'edge tmp', 'marker-end': 'url(#arrow)', visibility: 'hidden' }, gRoot);
    svg.addEventListener('pointerdown', trackDown, true);
    svg.addEventListener('pointerdown', bgDown);
    if (!globalListeners) {
      globalListeners = true;
      window.addEventListener('pointermove', trackMove, true);
      window.addEventListener('pointerup', trackUp, true);
      window.addEventListener('pointercancel', trackUp, true);
    }
    svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); }, { passive: false });
    render();
  }

  function toWorld(cx, cy) {
    const r = svg.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  }
  function applyView() { gRoot.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); }
  function zoomAt(f, cx, cy) {
    const r = svg.getBoundingClientRect();
    if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const k = Math.min(2.5, Math.max(0.3, view.k * f));
    const px = cx - r.left, py = cy - r.top;
    view.x = px - (px - view.x) * (k / view.k);
    view.y = py - (py - view.y) * (k / view.k);
    view.k = k; applyView();
  }
  function fit() {
    if (!state.nodes.length) { view = { x: 20, y: 20, k: 1 }; applyView(); return; }
    const r = svg.getBoundingClientRect();
    const xs = state.nodes.map(n => n.x), ys = state.nodes.map(n => n.y);
    const minX = Math.min(...xs) - 30, minY = Math.min(...ys) - 30;
    const maxX = Math.max(...xs) + W + 30, maxY = Math.max(...ys) + H + 30;
    const k = Math.min(1.4, Math.max(0.3, Math.min(r.width / (maxX - minX), r.height / (maxY - minY))));
    view = { k, x: (r.width - (maxX - minX) * k) / 2 - minX * k, y: (r.height - (maxY - minY) * k) / 2 - minY * k };
    applyView();
  }

  const node = id => state.nodes.find(n => n.id === id);

  function anchor(a, b) {
    // Point on the border of box a facing the centre of box b.
    const ax = a.x + W / 2, ay = a.y + H / 2, bx = b.x + W / 2, by = b.y + H / 2;
    const dx = bx - ax, dy = by - ay;
    if (!dx && !dy) return { x: ax, y: ay };
    const sx = (W / 2) / Math.abs(dx || 1e-9), sy = (H / 2) / Math.abs(dy || 1e-9);
    const s = Math.min(sx, sy);
    return { x: ax + dx * s, y: ay + dy * s };
  }

  function render() {
    gEdges.innerHTML = ''; gNodes.innerHTML = '';
    for (const e of state.edges) {
      const a = node(e.from), b = node(e.to);
      if (!a || !b) continue;
      const p1 = anchor(a, b), p2 = anchor(b, a);
      const sel = selected && selected.kind === 'edge' && selected.id === e.id;
      const g = el('g', { class: 'edge-g' + (sel ? ' selected' : ''), 'data-edge': e.id }, gEdges);
      el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, class: 'edge-hit' }, g);
      el('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, class: 'edge', 'marker-end': sel ? 'url(#arrow-sel)' : 'url(#arrow)' }, g);
      if (e.label) {
        const t = el('text', { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 - 6, class: 'edge-label', 'text-anchor': 'middle' }, g);
        t.textContent = e.label;
      }
      g.addEventListener('pointerdown', ev => { ev.stopPropagation(); select({ kind: 'edge', id: e.id }); });
    }
    for (const n of state.nodes) {
      const sel = selected && selected.kind === 'node' && selected.id === n.id;
      const g = el('g', { class: `node ${TYPES[n.type]?.cls || ''}${sel ? ' selected' : ''}`, transform: `translate(${n.x},${n.y})`, 'data-node': n.id }, gNodes);
      el('rect', { width: W, height: H, rx: 10 }, g);
      const kind = el('text', { x: 10, y: 16, class: 'node-kind' }, g); kind.textContent = TYPES[n.type]?.label || '';
      const t = el('text', { x: 10, y: 37, class: 'node-label' }, g);
      t.textContent = n.label.length > 27 ? n.label.slice(0, 26) + '…' : n.label;
      const title = el('title', {}, g); title.textContent = n.label;
      if (!locked) {
        const h = el('circle', { cx: W, cy: H / 2, r: 11, class: 'handle' }, g);
        h.addEventListener('pointerdown', ev => startConnect(ev, n));
      }
      g.addEventListener('pointerdown', ev => startMove(ev, n));
      g.addEventListener('dblclick', () => !locked && Board.onEditNode && Board.onEditNode(n));
    }
    applyView();
    Board.onSelect && Board.onSelect(selected && (selected.kind === 'node' ? { kind: 'node', item: node(selected.id) } : { kind: 'edge', item: state.edges.find(e => e.id === selected.id) }));
  }

  function select(s) { selected = s; render(); }

  function startMove(ev, n) {
    ev.stopPropagation();
    if (pinch) return;
    if (locked) {
      // Locked: dragging on a box pans the board; a tap selects it to read.
      drag = { mode: 'pan', sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false, tapSelect: n.id };
      capture(ev); return;
    }
    const p = toWorld(ev.clientX, ev.clientY);
    drag = { mode: 'move', n, dx: p.x - n.x, dy: p.y - n.y, moved: false };
    selected = { kind: 'node', id: n.id };
    capture(ev);
  }
  function startConnect(ev, n) {
    ev.stopPropagation();
    if (locked || pinch) return;
    drag = { mode: 'connect', from: n };
    const c = { x: n.x + W, y: n.y + H / 2 };
    tmpLine.setAttribute('x1', c.x); tmpLine.setAttribute('y1', c.y);
    tmpLine.setAttribute('x2', c.x); tmpLine.setAttribute('y2', c.y);
    tmpLine.setAttribute('visibility', 'visible');
    capture(ev);
  }
  function bgDown(ev) {
    if (pinch) return;
    drag = { mode: 'pan', sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false };
    capture(ev);
  }
  function capture(ev) {
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    window.addEventListener('pointercancel', up, { once: true });
    ev.preventDefault();
  }
  function move(ev) {
    if (!drag || pinch) return;
    if (drag.mode === 'move') {
      const p = toWorld(ev.clientX, ev.clientY);
      drag.n.x = Math.round(p.x - drag.dx); drag.n.y = Math.round(p.y - drag.dy); drag.moved = true;
      render();
    } else if (drag.mode === 'connect') {
      const p = toWorld(ev.clientX, ev.clientY);
      tmpLine.setAttribute('x2', p.x); tmpLine.setAttribute('y2', p.y);
    } else if (drag.mode === 'pan') {
      view.x = drag.vx + ev.clientX - drag.sx; view.y = drag.vy + ev.clientY - drag.sy;
      if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 4) drag.moved = true;
      applyView();
    }
  }
  function up(ev) {
    window.removeEventListener('pointermove', move);
    const d = drag; drag = null;
    if (!d) return;
    if (d.mode === 'move') { render(); if (d.moved) save(); }
    else if (d.mode === 'connect') {
      tmpLine.setAttribute('visibility', 'hidden');
      const p = toWorld(ev.clientX, ev.clientY);
      const target = state.nodes.find(n => p.x >= n.x && p.x <= n.x + W && p.y >= n.y && p.y <= n.y + H);
      if (target && target.id !== d.from.id && !state.edges.some(e => e.from === d.from.id && e.to === target.id)) {
        const e = { id: DB.uid(), from: d.from.id, to: target.id, label: '' };
        state.edges.push(e); selected = { kind: 'edge', id: e.id }; render(); save();
      }
    } else if (d.mode === 'pan' && !d.moved) { select(d.tapSelect ? { kind: 'node', id: d.tapSelect } : null); }
  }

  // ----- two-finger pinch to zoom (and pan with the fingers' midpoint) -----
  function trackDown(ev) {
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pts.size === 2) startPinch();
  }
  function trackMove(ev) {
    if (!pts.has(ev.pointerId)) return;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch) doPinch();
  }
  function trackUp(ev) {
    pts.delete(ev.pointerId);
    if (pinch && pts.size < 2) pinch = null;
  }
  function pinchGeom() {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  function startPinch() {
    // Cancel any one-finger drag that started a moment earlier.
    if (drag) {
      if (drag.mode === 'connect') tmpLine.setAttribute('visibility', 'hidden');
      if (drag.mode === 'move' && drag.moved) save();
      drag = null;
      window.removeEventListener('pointermove', move);
    }
    const g = pinchGeom();
    const r = svg.getBoundingClientRect();
    pinch = { d0: g.d, k0: view.k, wx: (g.mx - r.left - view.x) / view.k, wy: (g.my - r.top - view.y) / view.k };
  }
  function doPinch() {
    const g = pinchGeom();
    const r = svg.getBoundingClientRect();
    const k = Math.min(2.5, Math.max(0.3, pinch.k0 * g.d / pinch.d0));
    view.k = k;
    view.x = g.mx - r.left - pinch.wx * k;
    view.y = g.my - r.top - pinch.wy * k;
    applyView();
  }

  function setLocked(v) { locked = !!v; if (locked) tmpLine.setAttribute('visibility', 'hidden'); render(); }

  function save() { onSave && onSave(state); }

  function addNode(type, label, refId) {
    const r = svg.getBoundingClientRect();
    const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
    const off = (state.nodes.length % 6) * 18;
    const n = { id: DB.uid(), type, label, refId: refId || null, x: Math.round(c.x - W / 2 + off), y: Math.round(c.y - H / 2 + off) };
    state.nodes.push(n); selected = { kind: 'node', id: n.id }; render(); save();
    return n;
  }
  function deleteSelected() {
    if (!selected || locked) return;
    if (selected.kind === 'node') {
      state.nodes = state.nodes.filter(n => n.id !== selected.id);
      state.edges = state.edges.filter(e => e.from !== selected.id && e.to !== selected.id);
    } else state.edges = state.edges.filter(e => e.id !== selected.id);
    selected = null; render(); save();
  }
  function updateSelected(patch) {
    if (!selected || locked) return;
    const item = selected.kind === 'node' ? node(selected.id) : state.edges.find(e => e.id === selected.id);
    Object.assign(item, patch); render(); save();
  }
  // Lay out columns: request types | owners | actions | notes
  function autoLayout() {
    const cols = { request: 0, owner: 1, action: 2, note: 3 };
    const count = {};
    for (const n of state.nodes) {
      const c = cols[n.type] ?? 3; count[c] = (count[c] || 0);
      n.x = 40 + c * 260; n.y = 40 + count[c] * 80; count[c]++;
    }
    render(); fit(); save();
  }
  function has(type, label) { return state.nodes.some(n => n.type === type && n.label.toLowerCase() === label.toLowerCase()); }

  // Routing rules from the arrows.
  function rules(board) {
    const b = board || state || { nodes: [], edges: [] };
    const byId = Object.fromEntries((b.nodes || []).map(n => [n.id, n]));
    const out = { ownerFor: {}, actionFor: {} };
    for (const e of b.edges || []) {
      const a = byId[e.from], t = byId[e.to];
      if (!a || !t) continue;
      if (a.type === 'request' && t.type === 'owner') (out.ownerFor[a.label.toLowerCase()] ||= []).push(t.label);
      if ((a.type === 'request' || a.type === 'owner') && t.type === 'action') (out.actionFor[a.label.toLowerCase()] ||= []).push(t.label);
    }
    return out;
  }

  return { mount, setLocked, get locked() { return locked; }, addNode, deleteSelected, updateSelected, autoLayout, fit, zoomAt, has, rules, TYPES, get state() { return state; } };
})();
window.Board = Board;
