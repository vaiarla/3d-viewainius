// Parts that move: a door or a lid on a hinge, a drawer or a sliding door. The model says how (ctx.hinge, ctx.slide);
// here is the arithmetic, and what is drawn over the 3D view: a small symbol on every such part, and the handle of the
// selected one. Putting the parts in their place is done from outside by look.js, so the model's own code always finds
// them where it made them.

// a value from "shut" (0) to max: degrees for a hinge, metres for a slide
export const between = (mv, v) => Math.min(mv.max, Math.max(0, +v || 0));
export const inWords = (mv, v = mv.value) => mv.kind === 'hinge' ? `${Math.round(v)}°` : `${Math.round(v * 1000)} mm`;

// the movement as a matrix, in the coordinates of the part's parent
export function motion(THREE, mv, v = mv.value) {
  if (mv.kind === 'slide') return new THREE.Matrix4().makeTranslation(...mv.axis.clone().multiplyScalar(v * mv.dir).toArray());
  const back = mv.at.clone().negate();
  return new THREE.Matrix4().makeTranslation(...mv.at.toArray()).multiply(new THREE.Matrix4().makeRotationAxis(mv.axis, v * mv.dir * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(...back.toArray()));
}

// where the handle and the symbol sit, on the shut part (box: its size, in the same coordinates)
export function holdPoint(THREE, mv, box) {
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const a = mv.axis.clone().normalize();   // the way of a slide in a file with another unit is not one long
  if (mv.kind === 'hinge') {   // from the middle halfway to the edge that is away from the hinge
    const wide = k => s[k] * (1 - Math.abs(a[k])), long = ['x', 'y', 'z'].reduce((p, k) => wide(k) > wide(p) ? k : p), d = c.clone().sub(pinPoint(mv, c));
    for (const k of ['x', 'y', 'z']) if (s[k] < s[long] * 0.15) d[k] = 0;   // not through the thickness
    if (d.length() < s[long] * 0.1) { d.set(0, 0, 0); d[long] = 1; d.addScaledVector(a, -d.dot(a)); }   // it turns about its own middle
    d.normalize(); const reach = Math.min(...['x', 'y', 'z'].map(k => Math.abs(d[k]) > 1e-6 ? s[k] / 2 / Math.abs(d[k]) : Infinity));
    return c.addScaledVector(d, reach / 2);
  }
  const along = Math.abs(a.x) * s.x + Math.abs(a.y) * s.y + Math.abs(a.z) * s.z;
  const thin = Math.min(...['x', 'z'].filter(k => Math.abs(a[k]) < 0.5).map(k => s[k]));   // a sliding door is thin across its way: hold it in the middle
  return thin < along * 0.15 ? c : c.addScaledVector(a, mv.dir * along / 2);   // a drawer: its front
}
export const pinPoint = (mv, p) => mv.at.clone().addScaledVector(mv.axis, p.clone().sub(mv.at).dot(mv.axis));   // a hinge's axis is one long

// the value whose place on the screen is nearest to the mouse. path: [x, y, value] along the way. was: the value now; seen
// from the side a path runs back over itself, and the handle must not jump to the other half
export function nearestValue(path, x, y, was) {
  const max = path[path.length - 1][2], spots = [];
  for (let i = 1; i < path.length; i++) {
    const [ax, ay, av] = path[i - 1], [bx, by, bv] = path[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = Math.min(1, Math.max(0, l > 1e-6 ? ((x - ax) * dx + (y - ay) * dy) / l : (was - av) / (bv - av)));   // no length on the screen: stay at the value
    spots.push([Math.hypot(ax + dx * t - x, ay + dy * t - y), av + (bv - av) * t]);
  }
  // the jump only counts between places that are each the nearest of their surroundings; along one half the mouse alone decides
  let best = was, near = Infinity;
  spots.forEach(([d, v], i) => { if (d > (spots[i - 1]?.[0] ?? Infinity) + 1e-9 || d > (spots[i + 1]?.[0] ?? Infinity) + 1e-9) return; const cost = d + Math.abs(v - was) / max * 25; if (cost < near) { near = cost; best = v; } });
  return best < max * 0.03 ? 0 : best > max * 0.97 ? max : best;   // it catches at both ends
}

const ICON = { hinge: 'M-4.5 3.5A7 7 0 0 1 4 -2.5M.8 -4.6 4.3 -2.6 2.4 1', slide: 'M0 -5V5M-3 -2 0 -5 3 -2M-3 2 0 5 3 2' };
// blocked(point, mv): something else is in front of it. set(key, value): a drag. done(key): the drag ended. flip(key): open or close
export function createHandles({ THREE, el, canvas, cam, look, getModel, blocked, set, done, flip, tr }) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'moving');
  svg.innerHTML = `<g data-syms></g><g data-hold><path class="rim"/><path class="way"/><path class="arm"/><circle class="pin" r="5"/><g class="mv knob"><title>Drag to move</title><circle r="14"/><path d="M-4 -3 0 -7 4 -3M-4 3 0 7 4 3"/></g></g>`;
  el.append(svg);
  const syms = svg.querySelector('[data-syms]'), hold = svg.querySelector('[data-hold]'), [rim, way, arm] = hold.querySelectorAll('path'), pin = hold.querySelector('.pin'), knob = hold.querySelector('.knob');
  let built = null, list = [], held = null, busy = false, on = true, next = 0, left = 0;
  const v3 = new THREE.Vector3();
  const screen = p => { v3.copy(p).project(cam); return v3.z > 1 ? null : [(v3.x + 1) / 2 * el.clientWidth, (1 - v3.y) / 2 * el.clientHeight]; };
  const place = (mv, v, p = mv.hold) => p.clone().applyMatrix4(look.frame(mv, v));
  const visible = mv => { for (let p = mv.objects[0]; p; p = p.parent) if (!p.visible) return false; return true; };
  function build(m) {
    built = m; syms.replaceChildren(); next = 0;
    list = m.moves.map(mv => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'mv sym off'); g.innerHTML = `<title></title><circle r="11"/><path d="${ICON[mv.kind]}"/>`;
      g.onpointerdown = e => press(e, mv.key); syms.append(g); return { mv, g, behind: true }; });
  }
  // a drag that starts on a symbol turns the model like anywhere else; only a click is for the part
  function press(e, key) {
    const { clientX: x, clientY: y, button } = e; canvas.dispatchEvent(new PointerEvent('pointerdown', e));
    if (button) return;
    const up = u => { if (u.pointerId !== e.pointerId) return; for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, up, true); if (u.type === 'pointerup' && Math.hypot(u.clientX - x, u.clientY - y) < 4) flip(key); };
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, up, true);
  }
  const current = () => held && !busy && getModel()?.moves.find(mv => mv.key === held && visible(mv)) || null;
  const path = (mv, n) => Array.from({ length: n + 1 }, (_, i) => { const v = mv.max * i / n, p = screen(place(mv, v)); return p && [...p, v]; });
  knob.onpointerdown = e => {
    const mv = current(); if (e.button || !mv) return; e.preventDefault(); e.stopPropagation(); knob.setPointerCapture(e.pointerId);
    const rc = el.getBoundingClientRect(), at = screen(place(mv)), dx = e.clientX - rc.left - at[0], dy = e.clientY - rc.top - at[1];   // the spot of the knob that was taken stays under the mouse
    knob.onpointermove = m => { const way = path(mv, 60); if (way.every(Boolean)) set(mv.key, nearestValue(way, m.clientX - rc.left - dx, m.clientY - rc.top - dy, mv.value)); };
    knob.onpointerup = knob.onpointercancel = u => { u.stopPropagation(); knob.onpointermove = knob.onpointerup = knob.onpointercancel = null; done(mv.key); };
  };
  // after every picture of the model: put the symbols and the handle where their parts are on the screen
  function update() {
    const m = getModel(); if (m && m !== built) build(m); left = 0;
    svg.style.display = list.length && !busy ? '' : 'none'; if (!list.length || busy) return;
    const mv = current(), way0 = mv && path(mv, 30), ok = way0?.every(Boolean); hold.style.display = ok ? '' : 'none';
    if (ok) {
      const d = 'M' + way0.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L'), k = screen(place(mv)), h = mv.kind === 'hinge' && screen(place(mv, 0, pinPoint(mv, mv.hold)));
      rim.setAttribute('d', d); way.setAttribute('d', d); knob.setAttribute('transform', `translate(${k})`); pin.style.display = arm.style.display = h ? '' : 'none';
      if (h) { pin.setAttribute('cx', h[0]); pin.setAttribute('cy', h[1]); arm.setAttribute('d', `M${h}L${k}`); }
    }
    syms.style.display = on ? '' : 'none'; if (!on) return;
    const perMetre = el.clientHeight / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    for (const s of list) { const p = place(s.mv), at = screen(p), f = look.frame(s.mv), big = s.mv.box.getSize(new THREE.Vector3()).length() * f.getMaxScaleOnAxis() * perMetre / cam.position.distanceTo(p);
      s.off = !at || s.mv.key === held || big < 30 || !visible(s.mv) || !!(look.cut && look.plane.distanceToPoint(p) < 0); if (at) s.g.setAttribute('transform', `translate(${at})`); show(s); }
    left = list.length;
  }
  const show = s => { s.g.classList.toggle('off', s.off || s.behind); const t = `${look.opened(s.mv) ? 'Close' : 'Open'}: ${tr(s.mv.name)}`; if (s.t !== t) s.g.firstChild.textContent = s.t = t; };
  // which symbols are behind a wall: a few per frame, so a house full of doors still turns smoothly
  function check() {
    if (!left || !on || busy) return; const until = performance.now() + 4;
    do { const s = list[next = (next + 1) % list.length]; left--; if (!s.off) { s.behind = blocked(place(s.mv), s.mv); show(s); } } while (left > 0 && performance.now() < until);
  }
  return { update, check, get symbols() { return on; }, set symbols(v) { on = v; },
    // which part has the handle; busy: another tool (measure, draw) has the mouse
    state(key, b) { held = key; busy = b; } };
}
