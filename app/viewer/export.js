// The open model as a GLB file, for programs outside the app (Blender, other 3D tools). It leaves out what only helps on
// screen: labels, lines, dimensions and flat plans. What is hidden stays out; doors and drawers stay as they are now.
const shownIn = (o, root) => { for (let p = o; p; p = p.parent) { if (!p.visible || p.name === 'dims' || p.userData.underlay) return false; if (p === root) return true; } return true; };

// a plain copy: one mesh per part in the model's own coordinates. The open model is not changed.
export function plainCopy(THREE, root) {
  root.updateMatrixWorld(true);
  const out = new THREE.Group(), back = root.matrixWorld.clone().invert(), mats = new Map(), geos = new Map(), left = new Set(); out.name = root.name || 'model';
  // the app shows hex colours as written (three.js), a GLB file wants linear light. What came from a GLB file is linear already.
  const material = (m, file, tint) => {
    const key = `${m.uuid} ${file} ${tint ? tint.getHexString() : ''}`; if (mats.has(key)) return mats.get(key);
    const c = m.clone(); if (tint && c.color) c.color.multiply(tint);
    if (!file) { c.color?.convertSRGBToLinear(); c.emissive?.convertSRGBToLinear(); }
    mats.set(key, c); return c;
  };
  const geometry = (g, file) => { if (file || !g.attributes.color) return g; if (geos.has(g)) return geos.get(g);
    const c = g.clone(), a = c.attributes.color, x = new THREE.Color(); for (let i = 0; i < a.count; i++) { x.fromBufferAttribute(a, i).convertSRGBToLinear(); a.setXYZ(i, x.r, x.g, x.b); }
    geos.set(g, c); return c; };
  const drawable = m => m && !m.isShaderMaterial && m.visible !== false;
  root.traverse(o => {
    if (!o.isMesh || o.isLineSegments2 || !o.layers.isEnabled(0) || !shownIn(o, root)) return;
    const list = Array.isArray(o.material) ? o.material : [o.material]; if (!list.every(drawable)) { if (list.some(m => m?.isShaderMaterial)) left.add(o.name || 'a part with a shader of its own'); return; }
    const file = !!o.userData.fromFile, add = (mx, tint) => {
      const ms = list.map(m => material(m, file, tint)), c = new THREE.Mesh(geometry(o.geometry, file), Array.isArray(o.material) ? ms : ms[0]);
      c.name = o.name || o.parent?.name || 'part'; c.matrixAutoUpdate = false; c.matrix.copy(back).multiply(o.matrixWorld); if (mx) c.matrix.multiply(mx); out.add(c); };
    if (!o.isInstancedMesh) return add();
    for (let i = 0; i < o.count; i++) {   // one mesh each: Blender and others do not read instances
      const mx = new THREE.Matrix4(), tint = o.instanceColor ? new THREE.Color() : null; o.getMatrixAt(i, mx); if (tint) o.getColorAt(i, tint); add(mx, tint); }
  });
  return { copy: out, left: [...left] };
}

// → { blob, meshes, left }: left names what a GLB file cannot hold
export async function modelGLB(THREE, root) {
  const { copy, left } = plainCopy(THREE, root);
  if (!copy.children.length) throw new Error('the model shows no solid parts to save');
  const data = await new THREE.GLTFExporter().parseAsync(copy, { binary: true });
  return { blob: new Blob([data], { type: 'model/gltf-binary' }), meshes: copy.children.length, left };
}
