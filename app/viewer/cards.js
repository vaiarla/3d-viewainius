// Floating cards the user can drag by their header, arrange in a row, a column or anywhere, and resize by their right
// edge, bottom edge or corner. No card covers another: a dropped card takes the nearest free place, and when one grows
// the others make room. A dragged card snaps to the edges of the others and of the area; when a card opens or closes,
// the cards stacked right under it move with it. Places and sizes are remembered between sessions.
// One card (dock) has a home outside the area, where the page lays it out. It leaves when dragged, and goes back when dropped there.
// Another (low) stands in the middle above the bottom bar until it is dragged, and goes back when dropped there.
export const GAP = 8, EDGE = 12;
const SNAP = 12, LOW = 60, KEY = 'cardpos', SIZES = 'cardsize', GRIP = 7, WIDE = 240, MIN_W = 180, MIN_BODY = 60;
const LOW_W = { full: [600, 320], small: [400, 260], min: [320, 260] };   // the low card: its usual and its smallest width

const hit = (a, b) => a.x < b.x + b.w + GAP - .5 && a.x + a.w + GAP - .5 > b.x && a.y < b.y + b.h + GAP - .5 && a.y + a.h + GAP - .5 > b.y;
/** The free place nearest to where r is, in an area of W by H with taken places; null when there is none. All are { x, y, w, h }. */
export function near(r, taken, W, H) {
  const xs = [Math.min(Math.max(r.x, EDGE), W - EDGE - r.w), EDGE, W - EDGE - r.w], ys = [Math.min(Math.max(r.y, EDGE), H - EDGE - r.h), EDGE, H - EDGE - r.h];
  for (const o of taken) { xs.push(o.x + o.w + GAP, o.x - GAP - r.w, o.x); ys.push(o.y + o.h + GAP, o.y - GAP - r.h, o.y); }
  let best = null, far = Infinity;
  for (const x of xs) for (const y of ys) {
    if (x < EDGE - .5 || y < EDGE - .5 || x + r.w > W - EDGE + .5 || y + r.h > H - EDGE + .5) continue;
    const at = { x, y, w: r.w, h: r.h }, d = Math.hypot(x - r.x, y - r.y); if (d < far && !taken.some(o => hit(at, o))) { far = d; best = at; }
  }
  return best && { ...best, far };
}

