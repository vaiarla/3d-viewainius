// How the model is shown, without changing the model: a section cut with filled faces and a ghost of the cut-off half,
// see-through parts, edges, parts pulled apart (explode) or hidden. Everything is put on from outside (dress) and can be taken off again; model.js knows nothing of it.
import { findParts, matchParts } from './parts.js';
import { between, holdPoint, motion } from './moving.js';
const CAP = 3, GHOST = 4;   // render layers: closed meshes that get a filled cut face; everything that shows as a ghost
const AXES = ['x', 'y', 'z'];

// Which triangles belong to closed bodies: 'all', a list of corner numbers (some bodies are closed, some open), or null.
// A body is closed when every edge is used once in each direction; only then "inside" means something and a cut can be
// filled. Meshes baked together (kit.bake) hold many bodies: each is judged by itself.
export function closedBodies(geometry, max = 250000) {
  const p = geometry.attributes.position, ix = geometry.index, n = ix ? ix.count : p?.count || 0; if (!n || n > max * 3) return null;
  geometry.computeBoundingBox(); const b = geometry.boundingBox, size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) || 1, k = 1e5 / size;
  const ids = new Map(), id = new Int32Array(p.count), up = [];
  for (let i = 0; i < p.count; i++) { const key = `${Math.round((p.getX(i) - b.min.x) * k)},${Math.round((p.getY(i) - b.min.y) * k)},${Math.round((p.getZ(i) - b.min.z) * k)}`;   // same place, same corner
    let v = ids.get(key); if (v === undefined) { ids.set(key, v = ids.size); up.push(v); } id[i] = v; }
  const top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, corner = i => ix ? ix.getX(i) : i, at = i => id[corner(i)], edges = new Map();
  const edge = (a, c) => { const s = a < c ? 1 : -1, key = s > 0 ? a * 4194304 + c : c * 4194304 + a, v = (edges.get(key) || 0) + s; if (v) edges.set(key, v); else edges.delete(key); };
  for (let i = 0; i < n; i += 3) { const a = at(i), c = at(i + 1), d = at(i + 2); up[top(a)] = top(c); up[top(c)] = top(d); if (a === c || c === d || a === d) continue; edge(a, c); edge(c, d); edge(d, a); }
  if (!edges.size) return 'all';
  const open = new Set([...edges.keys()].map(key => top(Math.floor(key / 4194304)))), keep = [];
  for (let i = 0; i < n; i += 3) if (!open.has(top(at(i)))) keep.push(corner(i), corner(i + 1), corner(i + 2));
  return keep.length ? keep : null;
}

