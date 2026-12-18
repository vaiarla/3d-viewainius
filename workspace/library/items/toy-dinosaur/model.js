// A soft toy dinosaur: long neck, round body, big eyes, a smile, spots and a row of rounded spikes. Generic, drawn from scratch. Units: metres.
// The body is one fused skin: rounded parts are blended into each other and a single surface is wrapped around them.
export default async function build({ THREE, kit, layer, label, dim, view, info, choice }) {
  const { M, tex } = kit;
  const mm = v => v / 1000;

  // ---- the shape, in mm, seen from the side with the head to the left (-x) ----
  const ball = (c, r) => p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r;
  const egg = (c, r) => p => (Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]) - 1) * Math.min(...r);
  const limb = (a, ra, b, rb) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];   // a rounded cone from a to b
    return p => { const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / dd));
      return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t) - (ra + (rb - ra) * t); }; };
  const parts = [
    egg([10, 100, 0], [80, 58, 56]),                                  // body
    limb([-48, 118, 0], 37, [-80, 214, 0], 24),                       // neck
    ball([-90, 240, 0], 37),                                          // head
    egg([-126, 228, 0], [31, 24, 28]),                                // muzzle
    limb([64, 92, 0], 38, [126, 80, 0], 20), limb([126, 80, 0], 20, [168, 96, 0], 12), limb([168, 96, 0], 12, [188, 128, 0], 7),   // tail, curling up
  ];
  const FEET = [[-38, 41], [52, 42]];                                 // [x, z]: far enough apart that left and right legs stay separate
  for (const [x, z] of FEET) for (const s of [1, -1]) {
    parts.push(limb([x, 78, s * z * 0.85], 23, [x, 24, s * z], 20));  // leg
    parts.push(egg([x - 5, 13, s * z], [29, 16, 22]));                // foot
  }
  const K = 16;                                                       // how softly the parts melt into each other
  const field = p => { let d = 1e9; for (const f of parts) { const v = f(p), h = Math.max(K - Math.abs(d - v), 0) / K; d = Math.min(d, v) - h * h * K / 4; } return Math.max(d, -p[1]); };   // flat soles at y = 0

  // ---- wrap one surface around the shape ----
  const STEP = 3.5, LO = [-172, -7, -74], n = [108, 84, 43];
  const at = (i, j, k) => (k * (n[1] + 1) + j) * (n[0] + 1) + i, cell = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const val = new Float32Array((n[0] + 1) * (n[1] + 1) * (n[2] + 1));
  for (let k = 0; k <= n[2]; k++) for (let j = 0; j <= n[1]; j++) for (let i = 0; i <= n[0]; i++) val[at(i, j, k)] = field([LO[0] + i * STEP, LO[1] + j * STEP, LO[2] + k * STEP]);
  const vert = new Int32Array(n[0] * n[1] * n[2]).fill(-1), pos = [], idx = [];
  const CORN = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    const v = CORN.map(c => val[at(i + c[0], j + c[1], k + c[2])]); let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of EDGE) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += CORN[a][0] + (CORN[b][0] - CORN[a][0]) * t; sy += CORN[a][1] + (CORN[b][1] - CORN[a][1]) * t; sz += CORN[a][2] + (CORN[b][2] - CORN[a][2]) * t; m++; }
    if (!m) continue;
    const x = LO[0] + (i + sx / m) * STEP, y = LO[1] + (j + sy / m) * STEP, z = LO[2] + (k + sz / m) * STEP;
    vert[cell(i, j, k)] = pos.length / 3; pos.push(mm(x), mm(y), mm(z));
  }
  const quad = (a, b, c, d, flip) => { if (flip) idx.push(a, d, c, a, c, b); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) {
    const v0 = val[at(i, j, k)] < 0;
    if (v0 !== (val[at(i + 1, j, k)] < 0)) quad(vert[cell(i, j - 1, k - 1)], vert[cell(i, j, k - 1)], vert[cell(i, j, k)], vert[cell(i, j - 1, k)], !v0);
    if (v0 !== (val[at(i, j + 1, k)] < 0)) quad(vert[cell(i - 1, j, k - 1)], vert[cell(i, j, k - 1)], vert[cell(i, j, k)], vert[cell(i - 1, j, k)], v0);
    if (v0 !== (val[at(i, j, k + 1)] < 0)) quad(vert[cell(i - 1, j - 1, k)], vert[cell(i, j - 1, k)], vert[cell(i, j, k)], vert[cell(i - 1, j, k)], !v0);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals(); geo.computeBoundingBox();
  const bb = geo.boundingBox, g = layer('toy', 'Dinosaur'), root = new THREE.Group();
  root.position.set(-(bb.min.x + bb.max.x) / 2, 0, -bb.max.z); g.add(root);          // origin: centre of the front bottom edge

  // colours are painted onto the skin itself: a lighter belly and darker spots on the back
  const SPOTS = [[-8, 138, 15], [26, 146, 12], [56, 132, 11], [18, 120, 8], [-30, 122, 9], [84, 112, 8]];   // [x, y, size] in mm, on both sides
  const colour = new Float32Array(pos.length), nrm = geo.attributes.normal, mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  const paint = (base, belly, spot) => { const [B, L, S] = [base, belly, spot].map(c => new THREE.Color(c));
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3] * 1000, y = pos[i * 3 + 1] * 1000, z = pos[i * 3 + 2] * 1000;
      const under = y > 34 ? (-nrm.getY(i) - 0.3) / 0.12 : 0;                                   // the underside, not the feet
      let dark = 0; if (Math.abs(z) > 12) for (const [cx, cy, r] of SPOTS) dark = Math.max(dark, (r - Math.hypot(x - cx, (y - cy) * 1.15)) / 3);
      for (const [k, ch] of [[0, 'r'], [1, 'g'], [2, 'b']]) colour[i * 3 + k] = mix(mix(B[ch], L[ch], under), S[ch], dark);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); };
  const skin = M('#ffffff', { roughness: 0.8, vertexColors: true }), accent = M('#f2b01e', { roughness: 0.75 }), black = M('#141414', { roughness: 0.2 }), white = M('#ffffff', { roughness: 0.3 });
  const add = (geom, mat) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  add(geo, skin);

  // ---- things that sit on the skin: found by walking towards the body until the surface is reached ----
  const surface = (from, dir) => { const p = [...from]; for (let i = 0; i < 400 && field(p) > 0; i++) { p[0] += dir[0]; p[1] += dir[1]; p[2] += dir[2]; } return p; };
  const normal = p => { const e = 1, n = [0, 1, 2].map(a => { const q = [...p], r = [...p]; q[a] += e; r[a] -= e; return field(q) - field(r); }), l = Math.hypot(...n); return n.map(v => v / l); };
  const dot = (p, r, mat, s = [1, 1, 1]) => { const m = add(new THREE.SphereGeometry(mm(r), 20, 14), mat); m.position.set(mm(p[0]), mm(p[1]), mm(p[2])); m.scale.set(...s); return m; };
  const HEAD = [-90, 240, 0], unit = v => { const l = Math.hypot(...v); return v.map(c => c / l); };
  for (const s of [1, -1]) {
    // eyes: a white eyeball set into the head, a dark pupil looking forward, and a small highlight
    const d = unit([-0.62, 0.28, s * 0.73]), P = surface(HEAD.map((c, a) => c + d[a] * 90), d.map(c => -c));
    const C = P.map((c, a) => c - d[a] * 6.5), look = unit([d[0] - 0.35, d[1] - 0.05, d[2]]);
    dot(C, 11, white); dot(C.map((c, a) => c + look[a] * 5.2), 7.2, black);
    dot([C[0] + look[0] * 11.6 - 1, C[1] + look[1] * 11.6 + 3, C[2] + look[2] * 11.6 - s * 1.5], 1.9, white);
    dot(surface([-146, 236, s * 60], [0, 0, -s]), 2.4, black);                       // nostrils
  }
  // one smile, running around the front of the muzzle from cheek to cheek and turning up at the corners
  const smile = []; for (let a = -112; a <= 112; a += 7) { const r = a * Math.PI / 180, t = Math.abs(a) / 112, dir = [-Math.cos(r), 0, Math.sin(r)], c = [-116, 215 + t * t * 12, 0];
    const q = surface(c.map((v, k) => v + dir[k] * 90), dir.map(v => -v)); smile.push(new THREE.Vector3(mm(q[0] + dir[0] * 0.6), mm(q[1]), mm(q[2] + dir[2] * 0.6))); }
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(smile), 64, mm(1.3), 6), black);
  const bump = p => { const nn = normal(p); dot([p[0] + nn[0] * 2, p[1] + nn[1] * 2, 0], 11, accent, [1, 1, 0.45]); };
  for (let y = 250; y >= 150; y -= 17) bump(surface([60, y, 0], [-1, 0, 0]));          // rounded spikes down the back of the neck
  for (let x = -28; x <= 96; x += 18) bump(surface([x, 280, 0], [0, -1, 0]));          // and along the back
  for (const [x, z] of FEET) for (const s of [1, -1]) for (const dz of [-16, 0, 16])   // three toes on each foot
    dot(surface([x - 70, 7, s * z + dz], [1, 0, 0]), 6, accent, [0.7, 0.9, 1]);

  const L = Math.round((bb.max.x - bb.min.x) * 1000), half = (bb.max.x - bb.min.x) / 2;
  dim([-half, 0, 0.02], [half, 0, 0.02], String(L));
  label('Toy dinosaur', [0, bb.max.y + 0.04, 0], { style: 'sm' });
  const LOOKS = { orange: ['#e8820c', '#f7c873', '#c9560a', '#f2b01e'], blue: ['#2f9fd0', '#a8dc8c', '#2b5fc0', '#f5b83a'], green: ['#34a56e', '#a9dd9a', '#237a50', '#f1cc1f'], pink: ['#ec7ea8', '#f9cfe0', '#c93c7e', '#f5b83a'] };
  choice('colour', 'Colour', [['orange', 'Orange'], ['blue', 'Blue'], ['green', 'Green'], ['pink', 'Pink']], 'orange', v => { const [a, b, c, d] = LOOKS[v]; paint(a, b, c); accent.color.set(d); });
  paint(...LOOKS.orange.slice(0, 3));
  view('iso', 'Front angle', [-0.36, 0.28, 0.55], [0, 0.14, -0.065]);
  view('side', 'Side', [0, 0.15, 0.8], [0, 0.15, -0.065]);
  view('face', 'Face', [-0.42, 0.3, 0.22], [-0.1, 0.23, -0.065]);
  view('front', 'Front', [-0.6, 0.15, -0.066], [0, 0.14, -0.066]);
  view('back', 'Back angle', [0.4, 0.3, -0.55], [0, 0.12, -0.065]);
  info({ title: 'Toy dinosaur', legend: [['#e8820c', 'Soft body with spots'], ['#f7c873', 'Belly'], ['#f2b01e', 'Spikes and toes']],
    stats: [[L + ' mm', 'Length'], [Math.round(bb.max.y * 1000) + ' mm', 'Height'], [Math.round((bb.max.z - bb.min.z) * 1000) + ' mm', 'Width']] });
}
