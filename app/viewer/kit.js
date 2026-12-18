// Geometry helpers shared by every model. Same helpers as the original hand-written model pages,
// changed only so each one takes the group to add to as its last argument.
// Units: metres. Axes: x across, y up, z towards the viewer (front faces +z).
export function makeKit(THREE) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // standard material: colour + overrides
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .7, metalness: .05, envMapIntensity: .4 }, o));
  // canvas texture: draw(ctx2d, w, h)
  const tex = (w, h, draw, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  // box by size and centre
  function box(w, h, d, mat, x, y, z, g, sh = true) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = sh; m.receiveShadow = true; g.add(m); return m; }
  // box by two corners
  function bb(x0, y0, z0, x1, y1, z1, mat, g, sh = true) { return box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, g, sh); }
  // straight pipe from a to b
  function pipe(a, b, r, mat, g, rs = 14) { const A = V(...a), B = V(...b), d = B.clone().sub(A), L = d.length(); if (L < 1e-4) return;
    const geo = new THREE.CylinderGeometry(r, r, L, rs, 1, !!mat.map); if (mat.map) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L); }
    const m = new THREE.Mesh(geo, mat); m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); m.castShadow = true; g.add(m); return m; }
  // pipe run through points with bent corners (bend radius R0)
  function run(pts, r, mat, g, rs = 14, R0) { const p = pts.map(q => V(...q)); let s = p[0];
    for (let i = 1; i < p.length - 1; i++) { const d1 = p[i].clone().sub(p[i - 1]), d2 = p[i + 1].clone().sub(p[i]), l1 = d1.length(), l2 = d2.length(); d1.normalize(); d2.normalize();
      const Rb = Math.min(R0 || r * 1.8, l1 * .45, l2 * .45), A = p[i].clone().addScaledVector(d1, -Rb), B = p[i].clone().addScaledVector(d2, Rb); pipe(s.toArray(), A.toArray(), r, mat, g, rs);
      const c = new THREE.QuadraticBezierCurve3(A, p[i], B), geo = new THREE.TubeGeometry(c, 8, r, rs, false);
      if (mat.map) { const uv = geo.attributes.uv, L = c.getLength(); for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k) * L); }
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); s = B; }
    pipe(s.toArray(), p[p.length - 1].toArray(), r, mat, g, rs); }
  const AX = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
  // cylinder along an axis ('x' | 'y' | 'z')
  function disc(p, ax, r, len, mat, g, rs = 20) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, rs), mat); m.position.set(...p); m.rotation.set(...AX[ax]); m.castShadow = true; g.add(m); return m; }
  function dome(x, y, z, r, mat, g, sy = 0.55) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat); m.position.set(x, y, z); m.scale.y = sy; m.castShadow = true; g.add(m); return m; }
  // flat textured panel (w x h) facing +z, rotated by ry
  function face(w, h, map, x, y, z, ry, g, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M('#fff', Object.assign({ roughness: .55, metalness: .2, envMapIntensity: .5, map }, o))); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m); return m; }
  // merge all meshes in g that share a material into one mesh (much faster for big repeated models)
  function bake(g) { g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), by = new Map(), rm = [];
    g.traverse(o => { if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return; const ge = o.geometry; if (!ge.attributes.uv || !ge.attributes.normal) return;
      const k = o.material.uuid + (o.castShadow ? 1 : 0); let e = by.get(k); if (!e) by.set(k, e = { m: o.material, c: o.castShadow, l: [], s: [] });
      const c = ge.index ? ge.toNonIndexed() : ge.clone(); c.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      Object.keys(c.attributes).forEach(n => { if (n !== 'position' && n !== 'normal' && n !== 'uv') c.deleteAttribute(n); }); c.clearGroups(); e.l.push(c); e.s.push(o.userData.src || null); rm.push(o); });
    rm.forEach(o => { o.parent.remove(o); o.geometry.dispose(); });
    // keep where each part was made (triangle ranges -> model.js line), so selection still works after merging
    by.forEach(e => { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(e.l), e.m); m.castShadow = e.c; m.receiveShadow = true;
      let t = 0; m.userData.srcRanges = e.l.map((c, i) => { const r = [t, e.s[i]]; t += c.attributes.position.count / 3; return r; }); g.add(m); }); }
  return { V, M, tex, box, bb, pipe, run, disc, dome, face, bake };
}
