// Select and draw: lets the owner point at things so Claude Code knows exactly what a request is about.
// Select (S): click a surface; shift-click adds. Draw (D): arrow, circle or pen, in red, over the 3D view.
// Every change is saved to workspace/.viewer/annotation.{json,png}; a Claude Code hook passes it on
// with the next message (see bin/viewer context).
export function createMarkup({ stage, stageEl, bar, getPath, onNapkin, onClaude }) {
  let mode = null, tool = 'arrow', sel = [], shapes = [], drawing = null, cam = null, hidden = false, sent = false;
  const cv = document.createElement('canvas'); cv.className = 'markup'; stageEl.append(cv);
  const g = cv.getContext('2d');
  const RED = '#ff2d55';

  function resize() { const k = devicePixelRatio || 1; cv.width = stageEl.clientWidth * k; cv.height = stageEl.clientHeight * k; draw(); }
  new ResizeObserver(resize).observe(stageEl);

  function draw() {
    const k = devicePixelRatio || 1; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    if (hidden) return;
    g.strokeStyle = RED; g.fillStyle = RED; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    for (const s of [...shapes, drawing].filter(Boolean)) {
      if (s.type === 'pen') { g.beginPath(); s.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      if (s.type === 'circle') { const [a, b] = s.pts; g.beginPath(); g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + 1, Math.abs(b[1] - a[1]) / 2 + 1, 0, 0, Math.PI * 2); g.stroke(); }
      if (s.type === 'arrow') { const [a, b] = s.pts, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        // the shaft stops inside the head: its round end would otherwise poke out past the tip and blunt it
        const c = Math.cos(ang), sn = Math.sin(ang), len = Math.hypot(b[0] - a[0], b[1] - a[1]), back = Math.min(10, len);
        g.beginPath(); g.moveTo(...a); g.lineTo(b[0] - back * c, b[1] - back * sn); g.stroke();
        g.beginPath(); g.moveTo(...b); g.lineTo(b[0] - 16 * Math.cos(ang - .45), b[1] - 16 * Math.sin(ang - .45)); g.lineTo(b[0] - 16 * Math.cos(ang + .45), b[1] - 16 * Math.sin(ang + .45)); g.closePath(); g.fill(); }
      if (s.n) { const [x, y] = s.pts[0]; badge(x, y, s.n); }
    }
  }
  function badge(x, y, n) { g.save(); g.fillStyle = RED; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '600 12px -apple-system,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, y + .5); g.restore(); }

  // ---------- pointer handling ----------
  const rel = e => { const r = stageEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  let down = null;
  stageEl.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('.float')) return; down = { x: e.clientX, y: e.clientY };
    if (mode === 'draw') { e.preventDefault(); cv.setPointerCapture(e.pointerId); const p = rel(e); drawing = { type: tool, pts: tool === 'pen' ? [p] : [p, p] }; } }, true);
  cv.addEventListener('pointermove', e => { if (!drawing) return; const p = rel(e); if (drawing.type === 'pen') drawing.pts.push(p); else drawing.pts[1] = p; draw(); });
  cv.addEventListener('pointerup', () => { if (!drawing) return; const d = drawing; drawing = null;
    const [a, b] = [d.pts[0], d.pts[d.pts.length - 1]]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 && d.type !== 'pen') { draw(); return; }
    if (!shapes.length) cam = stage.getCamera(); d.n = shapes.length + 1; shapes.push(d); hidden = false; draw(); changed(); });
  stageEl.addEventListener('pointerup', e => {
    if (mode !== 'select' || !down || e.button !== 0 || e.target.closest('.float')) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;   // that was a drag (orbit), not a click
    const hit = stage.pick(e.clientX, e.clientY);
    if (!hit) { if (!e.shiftKey) { sel = []; stage.clearSelection(); changed(); } return; }
    if (!e.shiftKey) sel = []; sel.push(hit); stage.mark(hit, e.shiftKey); changed();
  });
  // drawings belong to the camera they were drawn from: hide them when the view moves, offer to go back
  stage.controls.addEventListener('controlstart', () => { if (shapes.length && mode !== 'draw') { hidden = true; draw(); render(); } });

  function setMode(m) { mode = mode === m ? null : m; cv.style.pointerEvents = mode === 'draw' ? 'auto' : 'none'; stage.enableControls(mode !== 'draw');
    stageEl.style.cursor = mode === 'select' ? 'crosshair' : ''; if (mode === 'draw' && hidden && cam) restore(); render(); }
  function restore() { if (cam) stage.setCamera(cam); hidden = false; draw(); render(); }
  function clear() { sel = []; shapes = []; cam = null; hidden = false; stage.clearSelection(); draw(); changed(true); }

  // ---------- what Claude Code gets ----------
  let timer = null;
  function changed(cleared) { sent = false; render(); clearTimeout(timer); timer = setTimeout(() => save(cleared), 300); }
  async function save(cleared) {
    if (cleared || (!sel.length && !shapes.length)) { await fetch('/api/annotation', { method: 'DELETE' }); return; }
    // what the drawings point at: arrow tip (and where both ends of an arrow or a pen stroke land, so either can measure a length),
    // circle centre and a grid inside it, points along a pen stroke
    const r = stageEl.getBoundingClientRect(), at = ([x, y]) => stage.pick(r.left + x, r.top + y);
    const strip = h => h && { src: h.src, layer: h.layer, item: h.item, point: h.point, color: h.color, size: h.box.size, instance: h.instance };
    const userCam = stage.getCamera(); if (cam && hidden) stage.setCamera(cam);   // pick from the camera the marks were drawn with
    const marks = shapes.map(s => {
      let hits = [], span = null;
      if (s.type === 'arrow') { const ends = s.pts.map(at); hits = [ends[1]]; if (ends.every(Boolean)) span = ends.map(h => h.point); }
      if (s.type === 'circle') { const [a, b] = s.pts, cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2;
        hits = [at([cx, cy])]; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j <= 5) hits.push(at([cx + i * rx / 2.5, cy + j * ry / 2.5])); }
      if (s.type === 'pen') { hits = s.pts.filter((_, i) => i % 6 === 0).map(at); const ends = [s.pts[0], s.pts[s.pts.length - 1]].map(at); if (ends.every(Boolean)) span = ends.map(h => h.point); }
      const seen = new Set(); hits = hits.filter(h => h && !seen.has(h.src) && seen.add(h.src)).map(strip);
      return { n: s.n, type: s.type, screen: s.pts.length > 2 ? [s.pts[0], s.pts[s.pts.length - 1]] : s.pts, hits, span };
    });
    const doc = { path: getPath(), at: new Date().toISOString(), camera: cam || stage.getCamera(), selected: sel.map(strip), marks };
    const wasHidden = hidden; hidden = false; draw();
    const img = stage.snapshot({ overlay: cv });
    if (wasHidden) { hidden = true; draw(); stage.setCamera(userCam); }   // and give the user their view back
    await fetch('/api/annotation', { method: 'POST', body: JSON.stringify(doc, null, 2) });
    img.toBlob(b => fetch('/api/annotation.png', { method: 'POST', body: b }), 'image/png');
  }

  // ---------- the little bar under the view ----------
  // the bar grows and shrinks with what it shows: animate the change of width, fade in what is new
  function render() { const before = bar.offsetWidth, had = new Set([...bar.children].map(c => c.textContent)); fill(); const after = bar.offsetWidth;
    if (before && before !== after) bar.animate([{ width: before + 'px' }, { width: after + 'px' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    for (const c of bar.children) if (!had.has(c.textContent)) c.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: 60, fill: 'backwards' }); }
  function fill() {
    const n = sel.length, d = shapes.length;
    bar.innerHTML = `<button class="chip" data-m="select" aria-pressed="${mode === 'select'}" title="Select parts for Claude (S)"><u>S</u>elect</button><button class="chip" data-m="draw" aria-pressed="${mode === 'draw'}" title="Draw arrows, circles and lines for Claude (D)"><u>D</u>raw</button><button class="chip" data-a="napkin" title="Sketch what you want on a blank sheet (N)"><u>N</u>apkin</button><button class="chip go" data-a="claude" title="Jump to Claude Code, the window where you type what you want. Starts it if it is not open.">Go to Claude</button>` +
      (mode === 'draw' ? `<span class="sep"></span>${['arrow', 'circle', 'pen'].map(t => `<button class="chip" data-t="${t}" aria-pressed="${tool === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}<button class="chip" data-a="undo">Undo</button>` : '') +
      (n || d ? `<span class="sep"></span><span class="note">${[n && `${n} selected`, d && `${d} drawn`].filter(Boolean).join(' · ')} · ${sent ? 'Claude has seen this' : 'Claude sees this with your next message'}</span>` +
        (hidden ? `<button class="chip" data-a="restore">Back to drawing view</button>` : '') + `<button class="chip" data-a="clear">Clear</button>` : '');
  }
  bar.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) setMode(b.dataset.m);
    if (b.dataset.t) { tool = b.dataset.t; render(); }
    if (b.dataset.a === 'undo') { shapes.pop(); if (!shapes.length) cam = null; draw(); changed(); }
    if (b.dataset.a === 'clear') clear();
    if (b.dataset.a === 'restore') restore();
    if (b.dataset.a === 'napkin') onNapkin();
    if (b.dataset.a === 'claude') onClaude(); };
  render();

  return {
    key(e) { if (e.key === 's') setMode('select'); if (e.key === 'd') setMode('draw'); if (e.key === 'Escape') { if (mode) setMode(mode); else clear(); } },
    clear, consumed() { sent = true; render(); },
  };
}
