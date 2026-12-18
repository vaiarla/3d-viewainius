// Generic ventilated, cross-drilled brake disc with a four-piston fixed caliper.
// Not a model of any product: sizes are typical for a 330 mm front brake (see item.json). Units: metres.
export default async function build({ THREE, kit, layer, label, dim, view, info, choice, toggle, onFrame }) {
  const { M, disc, pipe, run } = kit;
  const mm = v => v / 1000, rad = d => d * Math.PI / 180;

  // ---- sizes (mm) ----
  const R = 165, TH = 32, PLATE = 11;             // disc radius, total thickness, thickness of each friction plate
  const BAND_IN = 105;                            // inner radius of the friction band
  const HAT_R = 86, HAT_FACE = 36, BORE = 33;     // hat radius, mounting face above the disc mid-plane, centre bore radius
  const C_IN = 118, C_OUT = 194, C_LEN = 242;     // caliper: inner and outer radius, overall length
  const C_W = 66, GAP = 32;                       // caliper: outer face of each half and where each half begins, from the disc mid-plane
  const FRONT = 79;                               // front-most point (the piston housings on the outboard half)

  const iron = M('#8b8e91', { roughness: 0.42, metalness: 0.85 }), ironDark = M('#55585b', { roughness: 0.6, metalness: 0.7 });
  const hole = M('#141516', { roughness: 0.9 }), steel = M('#c9ccd0', { roughness: 0.3, metalness: 0.9 });
  const paint = M('#a50f15', { roughness: 0.35, metalness: 0.25 }), padPlate = M('#2b2c2e', { roughness: 0.7, metalness: 0.5 }), padMat = M('#4a4238', { roughness: 0.95 });

  // everything is built around the disc centre, then moved so the item's origin is the centre of its front bottom edge
  const centre = [0, mm(R), -mm(FRONT)];
  const group = parent => { const g = new THREE.Group(); g.position.set(...centre); parent.add(g); return g; };
  const add = (geo, mat, g) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; };

  // a ring turned about the disc axis: radii r0..r1, from z0 to z1
  const ring = (r0, r1, z0, z1, mat, g) => {
    const p = [[r0, z0], [r1, z0], [r1, z1], [r0, z1], [r0, z0]].map(([r, z]) => new THREE.Vector2(mm(r), mm(z)));
    const geo = new THREE.LatheGeometry(p, 96).toNonIndexed(); geo.rotateX(Math.PI / 2); geo.computeVertexNormals();
    return add(geo, mat, g);
  };
  // a flat ring with real holes through it: radii r0..r1, from z0 to z1, holes as [radius from centre, angle, hole radius]
  const plate = (r0, r1, z0, z1, holes, mat, g) => {
    const circle = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => new THREE.Vector2(cx + mm(r) * Math.cos(i / n * 2 * Math.PI), cy + mm(r) * Math.sin(i / n * 2 * Math.PI)));
    const s = new THREE.Shape(circle(0, 0, r1, 160)); s.holes.push(new THREE.Path(circle(0, 0, r0, 96)));
    for (const [r, a, hr] of holes) { const [x, y] = polar(r, a); s.holes.push(new THREE.Path(circle(x, y, hr, 14))); }
    const m = add(new THREE.ExtrudeGeometry(s, { depth: mm(z1 - z0), bevelEnabled: false }), mat, g); m.position.z = mm(z0); return m;
  };
  // a curved block: part of a ring between two angles (degrees, 90 = top), from z0 to z1, with softened edges
  const arc = (r0, r1, a0, a1, z0, z1, mat, g, bev = 2.5) => {
    const s = new THREE.Shape(); s.absarc(0, 0, mm(r1 - bev), rad(a0), rad(a1), false); s.absarc(0, 0, mm(r0 + bev), rad(a1), rad(a0), true); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: mm(z1 - z0 - 2 * bev), bevelEnabled: bev > 0, bevelSize: mm(bev), bevelThickness: mm(bev), bevelSegments: 2, curveSegments: 48 });
    const m = add(geo, mat, g); m.position.z = mm(z0 + bev); return m;
  };
  const polar = (r, a, z = 0) => [mm(r) * Math.cos(rad(a)), mm(r) * Math.sin(rad(a)), mm(z)];

  // ---------- disc ----------
  const dg = group(layer('disc', 'Disc'));
  // cross-drilling: 24 rows of three holes, staggered so every hole falls between two cooling vanes
  const drilled = []; for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) drilled.push([118 + k * 18, i * 15 + (k % 2) * 7.5, 3]);
  plate(BAND_IN, R, TH / 2 - PLATE, TH / 2, drilled, iron, dg);      // outboard friction plate
  plate(BAND_IN, R, -TH / 2, -TH / 2 + PLATE, drilled, iron, dg);    // inboard friction plate
  for (let i = 0; i < 48; i++) {                                     // straight cooling vanes between the plates
    const a = i * 7.5 + 3.75, v = add(new THREE.BoxGeometry(mm(R - BAND_IN - 6), mm(4), mm(TH - 2 * PLATE)), ironDark, dg);
    v.position.set(...polar((R + BAND_IN) / 2, a)); v.rotation.z = rad(a);
  }
  ring(HAT_R, BAND_IN, TH / 2 - PLATE, TH / 2, ironDark, dg);        // neck joining the outboard plate to the hat
  ring(HAT_R - 8, HAT_R, TH / 2 - PLATE, HAT_FACE, ironDark, dg);    // hat wall
  plate(BORE, HAT_R - 4, HAT_FACE - 8, HAT_FACE, [0, 1, 2, 3, 4].map(i => [55, 90 + i * 72, 7]), ironDark, dg);   // mounting face with five wheel bolt holes

  // ---------- caliper ----------
  const cg = group(layer('caliper', 'Caliper'));
  const P = (r, a) => [mm(r) * Math.cos(rad(a)), mm(r) * Math.sin(rad(a))];
  // outline of one half, seen along the axle: arched back, rounded noses, a relief between the two piston bores
  const outline = () => {
    const s = new THREE.Shape();
    s.moveTo(...P(C_OUT, 60)); s.absarc(0, 0, mm(C_OUT), rad(60), rad(120), false);
    s.quadraticCurveTo(...P(C_OUT + 2, 130), ...P(170, 135)); s.lineTo(...P(126, 133));
    s.absarc(0, 0, mm(C_IN), rad(129), rad(104), true); s.quadraticCurveTo(...P(C_IN + 16, 90), ...P(C_IN, 76));
    s.absarc(0, 0, mm(C_IN), rad(76), rad(51), true); s.lineTo(...P(126, 47)); s.lineTo(...P(170, 45));
    s.quadraticCurveTo(...P(C_OUT + 2, 50), ...P(C_OUT, 60)); return s;
  };
  // a block that points at the disc centre: from radius r0 to r1 at angle a
  const radial = (r0, r1, a, w, z0, z1, mat) => { const m = add(new THREE.BoxGeometry(mm(w), mm(r1 - r0), mm(z1 - z0)), mat, cg); m.position.set(...polar((r0 + r1) / 2, a, (z0 + z1) / 2)); m.rotation.z = rad(a - 90); return m; };
  const stud = (r, a, z, rr, len, mat, sides = 6) => { const m = add(new THREE.CylinderGeometry(mm(rr), mm(rr), mm(len), sides), mat, cg); m.position.set(...polar(r, a, z)); m.rotation.z = rad(a - 90); return m; };
  for (const s of [1, -1]) {
    const half = add(new THREE.ExtrudeGeometry(outline(), { depth: mm(C_W - GAP - 8), bevelEnabled: true, bevelSize: mm(4), bevelOffset: -mm(4), bevelThickness: mm(4), bevelSegments: 3, curveSegments: 40 }), paint, cg);
    half.position.z = s > 0 ? mm(GAP + 4) : -mm(C_W - 4);
    for (const a of [77, 103]) {                                                                    // piston housings stand proud of the face
      disc(polar(146, a, s * (C_W + 1)), 'z', mm(27), mm(14), paint, cg, 40);
      disc(polar(146, a, s * (C_W + 10)), 'z', mm(22), mm(6), paint, cg, 40);
    }
    arc(C_OUT - 13, C_OUT, 62, 118, ...(s > 0 ? [C_W - 2, C_W + 5] : [-C_W - 5, -C_W + 2]), paint, cg, 2);   // stiffening rib along the back
    for (const a of [56, 124]) arc(134, 168, a - 5, a + 5, ...(s > 0 ? [C_W - 2, C_W + 3] : [-C_W - 3, -C_W + 2]), paint, cg, 2);   // raised pad at each nose
    for (const a of [66, 114]) { stud(C_OUT + 5, a, s * 50, 4.5, 12, steel); stud(C_OUT + 13, a, s * 50, 2.5, 5, hole, 10); }      // bleed screws
  }
  for (const [a0, a1] of [[46.5, 63], [117, 133.5]]) arc(C_OUT - 24, C_OUT, a0, a1, -GAP - 6, GAP + 6, paint, cg, 3);   // bridges over the disc, one at each end
  arc(C_OUT - 13, C_OUT, 85, 95, -GAP - 6, GAP + 6, paint, cg, 2);                                 // centre bridge
  for (const a of [85, 95]) arc(C_OUT - 20, C_OUT - 11, a - 1.5, a + 1.5, -GAP - 6, GAP + 6, paint, cg, 1);   // its two ribs
  for (const a of [74, 106]) pipe(polar(172, a, -GAP - 8), polar(172, a, GAP + 8), mm(2.5), steel, cg);       // pad retaining pins
  arc(175, 177, 71, 109, -9, 9, steel, cg, 0);                                                     // anti-rattle spring across the pins
  arc(175, 177, 87, 93, -GAP, GAP, steel, cg, 0);
  for (const a of [57, 123]) {                                                                     // radial mounting lugs on the inboard half
    radial(90, 124, a, 30, -C_W + 2, -GAP - 2, paint);
    stud(86, a, -(C_W + GAP) / 2, 9, 9, steel); stud(80, a, -(C_W + GAP) / 2, 13, 2, steel, 24);
  }
  run([polar(150, 132.5, 46), polar(150, 137.5, 46), polar(150, 137.5, -46), polar(150, 132.5, -46)], mm(2.5), steel, cg, 10, mm(6));   // crossover pipe
  disc(polar(168, 121, -C_W - 6), 'z', mm(7), mm(8), steel, cg, 6);                                // hose union and the start of the hose
  run([polar(168, 121, -C_W - 9), polar(168, 121, -C_W - 20), polar(190, 126, -C_W - 24), polar(225, 130, -C_W - 24)], mm(3.5), hole, cg, 12, mm(9));

  // ---------- pads and pistons ----------
  const pg = group(layer('pads', 'Pads and pistons'));
  for (const s of [1, -1]) {
    const z = (a, b) => s > 0 ? [a, b] : [-b, -a];
    arc(121, 163, 69, 111, ...z(TH / 2 + 0.5, TH / 2 + 10.5), padMat, pg, 1);                       // friction material
    arc(119, 165, 67, 113, ...z(TH / 2 + 10.5, TH / 2 + 15.5), padPlate, pg, 0.8);                  // backing plate
    for (const a of [79, 101]) disc(polar(142, a, s * (TH / 2 + 16.5)), 'z', mm(19), mm(3), steel, pg, 28);   // two pistons per side
  }

  // the caliper is drawn at the top of the disc, then turned to its place on a car: level with the axle
  cg.rotation.z = pg.rotation.z = rad(-90);

  // ---------- what the app shows ----------
  dim([-mm(R), 0, 0.03], [mm(R), 0, 0.03], '330');
  dim([mm(C_OUT) + 0.04, mm(R - C_LEN / 2), 0], [mm(C_OUT) + 0.04, mm(R + C_LEN / 2), 0], String(C_LEN));
  dim([-mm(R) - 0.03, mm(R), -mm(FRONT + TH / 2)], [-mm(R) - 0.03, mm(R), -mm(FRONT - TH / 2)], '32');
  label('Disc ø330 × 32, ventilated', [0, mm(60), 0.01], { style: 'sm' });
  label('Four-piston fixed caliper', [mm(150), mm(R + C_LEN / 2) + 0.05, 0], { style: 'sm' });

  choice('paint', 'Caliper colour', [['red', 'Red'], ['yellow', 'Yellow'], ['black', 'Black'], ['silver', 'Silver']], 'red',
    v => paint.color.set({ red: '#a50f15', yellow: '#e8b500', black: '#1d1e20', silver: '#b9bcc0' }[v]));
  let spin = false; toggle('spin', 'Spin the disc', false, on => { spin = on; });
  onFrame(dt => { if (spin) dg.rotation.z -= dt * 2.5; });

  view('iso', 'Front angle', [0.42, 0.38, 0.5], [0, 0.18, -0.08]);
  view('front', 'Front', [0, 0.18, 0.9], [0, 0.18, -0.08]);
  view('side', 'Side', [0.9, 0.2, -0.079], [0, 0.2, -0.079]);
  view('back', 'Back angle', [-0.4, 0.4, -0.6], [0, 0.18, -0.08]);
  info({ title: 'Brake disc and caliper',
    legend: [['#8b8e91', 'Disc: cast iron, ventilated, cross-drilled'], ['#a50f15', 'Caliper: four pistons, fixed'], ['#4a4238', 'Pads']],
    stats: [['330 mm', 'Disc diameter'], ['32 mm', 'Disc thickness'], [C_LEN + ' mm', 'Caliper length'], ['4', 'Pistons']] });
}
