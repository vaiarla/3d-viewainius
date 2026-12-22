// Select and draw: lets the owner point at things so Claude Code knows exactly what a request is about.
// Select (S or V): click a surface; shift-click adds. Draw (D): arrow, circle or pen, in red, over the 3D view.
// The same bar holds the tools that are not for Claude: Measure (M), and Move and Zoom to box in the menu of Select.
// Every change is saved to workspace/.viewer/annotation.{json,png}; a Claude Code hook passes it on
// with the next message (see bin/viewer context).
import { inWords } from './moving.js';
export function createMarkup({ stage, stageEl, bar, tray, menu, getPath, onNapkin, onClaude, onSettings, onCut, toast }) {
  let pointer = 'select', ends = [], length = '', frame = 0;   // pointer: what the first button does; ends: the measured points
  let mode = null, drawTool = 'arrow', sel = [], shapes = [], drawing = null, cam = null, hidden = false, sent = false;
  const cv = document.createElement('canvas'); cv.className = 'markup'; stageEl.append(cv);
  const g = cv.getContext('2d');
  const RED = '#ff2d55';

  function resize() { const k = devicePixelRatio || 1; cv.width = stageEl.clientWidth * k; cv.height = stageEl.clientHeight * k; draw(); }
  new ResizeObserver(resize).observe(stageEl);

  function draw() {
    const k = devicePixelRatio || 1; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    const show = hidden ? [drawing] : [...shapes, drawing];   // hidden: only what is being drawn now
    g.strokeStyle = RED; g.fillStyle = RED; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    for (const s of show.filter(Boolean)) {
      if (s.type === 'pen') { g.beginPath(); s.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      if (s.type === 'circle') { const [a, b] = s.pts; g.beginPath(); g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + 1, Math.abs(b[1] - a[1]) / 2 + 1, 0, 0, Math.PI * 2); g.stroke(); }
      if (s.type === 'arrow') { const [a, b] = s.pts, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        // the shaft stops inside the head: its round end would otherwise poke out past the tip and blunt it
        const c = Math.cos(ang), sn = Math.sin(ang), len = Math.hypot(b[0] - a[0], b[1] - a[1]), back = Math.min(10, len);
        g.beginPath(); g.moveTo(...a); g.lineTo(b[0] - back * c, b[1] - back * sn); g.stroke();
        g.beginPath(); g.moveTo(...b); g.lineTo(b[0] - 16 * Math.cos(ang - .45), b[1] - 16 * Math.sin(ang - .45)); g.lineTo(b[0] - 16 * Math.cos(ang + .45), b[1] - 16 * Math.sin(ang + .45)); g.closePath(); g.fill(); }
      if (s.type === 'box') { const [a, b] = s.pts; g.save(); g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeStyle = '#2A5FFF'; g.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); g.restore(); }
      if (s.n) { const [x, y] = s.pts[0]; badge(x, y, s.n); }
    }
  }
  function badge(x, y, n) { g.save(); g.fillStyle = RED; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '600 12px -apple-system,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, y + .5); g.restore(); }

  // ---------- pointer handling ----------
  const rel = e => { const r = stageEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let down = null;
  stageEl.addEventListener('pointerdown', e => { if (e.button !== 0 || !e.isTrusted || e.target.closest('.float, .mv')) { down = null; return; } down = { x: e.clientX, y: e.clientY };
    if (mode === 'draw' || mode === 'box') { e.preventDefault(); cv.setPointerCapture(e.pointerId); const p = rel(e), tool = mode === 'box' ? 'box' : drawTool; drawing = { type: tool, pts: tool === 'pen' ? [p] : [p, p] }; } }, true);
  cv.addEventListener('pointermove', e => { if (!drawing) return; const p = rel(e); if (drawing.type === 'pen') drawing.pts.push(p); else drawing.pts[1] = p; draw(); });
  cv.addEventListener('pointerup', () => { if (!drawing) return; const d = drawing; drawing = null;
    const [a, b] = [d.pts[0], d.pts[d.pts.length - 1]]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 && d.type !== 'pen') { draw(); return; }
    if (d.type === 'box') { const r = stageEl.getBoundingClientRect(); setMode('box'); draw(); stage.zoomToBox(r.left + a[0], r.top + a[1], r.left + b[0], r.top + b[1]); return; }
    if (!shapes.length) { cam = stage.getCamera(); stage.look.keep(true); } d.n = shapes.length + 1; shapes.push(d); hidden = false; draw(); changed(); });
  stageEl.addEventListener('pointerup', e => {
    if (!['select', 'measure', 'cut'].includes(mode) || !down || e.button !== 0 || e.target.closest('.float')) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;   // that was a drag (orbit), not a click
    if (mode === 'measure') return measure(e);
    if (mode === 'cut') { const p = stage.snapPoint(e.clientX, e.clientY, true); if (p) { setMode('cut'); onCut(p); } return; }
    const hit = stage.pick(e.clientX, e.clientY);
    if (!hit) { if (!e.shiftKey) { sel = []; stage.clearSelection(); changed(); } return; }
    if (!e.shiftKey) sel = []; sel.push(hit); stage.mark(hit, e.shiftKey); changed();
  });
  const free = () => !mode || mode === 'select' || mode === 'move';   // no other tool has the mouse
  stageEl.addEventListener('dblclick', e => { if (!free() || e.target.closest('.float, .mv')) return; const h = stage.pick(e.clientX, e.clientY); if (h?._move) stage.flip(h._move); });
  // ---------- measure: two clicks, a line that stays on the model; a third click starts again ----------
  const metres = v => v >= 1 ? v.toFixed(3) + ' m' : (v * 1000).toFixed(v < 0.01 ? 1 : 0) + ' mm';
  function measure(e) {
    const p = stage.snapPoint(e.clientX, e.clientY); if (!p) return;
    ends = ends.length === 1 ? [ends[0], p] : [p]; length = '';
    if (ends.length === 2) { const d = p.real.map((v, i) => Math.abs(v - ends[0].real[i]));   // parts pulled apart are measured where they belong
      length = `${metres(Math.hypot(...d))} · across ${metres(d[0])} · up ${metres(d[1])} · deep ${metres(d[2])}`; }
    stage.showMeasure(ends, length.split(' · ')[0]); render();
  }
  function unmeasure() { ends = []; length = ''; cancelAnimationFrame(frame); stage.showMeasure(); }
  stageEl.addEventListener('pointermove', e => { if (mode !== 'measure' || e.buttons) return; const { clientX, clientY } = e;   // show the point a click would take
    cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (mode !== 'measure' || ends.length === 2) return; const p = stage.snapPoint(clientX, clientY);
      stage.showMeasure(p ? [...ends, p] : ends, p && ends.length ? metres(Math.hypot(...p.real.map((v, i) => v - ends[0].real[i]))) : ''); }); });
  // drawings belong to the camera they were drawn from: hide them when the view moves, offer to go back
  const moved = () => { if (!shapes.length || hidden) return; hidden = true; if (mode === 'draw') setMode('draw'); draw(); render(); };
  for (const type of ['controlstart', 'control']) stage.controls.addEventListener(type, moved);   // a drag, and the wheel or two fingers
  stage.onFlown = moved;   // Fit, Zoom to box, the view cube, a view; also Explode, Hide and a cut
  stage.onApart = () => { if (sel.length) { sel = []; stage.clearSelection(); changed(); } if (ends.length) { unmeasure(); render(); } };

  function setMode(m) { drawing = null; if (mode === 'measure') unmeasure(); mode = mode === m ? null : m; const flat = mode === 'draw' || mode === 'box';   // flat: the drag is for the sheet, not for the camera
    cv.style.pointerEvents = flat ? 'auto' : 'none'; stage.enableControls(!flat); stage.nav.moving = mode === 'move';
    if (mode === 'select' || mode === 'move') pointer = mode;
    stageEl.style.cursor = mode === 'move' ? 'grab' : mode && mode !== 'draw' ? 'crosshair' : ''; if (mode === 'draw' && hidden && cam) restore(); render(); }
  // ---------- the selected parts: hide, show alone, zoom to ----------
  const movers = () => [...new Set(sel.map(h => h._move).filter(k => k && stage.move(k)))];
  function parts(what) {
    if (what === 'open') { const m = movers(); if (!m.length) return toast(stage.model?.moves.length ? 'Select a door or drawer first, or click its round symbol' : 'Nothing in this model opens yet. Ask Claude, for example: make the doors open', 4500);
      const open = !stage.look.opened(stage.move(m[0])); return m.forEach(k => stage.setMove(k, open)); }
    if (what === 'only' && stage.look.only) return stage.setShown('all');   // I again: everything back
    const p = [...new Set(sel.map(h => h._part).filter(Boolean))];
    if (!p.length) return toast('Select a part first: press S and click it', 3000);
    if (what === 'zoom') return stage.flyTo(sel.map(stage.boxNow));
    if (what === 'only' && p.length > 1) return toast('Isolate shows one part: select only one', 3000);
    const big = sel.filter(h => h._merged && !h._ok);   // the outline shows less than what would go: show it first
    if (big.length) { sel.forEach((h, i) => { if (h._merged) { h._ok = true; stage.mark({ ...h, _box: stage.boxOf(h._part) }, i > 0); } else stage.mark(h, i > 0); });
      return toast(`This is merged with ${big[0]._part.pieces - 1} other pieces in the model. Press ${what === 'hide' ? 'Hide' : 'Isolate'} again to take them all`, 5000); }
    stage.setShown(what, p.map(x => x.key)); if (what === 'hide') { sel = []; stage.clearSelection(); changed(); }
  }
  function restore() { if (cam) { stage.setCamera(cam); if (stage.look.kept) stage.setPose(stage.look.kept); } hidden = false; draw(); render(); }
  function clear() { sel = []; shapes = []; cam = null; hidden = false; stage.clearSelection(); draw(); changed(true); }

  // ---------- what Claude Code gets ----------
  const moveText = key => { const mv = key && stage.move(key); return mv ? { key, name: stage.tr(mv.name), now: inWords(mv), open: inWords(mv, mv.max) } : undefined; };
  let timer = null;
  function changed(cleared) { sent = false; render(); clearTimeout(timer); timer = setTimeout(() => save(cleared), 300); }
  async function save(cleared) {
    if (cleared || (!sel.length && !shapes.length)) { await fetch('/api/annotation', { method: 'DELETE' }); return; }
    // what the drawings point at: arrow tip (and where both ends of an arrow or a pen stroke land, so either can measure a length),
    // circle centre and a grid inside it, points along a pen stroke
    const r = stageEl.getBoundingClientRect(), at = ([x, y]) => stage.pick(r.left + x, r.top + y);
    const strip = h => h && { src: h.src, layer: h.layer, item: h.item, point: h.point, color: h.color, size: h.box.size, instance: h.instance, moves: moveText(h._move) };
    const selected = sel.map(strip);   // before the model goes back to how it stood for the drawings
    const userCam = stage.getCamera(), pose = stage.look.pose; if (cam && hidden) { stage.setCamera(cam); if (stage.look.kept) stage.setPose(stage.look.kept, true); }   // pick from the camera, and with the parts, the marks were drawn with
    const marks = shapes.map(s => {
      let hits = [], span = null;
      if (s.type === 'arrow') { const ends = s.pts.map(at); hits = [ends[1]]; if (ends.every(Boolean)) span = ends.map(h => h.point); }
      if (s.type === 'circle') { const [a, b] = s.pts, cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2;
        hits = [at([cx, cy])]; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j <= 5) hits.push(at([cx + i * rx / 2.5, cy + j * ry / 2.5])); }
      if (s.type === 'pen') { hits = s.pts.filter((_, i) => i % 6 === 0).map(at); const ends = [s.pts[0], s.pts[s.pts.length - 1]].map(at); if (ends.every(Boolean)) span = ends.map(h => h.point); }
      const seen = new Set(); hits = hits.filter(h => h && !seen.has(h.src) && seen.add(h.src)).map(strip);
      return { n: s.n, type: s.type, screen: s.pts.length > 2 ? [s.pts[0], s.pts[s.pts.length - 1]] : s.pts, hits, span };
    });
    const doc = { path: getPath(), at: new Date().toISOString(), camera: cam || stage.getCamera(), selected, marks };
    const wasHidden = hidden; hidden = false; draw();
    const img = stage.snapshot({ overlay: cv });
    if (wasHidden) { hidden = true; draw(); stage.setPose(pose, true); stage.setCamera(userCam); }   // and give the user their view back
    await fetch('/api/annotation', { method: 'POST', body: JSON.stringify(doc, null, 2) });
    img.toBlob(b => fetch('/api/annotation.png', { method: 'POST', body: b }), 'image/png');
  }

  // ---------- the bar under the view, and the tray that opens at the button in use ----------
  // The bar always has the same buttons and the same size. What belongs to one tool opens in the tray at its button;
  // how many marks Claude gets is the number on Go to Claude.
  const chip = (attr, name, title = '', on) => `<button class="chip" ${attr}${title ? ` title="${title}"` : ''}${on == null ? '' : ` aria-pressed="${on}"`}>${name}</button>`;
  bar.innerHTML = `<span class="split"><button class="chip" data-first></button><button class="chip" data-a="menu" title="More pointer tools, settings"><svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5l4 4 4-4"/></svg></button></span>` +
    chip('data-m="measure"', '<u>M</u>easure', 'Measure between two points (M)') + chip('data-m="draw"', '<u>D</u>raw', 'Draw arrows, circles and lines for Claude (D)') + chip('data-a="napkin"', '<u>N</u>apkin', 'Sketch what you want on a blank sheet (N)') +
    '<span class="sep"></span><button class="chip go" data-a="claude">Go to Claude<b></b></button>';
  const first = bar.querySelector('[data-first]'), go = bar.querySelector('.go'), count = go.querySelector('b');
  function render() {
    const n = sel.length, d = shapes.length, name = pointer === 'move' ? 'Move' : '<u>S</u>elect'; if (first.innerHTML !== name) first.innerHTML = name;
    first.dataset.m = pointer; first.title = pointer === 'move' ? 'Drag to move the model' : 'Select parts for Claude (S)';
    bar.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', mode === b.dataset.m));
    if (n + d) count.textContent = n + d; count.classList.toggle('on', n + d > 0); count.classList.toggle('sent', sent);
    go.title = (n + d ? `${[n && `${n} selected`, d && `${d} drawn`].filter(Boolean).join(', ')}: ${sent ? 'Claude has seen this' : 'Claude sees this with your next message'}. ` : '') + 'Jump to Claude Code, the window where you type what you want. Starts it if it is not open.';
    fillTray(n, d); fillMove(); stage.handles.state(movers().pop() || null, !free());
  }
  // how far the selected door is open: only these two change while it moves
  function fillMove() {
    const mv = stage.move(movers()[0]), out = tray.querySelector('output'), b = tray.querySelector('[data-w=open]'); if (!mv || !b) return;
    if (out) out.textContent = inWords(mv); b.textContent = stage.look.opened(mv) ? 'Close' : 'Open';
  }
  stage.onMoved = (key, settled) => { fillMove(); if (settled && sel.some(h => h._move === key)) changed(); };   // Claude is told how far it is open
  // [the button it belongs to, what is in it]
  function inTray(n, d) {
    const note = t => `<span class="note">${t}</span>`, off = d ? '' : ' disabled', back = hidden && d ? chip('data-a="restore"', 'Back to drawing view') : '';
    if (mode === 'measure') return ['measure', note(length ? `<b>${length}</b>` : ends.length ? 'Click the second point' : 'Click the first point')];
    if (mode === 'cut') return [pointer, note('Click where to cut')];
    if (mode === 'box') return [pointer, note('Drag a box around what you want to see')];
    if (mode === 'draw') return ['draw', ['arrow', 'circle', 'pen'].map(t => chip(`data-t="${t}"`, t[0].toUpperCase() + t.slice(1), '', drawTool === t)).join('') + '<span class="sep"></span>' + chip('data-a="undo"' + off, 'Undo') + chip('data-a="cleardrawn"' + off, 'Clear')];
    const m = movers(), one = n === 1 && m.length && document.createElement('b'); if (one) one.textContent = stage.tr(stage.move(m[0]).name);
    if (n) return [pointer, note(one ? one.outerHTML + ' <output></output>' : `<b>${n} selected</b>`) + (m.length ? chip('data-w="open"', '', 'Open or close (O)') + '<span class="sep"></span>' : '') + chip('data-w="hide"', 'Hide', 'Hide (H)') + chip('data-w="only"', stage.look.only ? 'Show all' : 'Isolate', 'Show only this part (I)') + chip('data-w="zoom"', 'Zoom to', 'Zoom to it (Z)') + '<span class="sep"></span>' + back + chip('data-a="clearsel"', 'Clear', d ? 'Takes the selection back; the drawings stay (press D for them)' : '')];
    if (d) return ['draw', note(`<b>${d} drawn</b>`) + back + chip('data-a="cleardrawn"', 'Clear')];
    return mode === 'select' ? [pointer, note('Click a part. Shift + click adds one.')] : [];
  }
  let shown = '';
  function fillTray(n, d) {
    const [at, html] = inTray(n, d); tray.classList.toggle('on', !!at); if (!at) return;   // it fades out with what was in it
    if (html !== shown) tray.innerHTML = shown = html;   // not rewritten without need: one of its buttons may be pressed right now
    trayAt = at; placeTray();
  }
  let trayAt = null;
  function placeTray() {
    const b = trayAt && bar.querySelector(`[data-m="${trayAt}"]`); if (!b) return;
    const area = stageEl.getBoundingClientRect(), r = b.getBoundingClientRect(), box = bar.getBoundingClientRect(), x = r.left + r.width / 2 - area.left, w = tray.offsetWidth;
    const left = Math.max(12, Math.min(area.width - w - 12, x - w / 2)), under = box.top - area.top < 80;   // with an error message on screen the bar is at the top
    tray.style.left = left + 'px'; tray.style.top = (under ? box.bottom - area.top + 8 : box.top - area.top - tray.offsetHeight - 8) + 'px';
    tray.style.setProperty('--ox', x - left + 'px'); tray.classList.toggle('under', under);
  }
  new MutationObserver(placeTray).observe(document.querySelector('#err'), { attributeFilter: ['class'] });   // the bar makes room for an error message
  new ResizeObserver(placeTray).observe(stageEl); new ResizeObserver(placeTray).observe(tray);
  bar.onclick = tray.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) setMode(b.dataset.m); if (b.dataset.w) { parts(b.dataset.w); render(); }
    if (b.dataset.t) { drawTool = b.dataset.t; render(); }
    if (b.dataset.a === 'menu') showMenu(b);
    if (b.dataset.a === 'undo') { shapes.pop(); if (!shapes.length) cam = null; draw(); changed(); }
    if (b.dataset.a === 'clearsel') { sel = []; stage.clearSelection(); changed(); }
    if (b.dataset.a === 'cleardrawn') { shapes = []; cam = null; hidden = false; draw(); changed(); }
    if (b.dataset.a === 'restore') restore();
    if (b.dataset.a === 'napkin') onNapkin();
    if (b.dataset.a === 'claude') onClaude(); };
  function showMenu(b) {
    if (!menu.hidden) { menu.hidden = true; return; }
    menu.innerHTML = '<button data-m="select">Select<small>S</small></button><button data-m="move">Move</button><button data-m="box">Zoom to box</button><hr><button data-m="settings">Settings…</button>';
    menu.hidden = false; const r = b.getBoundingClientRect(); menu.style.left = r.left + 'px'; const above = r.top - menu.offsetHeight - 10; menu.style.top = (above > 0 ? above : r.bottom + 10) + 'px';
    menu.onclick = e => { const m = e.target.closest('button')?.dataset.m; if (!m) return; e.stopPropagation(); menu.hidden = true;
      if (m === 'settings') onSettings(); else if (mode !== m) setMode(m); };
  }
  bar.addEventListener('click', e => { if (e.target.closest('[data-a=menu]')) e.stopPropagation(); });   // the app closes the menu on any other click
  render();

  return {
    key(e) { if (e.key === 's' || e.key === 'v') setMode('select'); if (e.key === 'm') setMode('measure'); if (e.key === 'd') setMode('draw'); const w = { h: 'hide', i: 'only', z: 'zoom', o: 'open' }[e.key]; if (w) { parts(w); render(); } if (e.key === 'Escape') { if (mode) setMode(mode); else clear(); } },
    unmeasure() { if (ends.length) { unmeasure(); render(); } },   // the model was rebuilt: the points may be somewhere else now
    moveCut() { if (mode !== 'cut') setMode('cut'); },
    clear, consumed() { sent = true; render(); },
  };
}
