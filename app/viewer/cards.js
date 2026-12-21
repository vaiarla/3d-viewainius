// Floating cards the user can drag by their header and arrange in a row, a column or anywhere.
// A dragged card snaps to the edges of the others and of the area; when a card opens or closes,
// the cards stacked right under it move with it. Positions are remembered between sessions.
const GAP = 8, EDGE = 12, SNAP = 12, KEY = 'cardpos';

export function createCards(area) {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  const heights = new WeakMap();
  let drag = null, dragged = false;
  const cards = () => [...area.querySelectorAll(':scope > .ctl:not([hidden])')];
  const put = (c, x, y) => { c.style.left = Math.round(x) + 'px'; c.style.top = Math.round(y) + 'px'; };
  const save = () => { for (const c of cards()) saved[c.id] = [c.offsetLeft, c.offsetTop]; localStorage.setItem(KEY, JSON.stringify(saved)); };
  const overlapX = (a, b) => a.offsetLeft < b.offsetLeft + b.offsetWidth && a.offsetLeft + a.offsetWidth > b.offsetLeft;
  // keep a card inside the area, a margin from its edges (or at least its header showing in a small window)
  const clamp = c => put(c, Math.max(0, Math.min(area.clientWidth - c.offsetWidth - EDGE, Math.max(EDGE, c.offsetLeft))), Math.max(0, Math.min(area.clientHeight - 40, Math.max(EDGE, c.offsetTop))));

  // cards that sit right under c's bottom edge (as it was), and so on down the stack
  function follow(c, oldBottom, d, seen) {
    for (const o of cards()) if (!seen.has(o) && overlapX(o, c) && Math.abs(o.offsetTop - (oldBottom + GAP)) < 3) {
      seen.add(o); const ob = o.offsetTop + o.offsetHeight; o.style.top = o.offsetTop + d + 'px'; follow(o, ob, d, seen);
    }
  }
  const watch = new ResizeObserver(entries => {
    let moved = false;
    for (const { target: c } of entries) {
      const h = c.offsetHeight, old = heights.get(c); heights.set(c, h);
      if (old == null || old === h || c.classList.contains('drag') || !c.isConnected) continue;
      follow(c, c.offsetTop + old, h - old, new Set([c])); moved = true;
    }
    if (moved) save();
  });

  // place the cards after the panel was (re)drawn: remembered spots first, the rest in a column on the left
  function layout() {
    const all = cards();
    for (const c of all) { watch.observe(c); heights.set(c, c.offsetHeight); if (saved[c.id]) { put(c, ...saved[c.id]); clamp(c); } }
    for (const c of all) if (!saved[c.id]) {   // under the lowest card on the left edge
      const col = all.filter(o => o !== c && o.style.top && o.offsetLeft < EDGE + c.offsetWidth);
      put(c, EDGE, Math.max(EDGE, ...col.map(o => o.offsetTop + o.offsetHeight + GAP))); clamp(c);
    }
    save();
  }

  area.addEventListener('pointerdown', e => {
    const h = e.target.closest('.ctl > .ph'); if (!h || e.button !== 0) return;
    const c = h.parentElement; drag = { c, h, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: c.offsetLeft, oy: c.offsetTop, moved: false };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; const { c } = drag;
    if (!drag.moved) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return; drag.moved = true; c.classList.add('drag'); drag.h.setPointerCapture(e.pointerId); }
    let x = drag.ox + e.clientX - drag.sx, y = drag.oy + e.clientY - drag.sy;
    const w = c.offsetWidth, h = c.offsetHeight, xs = [EDGE, area.clientWidth - w - EDGE], ys = [EDGE, area.clientHeight - h - EDGE];
    for (const o of cards()) if (o !== c) {
      xs.push(o.offsetLeft, o.offsetLeft + o.offsetWidth + GAP, o.offsetLeft - w - GAP);
      ys.push(o.offsetTop, o.offsetTop + o.offsetHeight + GAP, o.offsetTop - h - GAP);
    }
    const near = (v, list) => list.reduce((b, s) => Math.abs(s - v) < Math.abs(b - v) ? s : b, Infinity);
    const nx = near(x, xs), ny = near(y, ys); if (Math.abs(nx - x) < SNAP) x = nx; if (Math.abs(ny - y) < SNAP) y = ny;
    put(c, x, y); clamp(c);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) { drag.c.classList.remove('drag'); dragged = true; save(); setTimeout(() => dragged = false); }
    drag = null;
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  // a drag ends with a click on the header: it must not open or close the card
  area.addEventListener('click', e => { if (dragged && e.target.closest('.ctl > .ph')) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  addEventListener('resize', () => cards().forEach(clamp));

  return { layout };
}
