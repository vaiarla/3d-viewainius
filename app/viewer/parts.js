// Which meshes belong together as one part, for Explode, Hide and Isolate. A model is often built from loose boxes
// (a chair is a seat, a back and four legs), so: a placed library item is one part, an imported file is one part, a door or drawer is one part, and
// meshes made by the same line of model.js (helpers it calls don't count) that touch each other are one part.
export function findParts(THREE, root) {
  const singles = [], whole = new Map(), doors = new Map(), box = o => new THREE.Box3().setFromObject(o); root.updateMatrixWorld(true);
  (function walk(o, src) {
    if (o.name === 'dims' || o.userData.isLabel || o.userData.underlay) return;   // a plan stays on the ground
    if (o !== root && (o.userData.item || o.userData.file)) { whole.set(o, { objects: [o], key: o.userData.item || o.userData.file }); return; }
    if (o !== root && o.userData.move) { const k = 'move:' + o.userData.move; let p = doors.get(k); if (!p) doors.set(k, p = { objects: [], key: k }); p.objects.push(o); whole.set(o, p); return; }   // a door with its handle
    if (o.isMesh || o.isLine || o.isPoints) { singles.push({ o, src: (o.userData.src || src || '').replace(/ \(via line.*/, '') }); return; }   // what hangs on a mesh moves with it
    for (const c of o.children) walk(c, o.userData.src || src);
  })(root, '');
  let parts = [...new Set(whole.values())];
  // the model is nothing but one imported file: take that apart instead
  if (parts.length === 1 && !singles.length && parts[0].objects[0].userData.file) {
    const one = parts[0], top = one.objects[0], inside = [], doors = new Map();
    (function take(o) {
      const k = o !== top && o.userData.move;
      if (k) { let p = doors.get(k); if (!p) { doors.set(k, p = { objects: [], key: 'move:' + k }); inside.push(p); } p.objects.push(o); }
      else if (o.isMesh) inside.push({ objects: [o], key: o.name || one.key });
      else o.children.forEach(take);
    })(top);
    if (inside.length > 1) parts = inside; }
  const bySrc = new Map(); for (const s of singles) { if (!bySrc.has(s.src)) bySrc.set(s.src, []); bySrc.get(s.src).push(s.o); }
  for (const [src, list] of bySrc) for (const objects of touching(list, box)) parts.push({ objects, key: src });
  const seen = new Map();
  for (const p of parts) { p.box = new THREE.Box3(); p.objects.forEach(o => p.box.union(box(o))); const n = seen.get(p.key) || 0; seen.set(p.key, n + 1); p.key += '#' + n;
    p.pieces = p.objects.reduce((n, o) => n + (whole.has(o) ? 1 : o.userData.srcRanges?.length || (o.isInstancedMesh ? o.count : 1)), 0); p.merged = p.pieces > p.objects.length; }   // merged: drawn as one mesh (kit.bake, instances), so a click finds a smaller piece than Hide can take away   // the key finds the part again after a rebuild
  return parts.filter(p => !p.box.isEmpty());
}
// the same parts in a model that was built again: their keys hold line numbers, and an edit moves the lines. Found by the
// object itself, else by place and size, else by order when nothing was added or removed. What cannot be found is left out.
export function matchParts(old, next, keys) {
  const family = p => p.key.replace(/(:\d+)*#\d+$/, ''), out = new Set();
  const close = (a, b) => { const e = a.min.distanceTo(a.max) * 1e-4 + 1e-6; return a.min.distanceTo(b.min) < e && a.max.distanceTo(b.max) < e; };
  for (const key of keys) { const o = old.find(p => p.key === key); if (!o) continue;
    const kin = next.filter(p => family(p) === family(o)), were = old.filter(p => family(p) === family(o));
    const p = next.find(p => p.objects[0] === o.objects[0]) || kin.find(p => !out.has(p.key) && p.objects.length === o.objects.length && close(p.box, o.box)) || (kin.length === were.length ? kin[were.indexOf(o)] : null);
    if (p) out.add(p.key); }
  return out;
}

// groups of objects whose boxes touch (a small gap is allowed)
function touching(list, box) {
  if (list.length > 600) return list.map(o => [o]);   // too many to compare each with each
  const b = list.map(box), up = list.map((_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const gap = b.map(x => x.isEmpty() ? 0 : Math.hypot(x.max.x - x.min.x, x.max.y - x.min.y, x.max.z - x.min.z) * 0.01);
  for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { const g = Math.min(gap[i], gap[j]) + 1e-6;
    if (['x', 'y', 'z'].every(a => b[i].min[a] - g <= b[j].max[a] && b[j].min[a] - g <= b[i].max[a])) up[top(i)] = top(j); }
  const out = new Map(); list.forEach((o, i) => { const t = top(i); if (!out.has(t)) out.set(t, []); out.get(t).push(o); }); return [...out.values()];
}