export function createLook({ THREE, R, scene, cam, ground, getModel }) {
  const plane = new THREE.Plane(), other = new THREE.Plane(), closed = new WeakMap(), tools = new THREE.Group(); scene.add(tools);
  let on = false;   // between dress() and strip()
  let kept = null;   // how the model was shown when the user drew on it
  let apart = 0, hidden = new Set(), only = null, moved = [], gone = [];   // apart: 0 to 1; hidden, only: keys of parts
  const found = new WeakMap(), parts = () => { const m = getModel(); if (!m) return []; if (!found.has(m)) found.set(m, findParts(THREE, m.root)); return found.get(m); };
  let cut = null, see = false, edges = false, worn = [], lines = [], fills = []; const outlines = new WeakMap();   // worn: [material, what it was, what we made it]; fills: the closed bodies of meshes that also hold open ones
  const basic = o => new THREE.MeshBasicMaterial({ fog: false, ...o });
  const count = (side, op) => basic({ side, colorWrite: false, depthWrite: false, depthTest: false, clippingPlanes: [plane], stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
  const back = count(THREE.BackSide, THREE.IncrementWrapStencilOp), front = count(THREE.FrontSide, THREE.DecrementWrapStencilOp);
  let ghostOn = localStorage.getItem('cutghost') !== '0';   // the user's choice, kept for every model
  const ghost = basic({ color: '#5b6f94', transparent: true, opacity: 0.07, depthWrite: false, clippingPlanes: [other] });
  // the fill: diagonal lines, as on a drawing
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = '#d9b48a'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#a8794a'; g.lineWidth = 5;
  g.beginPath(); for (const d of [-64, 0, 64]) { g.moveTo(d - 8, 72); g.lineTo(d + 72, -8); } g.stroke();
  const hatch = new THREE.CanvasTexture(cv); hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping; hatch.anisotropy = 8;
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ map: hatch, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 0 }));
  const capScene = new THREE.Scene(); capScene.add(cap);
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: '#2A5FFF' })); frame.visible = false; tools.add(frame);

  // how far a part is pulled: away from the middle, and up from the bottom (never into the ground)
  const pull = p => { if (parts().length < 2) return new THREE.Vector3(); const b = getModel().box, c = p.box.getCenter(new THREE.Vector3()), m = b.getCenter(new THREE.Vector3()); return new THREE.Vector3((c.x - m.x) * apart, Math.max(0, c.y - b.min.y) * apart, (c.z - m.z) * apart); };
  // move an object by a matrix in its parent's coordinates, and remember where the model had it
  // turns: the matrix also turns. The model's own angles are kept as it wrote them: worked out again from the quaternion,
  // 150 degrees about y comes back as three other angles, and a model that counts on with rotation.y goes the wrong way
  function shift(o, t, turns) {
    moved.push([o, o.position.clone(), turns ? o.rotation.clone() : null, o.matrixAutoUpdate ? null : o.matrix.clone()]);   // some models write the matrix themselves
    if (o.matrixAutoUpdate) { o.position.applyMatrix4(t); if (turns) o.quaternion.premultiply(new THREE.Quaternion().setFromRotationMatrix(t)); } else { o.matrix.premultiply(t); o.matrixWorldNeedsUpdate = true; }
  }
  function unshift() { for (const [o, at, turn, mx] of moved.reverse()) if (mx) { o.matrix.copy(mx); o.matrixWorldNeedsUpdate = true; } else { o.position.copy(at); if (turn) o.rotation.copy(turn); } moved = []; }
  // doors and drawers first, then the parts that are pulled apart
  let home = false; const valueOf = mv => home ? mv.home : mv.value;   // home: as the model declares it, for a card picture
  function shiftAll() {
    const m = getModel(); for (const mv of m.moves) { const v = valueOf(mv); if (!v) continue; const t = motion(THREE, mv, v);
      mv.objects.forEach((o, i) => { const c = mv.via[i]; shift(o, c ? c.clone().invert().multiply(t).multiply(c) : t, mv.kind === 'hinge'); }); }
    if (!apart) return; m.root.updateMatrixWorld();
    for (const p of parts()) { const v = pull(p); for (const o of p.objects) if (o.parent) { const d = v.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.parent.matrixWorld.clone().invert())); shift(o, new THREE.Matrix4().makeTranslation(d.x, d.y, d.z)); } }
  }
  // only a door or a drawer moved: nothing else has to be put on again
  function repose() { if (!on) return dress(); unshift(); shiftAll(); getModel().root.updateMatrixWorld(); }
  // the size of each moving part when it is shut, in its parent's coordinates
  function measureMoves(m) {
    for (const mv of m.moves) { const inv = mv.objects[0].parent.matrixWorld.clone().invert(); mv.box = new THREE.Box3();
      mv.via = mv.objects.map(o => o.parent === mv.objects[0].parent ? null : inv.clone().multiply(o.parent.matrixWorld));   // from the group of another object of this part to that of the first
      for (const top of mv.objects) top.traverse(o => { if (!o.isMesh) return; const g = o.isInstancedMesh ? o : o.geometry; if (!g.boundingBox) g.computeBoundingBox(); mv.box.union(g.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))); });
      mv.hold = holdPoint(THREE, mv, mv.box); }
  }
  // from the coordinates of a moving part's parent to the screen's world, with the part at a value
  function frame3(mv, v = valueOf(mv)) { const o = mv.objects[0], p = apart ? partOf(o) : null, off = p?.objects.includes(o) ? pull(p) : new THREE.Vector3();
    return new THREE.Matrix4().makeTranslation(off.x, off.y, off.z).multiply(o.parent.matrixWorld).multiply(motion(THREE, mv, v)); }
  // where an object is in the model as it was made: every door shut, no part pulled away
  function restMatrix(o) { const mx = new THREE.Matrix4(); for (let p = o; p; p = p.parent) { const w = moved.find(x => x[0] === p); mx.premultiply(!w ? p.matrix : w[3] || new THREE.Matrix4().compose(w[1], w[2] ? new THREE.Quaternion().setFromEuler(w[2]) : p.quaternion, p.scale)); } return mx; }
  function arrange() {
    if (only && !parts().some(p => p.key === only)) only = null;   // the part is gone after a rebuild
    shiftAll(); if (!apart && !hidden.size && !only) return getModel().root.updateMatrixWorld(true);
    if (apart) for (const g of getModel().layers.get('dims')?.groups || []) if (g.visible) { gone.push(g); g.visible = false; }   // dimensions belong to the assembled model
    for (const p of parts()) {
      if (hidden.has(p.key) || (only && p.key !== only)) for (const o of p.objects) if (o.visible) { gone.push(o); o.visible = false; }
    }
    getModel().root.updateMatrixWorld(true);
  }
  // the parts are other ones now (the model's own code ran, or next: the model was built again): keep the same ones hidden
  function renew(next) {
    const m = getModel(); if (!m) return; const sets = [hidden, only ? new Set([only]) : null, kept?.hidden, kept?.only ? new Set([kept.only]) : null];
    const old = sets.some(s => s?.size) ? parts() : null; if (!next) { strip(); m.root.updateMatrixWorld(true); found.delete(m); } if (!old) return;
    const now = findParts(THREE, (next || m).root); found.set(next || m, now); const [h, o, kh, ko] = sets.map(s => s?.size ? matchParts(old, now, s) : new Set());
    hidden = h; only = [...o][0] || null; if (kept) { kept.hidden = kh; kept.only = [...ko][0] || null; }
  }
  function partOf(o) { for (; o; o = o.parent) { const p = parts().find(p => p.objects.includes(o)); if (p) return p; } return null; }
  // the size of what is on screen: an exploded model is bigger
  function box() { const b = getModel().box.clone(); if (!apart) return b; for (const p of parts()) b.union(p.box.clone().translate(pull(p))); return b; }
  function strip() { on = false;
    unshift();
    for (const o of gone) o.visible = true; gone = [];
    for (const [m, was, set] of worn) { for (const k in set) if (m[k] === set[k]) m[k] = was[k]; m.needsUpdate = true; } worn = [];   // what the model itself changed meanwhile stays
    for (const f of fills) f.removeFromParent(); fills = [];
    for (const l of lines) { l.removeFromParent(); l.geometry.dispose(); } lines = [];
  }
  const inDims = o => { for (let p = o; p; p = p.parent) if (p.name === 'dims') return true; return false; };
  // put the cut, the see-through look and the edges on the open model; again after a rebuild or a control changed it
  function dress() {
    strip(); const m = getModel(); if (!m) return;
    on = true; m.root.updateMatrixWorld(true); if (m.moves.length) { parts(); measureMoves(m); } arrange();   // sizes are taken while everything is shut
    R.localClippingEnabled = !!(m.clipping || cut); frame.visible = !!cut;
    ink.clippingPlanes = cut ? [plane] : null; if (cut) place(m);
    const seen = new Set(), meshes = [];
    m.root.traverse(o => { if ((o.isMesh || o.isLine) && !inDims(o)) meshes.push(o); });
    const matsOf = o => Array.isArray(o.material) ? o.material : [o.material];
    for (const o of meshes) {   // first decide for every mesh, then change the materials: meshes share them
      const mats = matsOf(o); o.layers.disable(CAP); o.layers.disable(GHOST);
      if (o.isLineSegments2) continue;   // a thick line: its geometry is only a template
      if (cut && o.isMesh && mats.every(x => x.visible !== false && !x.clipIntersection)) {
        o.layers.enable(GHOST);
        if (!closed.has(o.geometry)) { const c = closedBodies(o.geometry); let g = c; if (Array.isArray(c)) { g = new THREE.BufferGeometry(); g.setAttribute('position', o.geometry.attributes.position); g.setIndex(c); } closed.set(o.geometry, g); }
        const c = closed.get(o.geometry);
        if (c && !mats.some(x => x.transparent || x.clippingPlanes?.length)) {
          if (c === 'all') o.layers.enable(CAP);
          else if (!o.isInstancedMesh) { const f = new THREE.Mesh(c, back); f.layers.set(CAP); f.raycast = () => {}; f.frustumCulled = false; o.add(f); fills.push(f); }
        }
      }
      if (edges && o.isMesh && !(o.isInstancedMesh && o.count > 200) && o.geometry.attributes.position.count < 300000) outline(o);
    }
    for (const o of meshes) for (const x of matsOf(o)) { if (seen.has(x)) continue; seen.add(x); const set = {};
      if (cut && !x.clipIntersection) { set.clippingPlanes = [...(x.clippingPlanes || []), plane]; set.clipShadows = true; }   // clipShadows: the sun shines into what was cut open
      if (see && !x.transparent) { set.transparent = true; set.opacity = 0.35; set.depthWrite = false; }
      if (!Object.keys(set).length) continue;
      worn.push([x, Object.fromEntries(Object.keys(set).map(k => [k, x[k]])), set]); Object.assign(x, set); x.needsUpdate = true; }
    ground.receiveShadow = !see;   // seen through a floor, its shadow on the ground right under it shows as rings
  }
  const ink = new THREE.LineBasicMaterial({ color: '#2b2622' });
  function outline(o) {
    let eg = outlines.get(o.geometry); if (!eg) outlines.set(o.geometry, eg = new THREE.EdgesGeometry(o.geometry, 25)); const add = mx => { const l = new THREE.LineSegments(mx ? eg.clone().applyMatrix4(mx) : eg, ink); l.raycast = () => {}; o.add(l); lines.push(l); };
    if (o.isInstancedMesh) { const mx = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mx); add(mx); } } else add();
  }
  function place(m) {
    // a hair past the position: models often have parts that end exactly on a round number, and a cut on their faces would flicker
    const hair = long(m) * 1e-4, at = cut.at + (cut.flip ? -hair : hair);
    const n = new THREE.Vector3(); n[cut.axis] = cut.flip ? 1 : -1; plane.set(n, cut.flip ? -at : at); other.copy(plane).negate();
    const bx = box(), c = bx.getCenter(new THREE.Vector3()), s = bx.getSize(new THREE.Vector3()); c[cut.axis] = at;
    const [w, h] = { x: [s.z, s.y], y: [s.x, s.z], z: [s.x, s.y] }[cut.axis], big = Math.max(s.x, s.y, s.z);
    for (const o of [cap, frame]) { o.position.copy(c); o.rotation.set(cut.axis === 'y' ? -Math.PI / 2 : 0, cut.axis === 'x' ? Math.PI / 2 : 0, 0); }
    cap.scale.set(big * 6, big * 6, 1); frame.scale.set(w * 1.08, h * 1.08, 1); hatch.repeat.set(270, 270);   // the cap is large: a control may lift a part out of the model's box
  }
  // after the normal picture: count per pixel how many closed bodies the cut goes through, fill those pixels, add the ghost.
  // Layers choose the meshes, so nothing in the scene has to be hidden for it.
  function after() {
    if (!cut || !getModel()) return;
    const was = { mask: cam.layers.mask, bg: scene.background, auto: R.autoClear, shadow: R.shadowMap.autoUpdate };
    scene.background = null; R.autoClear = false; R.shadowMap.autoUpdate = false;
    try {
      cam.layers.set(CAP); for (const x of [back, front]) { scene.overrideMaterial = x; R.render(scene, cam); }
      scene.overrideMaterial = null; cam.layers.set(0); R.render(capScene, cam);
      if (ghostOn) { cam.layers.set(GHOST); scene.overrideMaterial = ghost; R.render(scene, cam); }
    } finally { scene.overrideMaterial = null; cam.layers.mask = was.mask; scene.background = was.bg; R.autoClear = was.auto; R.shadowMap.autoUpdate = was.shadow; }
  }
  // the filled face under a ray: { point, object, … } like a raycast hit, or null. The ray enters a body where it crosses the
  // cut if, from there on, it meets that body from the inside first
  const inside = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), probe = new THREE.Raycaster(), bx = new THREE.Box3();
  function capHit(ray) {
    if (!cut || ray.direction.dot(plane.normal) <= 0) return null; const q = ray.intersectPlane(plane, new THREE.Vector3()); if (!q) return null;
    probe.set(q, ray.direction); const filled = []; getModel().root.traverseVisible(o => { if (o.isMesh && (o.layers.mask & (1 << CAP)) && !fills.includes(o)) filled.push(o); }); for (const f of fills) { let on = true; for (let p = f.parent; p; p = p.parent) on &&= p.visible; if (on) filled.push(f.parent); }
    for (const o of filled) {
      if (!bx.setFromObject(o).containsPoint(q)) continue;
      const was = o.material, hits = []; o.material = inside; try { o.raycast(probe, hits); } finally { o.material = was; }
      const first = new Map(); for (const h of hits.sort((a, b) => a.distance - b.distance)) if (!first.has(h.instanceId)) first.set(h.instanceId, h);
      for (const h of first.values()) if (h.face && h.face.normal.clone().transformDirection(o.matrixWorld).dot(ray.direction) > 0) return { ...h, point: q, distance: q.distanceTo(ray.origin), cap: true };
    }
    return null;
  }
  const range = axis => { const b = getModel() && box(); return b ? [b.min[axis], b.max[axis]] : [0, 1]; }, long = m => m.box.getSize(new THREE.Vector3()).length();
  return {
    dress, strip, after, range, box, capHit, plane, renew, repose, frame: frame3, partOf,
    opened: mv => valueOf(mv) > mv.max / 2,
    // the model with its doors as they stand now, for the camera
    reach() { const b = box(); for (const mv of getModel().moves) if (mv.value) b.union(mv.box.clone().applyMatrix4(frame3(mv))); return b; },
    rest(o) { return moved.length ? restMatrix(o) : null; },   // null: nothing was moved, everything is where the model has it
    // for layers that are switched while something is taken off the screen
    around(fn) { if (!on || !(apart || gone.length)) return fn(); strip(); try { fn(); } finally { dress(); } },
    get pose() { return { cut: cut && { ...cut }, apart, hidden: new Set(hidden), only, moves: new Map(getModel()?.moves.map(mv => [mv.key, mv.value])) }; }, get kept() { return kept; }, keep(on) { kept = on ? this.pose : null; },
    setPose(p) { apart = p.apart; hidden = new Set(p.hidden); only = p.only; cut = p.cut && { ...p.cut }; for (const mv of getModel().moves) if (p.moves.has(mv.key)) mv.value = between(mv, p.moves.get(mv.key)); dress(); }, get single() { return parts().length < 2; },
    get cut() { return cut && { ...cut }; }, get see() { return see; }, get edges() { return edges; },
    // null: no cut. Missing values keep what they were; the cut stays inside the model, a little off its ends (on the ground it would flicker)
    setCut(c) {
      if (c && getModel()) { const axis = AXES.includes(c.axis) ? c.axis : cut?.axis || 'y', [a, b] = range(axis), keep = Math.min(long(getModel()) * 1e-3, (b - a) / 4), at = c.at ?? (cut?.axis === axis ? cut.at : (a + b) / 2);
        const next = { axis, at: Math.min(b - keep, Math.max(a + keep, at)), flip: c.flip ?? cut?.flip ?? false }, moved = cut?.axis === axis && cut.flip === next.flip; cut = next;
        if (moved) return place(getModel());   // only the position changed: the materials share this plane
      } else cut = null;
      dress();
    },
    // run something (a card picture) with the model as its model.js made it
    bare(fn) { if (!(cut || see || edges || apart || hidden.size || only || getModel().moves.some(mv => mv.value !== mv.home))) return fn(); const was = [cut, see, edges, apart, hidden, only];
      [cut, see, edges, apart, hidden, only] = [null, false, false, 0, new Set(), null]; home = true; dress(); try { return fn(); } finally { home = false; [cut, see, edges, apart, hidden, only] = was; dress(); } },
    get apart() { return apart; }, get hiding() { return hidden.size > 0 || !!only; }, get only() { return only; },
    setApart(a) { if (!apart && a) renew(); apart = Math.min(1, Math.max(0, a)); if (cut) this.setCut({}); dress(); },
    pulled(p) { return p && apart ? pull(p) : new THREE.Vector3(); },
    hide(keys) { keys.forEach(k => hidden.add(k)); dress(); }, isolate(key) { only = key; dress(); }, showAll() { hidden = new Set(); only = null; dress(); },
    get ghost() { return ghostOn; }, setGhost(on) { ghostOn = on; localStorage.setItem('cutghost', on ? '1' : '0'); }, setSee(on) { see = on; dress(); }, setEdges(on) { edges = on; dress(); },
  };
}
