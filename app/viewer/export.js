// The open model as a GLB file, for programs outside the app (Blender, other 3D tools). It leaves out what only helps on
// screen: labels, lines, dimensions and flat plans. What is hidden stays out; doors and drawers stay as they are now.
// Colours are written with the numbers the app draws with, so that the file looks like the preview.
const shownIn = (o, root) => { for (let p = o; p; p = p.parent) { if (!p.visible || p.name === 'dims' || p.userData.underlay) return false; if (p === root) return true; } return true; };
const hasImage = t => { const i = t.image; return !!i && !t.isCompressedTexture && (i.naturalWidth ?? i.width ?? 0) > 0; };

// a plain copy: one mesh per part in the model's own coordinates. The open model is not changed. left: what a GLB cannot hold
export function plainCopy(THREE, root) {
  root.updateMatrixWorld(true);
  const out = new THREE.Group(), back = root.matrixWorld.clone().invert(), mats = new Map(), left = new Set(); out.name = root.name || 'model';
  const material = (m, tint) => {
    const key = `${m.uuid} ${tint ? tint.getHexString() : ''}`; if (mats.has(key)) return mats.get(key);
    let c = m.clone(); if (!c.color) { left.add(`the look of ${m.name || m.type} (grey in the file)`); c = new THREE.MeshStandardMaterial({ color: 0x999999, side: m.side }); }
    if (tint) c.color.multiply(tint);
    for (const k in c) if (c[k]?.isTexture && !hasImage(c[k])) { c[k] = null; left.add(`a picture on ${m.name || 'a material'} that is not loaded`); }
    mats.set(key, c); return c;
  };
  const drawn = m => !!m && m.visible !== false && m.colorWrite !== false && !m.isShaderMaterial;   // colorWrite off: an unseen helper that only throws a shadow
  // the same corners, without what the app does not draw: unused vertex colours, faces of a material that is left out
  const geometry = (o, list) => {
    const g = o.geometry, posed = o.isSkinnedMesh || o.morphTargetInfluences?.some(v => v), paint = g.attributes.color && !list.some(m => drawn(m) && m.vertexColors), some = Array.isArray(o.material) && !list.every(drawn);
    if (!posed && !paint && !some) return g;
    const c = new THREE.BufferGeometry(); c.setIndex(g.index); for (const k in g.attributes) if (!(k === 'color' && paint) && !/^skin/.test(k)) c.setAttribute(k, g.attributes[k]);
    for (const p of g.groups) if (!some || drawn(list[p.materialIndex])) c.addGroup(p.start, p.count, p.materialIndex);
    if (posed) { const n = g.attributes.position.count, at = new Float32Array(n * 3), v = new THREE.Vector3(); for (let i = 0; i < n; i++) o.getVertexPosition(i, v).toArray(at, i * 3);   // a figure in its pose
      c.setAttribute('position', new THREE.BufferAttribute(at, 3)); c.deleteAttribute('tangent'); c.computeVertexNormals(); }
    return c;
  };
  root.traverse(o => {
    if (!o.isMesh || o.isLineSegments2 || !o.layers.isEnabled(0) || !shownIn(o, root)) return;
    const many = Array.isArray(o.material), list = many ? o.material : [o.material], name = o.name || o.parent?.name || 'part';
    if (list.some(m => m?.isShaderMaterial && m.visible !== false)) left.add(`${name} (it has a shader of its own)`);
    if (!list.some(drawn)) return;
    const geo = geometry(o, list), add = (mx, tint) => {
      const ms = list.map(m => material(drawn(m) ? m : list.find(drawn), tint)), c = new THREE.Mesh(geo, many ? ms : ms[0]);
      c.name = name; c.matrixAutoUpdate = false; c.matrix.copy(back).multiply(o.matrixWorld); if (mx) c.matrix.multiply(mx); out.add(c); };
    if (!o.isInstancedMesh) return add();
    for (let i = 0; i < o.count; i++) {   // one mesh each: Blender and others do not read instances
      const mx = new THREE.Matrix4(), tint = o.instanceColor ? new THREE.Color() : null; o.getMatrixAt(i, mx); if (tint) o.getColorAt(i, tint); add(mx, tint); }
  });
  return { copy: out, left: [...left] };
}

// → { blob, meshes, left }
export async function modelGLB(THREE, root) {
  const { copy, left } = plainCopy(THREE, root);
  if (!copy.children.length) throw new Error('the model shows no solid parts to save');
  const data = await new THREE.GLTFExporter().parseAsync(copy, { binary: true });
  return { blob: new Blob([data], { type: 'model/gltf-binary' }), meshes: copy.children.length, left };
}
