// Floating cards the user can drag by their header and arrange in a row, a column or anywhere.
// A dragged card snaps to the edges of the others and of the area; when a card opens or closes,
// the cards stacked right under it move with it. Positions are remembered between sessions.
// One card (dock) has a home outside the area, where the page lays it out. It leaves when dragged, and goes back when dropped there.
// Another (low) stands in the middle above the bottom bar until it is dragged, and goes back when dropped there.
const GAP = 8, EDGE = 12, SNAP = 12, LOW = 60, KEY = 'cardpos';

export function createCards(area, dock, low) {
  // where each card belongs, [x, y, height], as the user left it. What is on screen may be squeezed into a smaller
  // window (fit), but only a drag or a stack moving changes this, so a small window never loses the arrangement.
  const pos = JSON.parse(localStorage.getItem(KEY) || '{}');
  const persist = () => localStorage.setItem(KEY, JSON.stringify(pos));
  let drag = null, dragged = false;
  const cards = () => [...area.querySelectorAll(':scope > .ctl:not([hidden]):not(:empty)')];
  const put = (c, x, y) => { c.style.left = Math.round(x) + 'px'; c.style.top = Math.round(y) + 'px'; };
  // keep a card inside the area, a margin from its edges (or at least its header showing in a small window)
  const fit = (c, x, y) => [Math.max(0, Math.min(area.clientWidth - c.offsetWidth - EDGE, Math.max(EDGE, x))), Math.max(0, Math.min(area.clientHeight - 40, Math.max(EDGE, y)))];
  const home = dock.parentElement;
  // where the docked card would be: under the last thing in its home. [left, top]
  const homeAt = c => { const last = [...home.children].filter(o => o !== c && o.offsetHeight).pop(); return [area.clientWidth - c.offsetWidth - EDGE, last ? last.getBoundingClientRect().bottom - area.getBoundingClientRect().top + GAP : EDGE]; };
  const lowAt = () => [(area.clientWidth - low.offsetWidth) / 2, area.clientHeight - low.offsetHeight - LOW];
  const show = c => { const at = pos[c.id]; if (c === low) c.classList.toggle('home', !at); if (at) put(c, ...fit(c, at[0], at[1])); else if (c === low) put(c, ...lowAt()); };
  const clamp = c => put(c, ...fit(c, c.offsetLeft, c.offsetTop));

  // c changed height from old to h: the cards stacked right under it (by where they belong) move with it
  function grew(c, old, h) { const p = pos[c.id]; p[2] = h; push(p, old, h, c.offsetWidth, c); }
  function push(p, old, h, w, c) {
    const follow = (x, bottom, seen) => { for (const o of cards()) { const q = pos[o.id];
      if (!q || seen.has(o) || q[0] >= x + w || q[0] + w <= x || Math.abs(q[1] - (bottom + GAP)) >= 3) continue;
      seen.add(o); const ob = q[1] + q[2]; q[1] += h - old; follow(q[0], ob, seen); } };
    follow(p[0], p[1] + old, new Set([c]));
  }
  const watch = new ResizeObserver(entries => {
    let moved = false;
    for (const { target: c } of entries) { const p = pos[c.id], h = c.offsetHeight;
      if (!p || p[2] === h || c.classList.contains('drag') || !c.isConnected) continue;
      grew(c, p[2], h); moved = true; }
    if (moved) { cards().forEach(c => pos[c.id] && show(c)); persist(); }
  });

  // place the cards after the panel was (re)drawn: where they belong first (a card that is now taller or shorter,
  // e.g. another model with more layers, moves the cards under it), then new ones in a column on the left
  function layout() {
    if (pos[dock.id] && dock.parentElement !== area) area.append(dock);
    // the View card became the Views panel (0.2.17): the cards that were stacked under it close the gap
    const gone = pos['ctl-view']; if (gone) { push(gone, gone[2] ?? 0, -GAP, 240); delete pos['ctl-view']; }
    const all = cards(), known = all.filter(c => pos[c.id]).sort((a, b) => pos[a.id][1] - pos[b.id][1]);
    for (const c of known) { if (pos[c.id][2] == null) pos[c.id][2] = c.offsetHeight; if (pos[c.id][2] !== c.offsetHeight) grew(c, pos[c.id][2], c.offsetHeight); }
    for (const c of all) if (!pos[c.id] && c !== low) {   // under the lowest card on the left edge
      const col = all.filter(o => o !== c && pos[o.id] && pos[o.id][0] < EDGE + c.offsetWidth);
      pos[c.id] = [EDGE, Math.max(EDGE, ...col.map(o => pos[o.id][1] + pos[o.id][2] + GAP)), c.offsetHeight];
    }
    all.forEach(c => { show(c); watch.observe(c); });
    persist();
  }

  const grab = e => {
    const h = e.target.closest('.ctl > .ph'); if (!h || e.button !== 0) return;
    const c = h.parentElement, r = c.getBoundingClientRect(), a = area.getBoundingClientRect(); drag = { c, h, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left - a.left, oy: r.top - a.top, moved: false };
  };
  area.addEventListener('pointerdown', grab); home.addEventListener('pointerdown', grab);
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return; const { c } = drag;
    if (!drag.moved) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return; drag.moved = true; if (c.parentElement !== area) area.append(c); c.classList.remove('home'); c.classList.add('drag'); drag.h.setPointerCapture(e.pointerId); }
    let x = drag.ox + e.clientX - drag.sx, y = drag.oy + e.clientY - drag.sy;
    const w = c.offsetWidth, h = c.offsetHeight, xs = [EDGE, area.clientWidth - w - EDGE], ys = [EDGE, area.clientHeight - h - EDGE];
    for (const o of cards()) if (o !== c) {
      xs.push(o.offsetLeft, o.offsetLeft + o.offsetWidth + GAP, o.offsetLeft - w - GAP);
      ys.push(o.offsetTop, o.offsetTop + o.offsetHeight + GAP, o.offsetTop - h - GAP);
    }
    if (c === dock) ys.push(homeAt(c)[1]); if (c === low) { xs.push(lowAt()[0]); ys.push(lowAt()[1]); }
    const near = (v, list) => list.reduce((b, s) => Math.abs(s - v) < Math.abs(b - v) ? s : b, Infinity);
    const nx = near(x, xs), ny = near(y, ys); if (Math.abs(nx - x) < SNAP) x = nx; if (Math.abs(ny - y) < SNAP) y = ny;
    put(c, x, y); clamp(c);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) { const c = drag.c; c.classList.remove('drag'); const [hx, hy] = homeAt(c);
      if (c === dock && Math.abs(c.offsetLeft - hx) < 2 && c.offsetTop < hy + 40) { delete pos[c.id]; watch.unobserve(c); c.style.left = c.style.top = ''; home.append(c); }
      else if (c === low && Math.hypot(c.offsetLeft - lowAt()[0], c.offsetTop - lowAt()[1]) < 3) { delete pos[c.id]; show(c); }
      else { pos[c.id] = [c.offsetLeft, c.offsetTop, c.offsetHeight]; watch.observe(c); }
      persist(); dragged = true; setTimeout(() => dragged = false); }
    drag = null;
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  // a drag ends with a click on the header: it must not open or close the card
  addEventListener('click', e => { if (dragged && e.target.closest('.ctl > .ph')) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  new ResizeObserver(() => { if (area.clientWidth) cards().forEach(show); }).observe(area);   // the window, and coming back from another tab

  return { layout };
}