export function createCards(area, dock, low) {
  // where each card belongs, [x, y, height], as the user left it. What is on screen may be moved or squeezed to fit a smaller
  // window or a panel that opened (arrange), but only the user's hand or a stack moving changes this, so the arrangement comes back.
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const pos = read(KEY), sizes = read(SIZES);   // sizes: { w, h } the user pulled; h is the height of the list inside, it never leaves empty space
  const persist = () => { localStorage.setItem(KEY, JSON.stringify(pos)); localStorage.setItem(SIZES, JSON.stringify(sizes)); };
  let hand = null, dragged = false;   // hand: what the user is dragging or resizing
  const cards = () => [...area.querySelectorAll(':scope > .ctl:not([hidden]):not(:empty)')];
  const home = dock.parentElement, column = home.parentElement, page = area.parentElement;
  const state = c => c.classList.contains('min') ? 'min' : c.classList.contains('small') ? 'small' : 'full';
  const key = c => c === low && state(c) === 'small' ? `${c.id}:small` : c.id, size = c => sizes[key(c)] || {};
  const room = () => area.clientWidth - 2 * EDGE;
  const width = c => Math.min(room(), c !== low ? size(c).w || WIDE : state(c) === 'min' ? LOW_W.min[0] : size(c).w || LOW_W[state(c)][0]);
  const body = c => c.querySelector(c === dock ? '.pi' : '.sc'), list = (c, h) => { const b = body(c); if (b) b.style.maxHeight = h ? `${Math.round(h)}px` : ''; };
  const box = c => ({ x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight });
  const inArea = e => { const r = e.getBoundingClientRect(), a = area.getBoundingClientRect(); return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }; };
  // what the page itself puts over the model: the right column, the bottom bar, a line at the top
  const others = [...column.querySelectorAll('.float, #cube'), ...page.querySelectorAll(':scope > #markbar, :scope > #upline')];
  const fixed = () => others.filter(e => e.offsetHeight && e.parentElement !== area).map(inArea);

  // where the docked card would be: under the last thing in its home. [left, top]
  const homeAt = c => { const last = [...home.children].filter(o => o !== c && o.offsetHeight).pop(); return [area.clientWidth - c.offsetWidth - EDGE, last ? last.getBoundingClientRect().bottom - area.getBoundingClientRect().top + GAP : EDGE]; };
  const lowAt = (w = low.offsetWidth) => [(area.clientWidth - w) / 2, area.clientHeight - low.offsetHeight - LOW];
  function put(c, r) {
    const x = Math.round(r.x), y = Math.round(r.y), was = c.style.left && [parseFloat(c.style.left), parseFloat(c.style.top)];
    if (was && hand?.c !== c && Math.hypot(was[0] - x, was[1] - y) > 24) { c.classList.add('hop'); clearTimeout(c.hop); c.hop = setTimeout(() => c.classList.remove('hop'), 240); }   // a long way: glide
    c.style.left = `${x}px`; c.style.top = `${y}px`;
  }
  // the sizes the user gave, before anything is squeezed. Returns the height
  const natural = c => { c.style.width = `${width(c)}px`; list(c, size(c).h); return c.offsetHeight; };

  // the best place for one card: near where it belongs, and only when that is far or taken with a shorter list or a narrower tile
  function place(c, taken) {
    const W = area.clientWidth, H = area.clientHeight, h = natural(c), p = pos[c.id], b = state(c) !== 'min' && body(c), tries = [];
    const add = (r, cost, apply) => { const at = near(r, taken, W, H); if (at) tries.push({ at, cost: at.far + cost, apply }); };
    if (c === low) {   // one row: a narrower tile before another place
      const w = width(c), least = Math.min(w, LOW_W[state(c)][1]);
      for (let k = w; k >= least; k -= 40) { const [x, y] = p || lowAt(k); add({ x, y, w: k, h }, (w - k) / 4, () => { c.style.width = `${k}px`; }); if (tries.at(-1)?.at.far < 1) break; }
    } else {
      const r = { x: p[0], y: p[1], w: width(c), h }; add(r, 0);
      if (b && (tries[0]?.cost ?? 99) > 1) { const inner = b.clientHeight, head = h - inner;
        const under = Math.min(H - EDGE, ...taken.filter(o => o.x < r.x + r.w + GAP && o.x + o.w + GAP > r.x && o.y > r.y).map(o => o.y - GAP)) - r.y - head;
        for (const k of [under, 200, 140, 100, MIN_BODY]) if (k >= MIN_BODY && k < inner) add({ ...r, h: head + k }, inner - k, () => list(c, k)); }
    }
    const best = tries.sort((a, b) => a.cost - b.cost)[0]; best?.apply?.();
    return best?.at || null;
  }
  // every card to its place. held: the card the user works with goes first, the others make room. false: one had no place left
  function arrange(held) {
    const taken = fixed(); let all = true;
    const y = c => pos[c.id] ? pos[c.id][1] : lowAt()[1], x = c => pos[c.id]?.[0] ?? 0;
    for (const c of cards().filter(c => pos[c.id] || c === low).sort((a, b) => (b === held) - (a === held) || y(a) - y(b) || x(a) - x(b))) {
      if (c === low) c.classList.toggle('home', !pos[c.id]);
      let at = place(c, taken);
      if (!at) { all = false; const [px, py] = pos[c.id] || lowAt(); if (c === low) c.style.width = `${Math.min(width(c), LOW_W[state(c)][1])}px`; at = { x: Math.max(0, Math.min(area.clientWidth - c.offsetWidth - EDGE, px)), y: Math.max(0, Math.min(area.clientHeight - 40, py)), w: c.offsetWidth, h: c.offsetHeight }; }   // no room at all: its header stays in reach
      put(c, at); taken.push({ ...at, h: c.offsetHeight });
    }
    return all;
  }

  // c changed height from old to h: the cards stacked right under it (by where they belong) move with it
  function grew(c, old, h) { const p = pos[c.id]; p[2] = h; push(p, old, h, c.offsetWidth, c); }
  function push(p, old, h, w, c) {
    const follow = (x, bottom, seen) => { for (const o of cards()) { const q = pos[o.id];
      if (!q || seen.has(o) || q[0] >= x + w || q[0] + w <= x || Math.abs(q[1] - (bottom + GAP)) >= 3) continue;
      seen.add(o); const ob = q[1] + q[2]; q[1] += h - old; follow(q[0], ob, seen); } };
    follow(p[0], p[1] + old, new Set([c]));
  }
  // a card opened, closed or got other content, a panel beside them did, or the window changed
  function refresh() {
    if (!area.clientWidth || hand) return;   // another tab is open, or the hand is busy: it arranges by itself
    let moved = null;
    for (const c of cards()) { const p = pos[c.id]; if (!p) continue; const h = natural(c); if (p[2] !== h) { grew(c, p[2] ?? h, h); moved = c; } }
    arrange(moved); if (moved) persist();
  }
  const watch = new ResizeObserver(refresh); for (const e of [area, ...others]) watch.observe(e);

  // place the cards after the panel was (re)drawn: where they belong first (a card that is now taller or shorter,
  // e.g. another model with more layers, moves the cards under it), then new ones in a column on the left
  function layout() {
    if (pos[dock.id] && dock.parentElement !== area) area.append(dock);
    // the View card became the Views panel (0.2.17): the cards that were stacked under it close the gap
    const gone = pos['ctl-view']; if (gone) { push(gone, gone[2] ?? 0, -GAP, WIDE); delete pos['ctl-view']; }
    const all = cards(), known = all.filter(c => pos[c.id]).sort((a, b) => pos[a.id][1] - pos[b.id][1]);
    for (const c of known) { const h = natural(c); if (pos[c.id][2] == null) pos[c.id][2] = h; if (pos[c.id][2] !== h) grew(c, pos[c.id][2], h); }
    for (const c of all) if (!pos[c.id] && c !== low) {   // under the lowest card on the left edge
      const h = natural(c), col = all.filter(o => o !== c && pos[o.id] && pos[o.id][0] < EDGE + c.offsetWidth);
      pos[c.id] = [EDGE, Math.max(EDGE, ...col.map(o => pos[o.id][1] + pos[o.id][2] + GAP)), h];
    }
    all.forEach(c => watch.observe(c)); if (area.clientWidth) arrange();
    persist();
  }

  // ---- the hand: an edge resizes, the header drags ----
  // which edge of a card is under the pointer: e (right), s (bottom), se (the corner). The low card has one row: only its width
  const edge = e => { const c = e.target.closest?.('.ctl'); if (!c || c.parentElement !== area || state(c) === 'min') return null;
    const r = c.getBoundingClientRect(), dx = r.right - e.clientX, dy = r.bottom - e.clientY, at = c === low ? (dx < GRIP ? 'e' : '') : dx < GRIP * 2 && dy < GRIP * 2 ? 'se' : dx < GRIP ? 'e' : dy < GRIP ? 's' : '';
    return at ? { c, at } : null; };
  const show = at => { for (const k of ['e', 's', 'se']) area.classList.toggle(`size-${k}`, k === at); };
  function grab(e) {
    if (e.button !== 0) return; const a = edge(e);
    if (a) { const { c } = a, b = body(c); e.preventDefault(); e.stopPropagation();
      hand = { c, at: a.at, id: e.pointerId, sx: e.clientX, sy: e.clientY, w: c.offsetWidth, h: b?.clientHeight, moved: false }; return; }
    const h = e.target.closest('.ctl > .ph'), on = e.target.closest('button,input'); if (!h || (on && on !== h)) return;   // a button in the header is pressed, not dragged
    const c = h.parentElement, r = inArea(c); hand = { c, h, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.x, oy: r.y, moved: false };
  }
  area.addEventListener('pointerdown', grab, true); home.addEventListener('pointerdown', grab);
  function resize(e) {
    const { c, at, was } = hand, before = [structuredClone(pos), { ...size(c) }], next = { ...before[1] }, b = body(c);
    if (at !== 's') next.w = Math.round(Math.max(c === low ? LOW_W[state(c)][1] : MIN_W, Math.min(room(), hand.w + (e.clientX - hand.sx) * (c === low && !pos[c.id] ? 2 : 1))));   // in the middle it grows to both sides
    if (at !== 'e' && b) next.h = Math.round(Math.max(MIN_BODY, Math.min(b.scrollHeight, hand.h + e.clientY - hand.sy)));
    const set = (p, s) => { Object.assign(pos, structuredClone(p)); sizes[key(c)] = s; const h = natural(c); if (pos[c.id] && pos[c.id][2] !== h) grew(c, pos[c.id][2], h); return arrange(c); };
    const stays = next => !pos[c.id] || (Math.abs(c.offsetLeft - was[c.id][0]) < 2 && Math.abs(c.offsetTop - was[c.id][1]) < 2 && (at === 's' || Math.abs(c.offsetWidth - next.w) < 2));
    if (set(was, next) && stays(next)) return;
    // no room for that much: as far as it goes, between the size it had (0) and the size asked for (1)
    const from = { w: before[1].w ?? hand.w, h: before[1].h ?? hand.h }, mix = k => ({ ...next, ...(next.w && at !== 's' && { w: Math.round(from.w + (next.w - from.w) * k) }), ...(next.h && at !== 'e' && { h: Math.round(from.h + (next.h - from.h) * k) }) });
    let lo = 0; for (let k = .5, step = .25, i = 0; i < 6; i++, step /= 2) { const n = mix(k), ok = set(was, n) && stays(n); if (ok) lo = k; k += ok ? step : -step; }
    if (lo) set(was, mix(lo)); else { Object.assign(pos, before[0]); sizes[key(c)] = before[1]; natural(c); arrange(c); }
  }
  addEventListener('pointermove', e => {
    if (!hand) { show(edge(e)?.at); return; }
    if (e.pointerId !== hand.id) return; const { c } = hand;
    if (!hand.moved) { if (Math.hypot(e.clientX - hand.sx, e.clientY - hand.sy) < (hand.at ? 2 : 4)) return; hand.moved = true; c.classList.add('drag'); area.setPointerCapture(e.pointerId);
      if (hand.at) { if (pos[c.id]) pos[c.id].splice(0, 2, c.offsetLeft, c.offsetTop); hand.was = structuredClone(pos); }   // only a real pull settles it where it is shown now
      else { if (c.parentElement !== area) { area.append(c); natural(c); } c.classList.remove('home'); } }
    if (hand.at) return resize(e);
    let x = hand.ox + e.clientX - hand.sx, y = hand.oy + e.clientY - hand.sy;
    const w = c.offsetWidth, h = c.offsetHeight, xs = [EDGE, area.clientWidth - w - EDGE], ys = [EDGE, area.clientHeight - h - EDGE];
    for (const o of cards()) if (o !== c) {
      xs.push(o.offsetLeft, o.offsetLeft + o.offsetWidth + GAP, o.offsetLeft - w - GAP);
      ys.push(o.offsetTop, o.offsetTop + o.offsetHeight + GAP, o.offsetTop - h - GAP);
    }
    if (c === dock) ys.push(homeAt(c)[1]); if (c === low) { xs.push(lowAt()[0]); ys.push(lowAt()[1]); }
    const snap = (v, l) => { const s = l.reduce((b, s) => Math.abs(s - v) < Math.abs(b - v) ? s : b, Infinity); return Math.abs(s - v) < SNAP ? s : v; };
    put(c, { x: Math.max(0, Math.min(area.clientWidth - w - EDGE, Math.max(EDGE, snap(x, xs)))), y: Math.max(0, Math.min(area.clientHeight - 40, Math.max(EDGE, snap(y, ys)))) });
  });
  const end = e => {
    if (!hand || e.pointerId !== hand.id) return;
    const { c, at, moved } = hand; hand = null; show(); if (!moved) return;
    c.classList.remove('drag'); dragged = true; setTimeout(() => dragged = false);
    if (!at) { const [hx, hy] = homeAt(c), r = box(c);
      if (c === dock && Math.abs(r.x - hx) < 2 && r.y < hy + 40) { delete pos[c.id]; watch.unobserve(c); c.style.left = c.style.top = c.style.width = ''; list(c); home.append(c); }
      else if (c === low && Math.hypot(r.x - lowAt()[0], r.y - lowAt()[1]) < 3) delete pos[c.id];
      else { const free = near(r, [...fixed(), ...cards().filter(o => o !== c).map(box)], area.clientWidth, area.clientHeight) || r; pos[c.id] = [free.x, free.y, natural(c)]; watch.observe(c); }
      arrange(pos[c.id] ? c : undefined); }
    persist();
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  // back to the size it has by itself
  area.addEventListener('dblclick', e => { const a = edge(e); if (!a) return; e.preventDefault(); const s = { ...size(a.c) }; if (a.at !== 's') delete s.w; if (a.at !== 'e') delete s.h; sizes[key(a.c)] = s; refresh(); persist(); });
  // a drag ends with a click: on the header it must not open or close the card, on an edge it must not press what is under it
  addEventListener('click', e => { if (dragged && e.target.closest('.ctl,#controls')) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);

  return { layout, refresh };
}
