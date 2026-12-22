// Sample apartment: an invented two-bedroom flat (open kitchen, dining and living room, two bedrooms, bathroom, ensuite, hall).
// Not a real building. Laid out on a plan grid in metres: x runs east, s runs south; the south face of the building is at z = 0.
export default async function build({ THREE, kit, layer, label, view, info, choice, hinge, slide }) {
  const { M, bb, disc } = kit;
  const H = 2.6, CUT = 1.2, TE = 0.3, TI = 0.1;         // ceiling, where the walls are cut to look inside, outer and inner wall thickness
  const X = x => x - 6, Z = s => s - 9.3;
  const B = (x0, s0, x1, s1, y0, y1, mat, g) => bb(X(Math.min(x0, x1)), y0, Z(Math.min(s0, s1)), X(Math.max(x0, x1)), y1, Z(Math.max(s0, s1)), mat, g);
  const P = (x, s, y = 0) => [X(x), y, Z(s)];

  const wallM = M('#d9d5cc', { roughness: 0.9 }), outerM = M('#b4b0a8', { roughness: 0.9 });
  const oak = M('#c9a77c', { roughness: 0.75 }), tile = M('#c2cbcd', { roughness: 0.5 }), rugM = M('#8d9aa5', { roughness: 1 });
  const white = M('#f3f1ec', { roughness: 0.55 }), wood = M('#a87b4f', { roughness: 0.7 }), dark = M('#35363a', { roughness: 0.45 });
  const fabric = M('#6f8791', { roughness: 1 }), linen = M('#ebe6dc', { roughness: 1 }), accent = M('#c8553d', { roughness: 0.8 });
  const steel = M('#b9bcbf', { roughness: 0.3, metalness: 0.7 }), ceramic = M('#fbfbf9', { roughness: 0.25 }), green = M('#5f8a5a', { roughness: 0.9 });
  const glass = M('#9fc4d6', { roughness: 0.1, transparent: true, opacity: 0.35 });

  // ---------- floors ----------
  const fl = layer('floor', 'Floors');
  B(0, 0, 4.6, 9, 0, 0.02, oak, fl);            // kitchen, dining, living
  B(7.3, 0, 12, 3.8, 0, 0.02, oak, fl);         // master bedroom
  B(4.6, 3.8, 12, 5.1, 0, 0.02, oak, fl);       // hall
  B(4.6, 5.1, 9.6, 9, 0, 0.02, oak, fl);        // bedroom 2
  B(4.6, 0, 7.3, 3.8, 0, 0.025, tile, fl);      // ensuite and bathroom

  // ---------- walls ----------
  // Every wall is in two parts, below and above CUT, so the top can be lifted off (the Walls control).
  const w = layer('walls', 'Walls'), win = layer('windows', 'Windows and doors');
  const low = new THREE.Group(), high = new THREE.Group(), winHigh = new THREE.Group(); w.add(low, high); win.add(winHigh);
  const split = (x0, s0, x1, s1, y0, y1, mat, lo, hi) => { if (y0 < CUT) B(x0, s0, x1, s1, y0, Math.min(y1, CUT), mat, lo); if (y1 > CUT) B(x0, s0, x1, s1, Math.max(y0, CUT), y1, mat, hi); };
  // A wall along x (at s = c) or along s (at x = c), from..to, with openings [{ a: start, w: width, kind, swing }]
  const run = (axis, c, from, to, t, mat, ops = []) => {
    const seg = (a, b, y0, y1, m = mat, lo = low, hi = high, th = t) => { if (b - a < 0.005) return;
      axis === 'x' ? split(a, c - th / 2, b, c + th / 2, y0, y1, m, lo, hi) : split(c - th / 2, a, c + th / 2, b, y0, y1, m, lo, hi); };
    let at = from;
    for (const o of [...ops].sort((p, q) => p.a - q.a)) {
      seg(at, o.a, 0, H); seg(o.a, o.a + o.w, 2.1, H);                                    // lintel over every opening
      if (o.kind === 'window') { seg(o.a, o.a + o.w, 0, 0.9); seg(o.a, o.a + o.w, 0.9, 2.1, glass, win, winHigh, 0.04); }
      if (o.kind === 'door') {   // a leaf that opens; swing: to which side (1 = south or east), hinge: at the start or the end of the opening
        const sw = o.swing || 1, end = o.hinge === 'end', e = end ? o.a + o.w : o.a, far = end ? o.a + 0.07 : o.a + o.w - 0.07, leaf = new THREE.Group(); win.add(leaf);
        if (axis === 'x') { B(o.a, c - 0.02, o.a + o.w, c + 0.02, 0.03, 2.09, wood, leaf); disc(P(far, c, 1.02), 'z', 0.012, 0.14, steel, leaf); }
        else { B(c - 0.02, o.a, c + 0.02, o.a + o.w, 0.03, 2.09, wood, leaf); disc(P(c, far, 1.02), 'x', 0.012, 0.14, steel, leaf); }
        hinge('door', o.name, leaf, { at: axis === 'x' ? P(e, c) : P(c, e), open: 90 * sw * (end ? -1 : 1) * (axis === 'x' ? -1 : 1) }); }
      at = o.a + o.w;
    }
    seg(at, to, 0, H);
  };
  const E = TE / 2, I = TI / 2;
  run('x', -E, -TE, 12 + TE, TE, outerM, [{ a: 1.3, w: 2.0, kind: 'window' }, { a: 5.5, w: 0.7, kind: 'window' }, { a: 8.8, w: 1.8, kind: 'window' }]);   // north
  run('z', 12 + E, 0, 5.1 + TE, TE, outerM, [{ a: 4.0, w: 0.95, kind: 'door', swing: -1, name: 'Front door' }]);     // east, with the front door
  run('x', 5.1 + E, 9.6 + TE, 12, TE, outerM);                                                   // the step in the outline
  run('z', 9.6 + E, 5.1, 9 + TE, TE, outerM);                                                    // east side of bedroom 2
  run('x', 9 + E, -TE, 9.6, TE, outerM, [{ a: 1.0, w: 2.6, kind: 'window' }, { a: 6.2, w: 2.0, kind: 'window' }]);   // south
  run('z', -E, 0, 9, TE, outerM);                                                                // west (party wall)
  run('z', 4.6 + I, 0, 9, TI, wallM, [{ a: 3.9, w: 1.1, kind: 'gap' }]);                         // living side, open to the hall
  run('x', 1.75, 4.7, 7.25, TI, wallM);                                                          // ensuite | bathroom
  run('z', 7.3 - I, 0, 3.8, TI, wallM, [{ a: 0.45, w: 0.75, kind: 'door', swing: 1, name: 'Ensuite door' }]);          // wet rooms | master, ensuite door
  run('x', 3.8 + I, 4.7, 12, TI, wallM, [{ a: 5.5, w: 0.8, kind: 'door', swing: -1, name: 'Bathroom door' }, { a: 8.0, w: 0.9, kind: 'door', swing: -1, name: 'Master bedroom door' }]);   // hall north
  run('x', 5.1 - I, 4.7, 9.6, TI, wallM, [{ a: 7.5, w: 0.9, kind: 'door', swing: 1, hinge: 'end', name: 'Bedroom 2 door' }]);   // hall south

  // ---------- furniture ----------
  const f = layer('furniture', 'Furniture'), k = layer('kitchen', 'Kitchen and bathrooms');
  const chair = (x, s, rot, mat = accent) => { const g = new THREE.Group(); g.position.set(X(x), 0, Z(s)); g.rotation.y = rot * Math.PI / 180; f.add(g);
    bb(-0.21, 0.42, -0.21, 0.21, 0.46, 0.21, mat, g); bb(-0.21, 0.46, 0.17, 0.21, 0.85, 0.21, mat, g);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bb(a * 0.19 - 0.015, 0, b * 0.19 - 0.015, a * 0.19 + 0.015, 0.42, b * 0.19 + 0.015, dark, g); };
  const bed = (x0, s0, x1, s1, head) => {     // head: 'e' or 's' side where the headboard and pillows go
    B(x0, s0, x1, s1, 0.12, 0.32, wood, f); B(x0 + 0.03, s0 + 0.03, x1 - 0.03, s1 - 0.03, 0.32, 0.52, linen, f);
    if (head === 'e') { B(x1 - 0.06, s0, x1, s1, 0.12, 1.0, wood, f); const n = (s1 - s0) > 1.3 ? 2 : 1, wd = (s1 - s0) / n;
      for (let i = 0; i < n; i++) B(x1 - 0.55, s0 + i * wd + 0.1, x1 - 0.12, s0 + (i + 1) * wd - 0.1, 0.52, 0.62, white, f); B(x0, s0, x0 + (x1 - x0) * 0.55, s1, 0.5, 0.56, fabric, f); }
    else { B(x0, s1 - 0.06, x1, s1, 0.12, 1.0, wood, f); B(x0 + 0.12, s1 - 0.55, x1 - 0.12, s1 - 0.12, 0.52, 0.62, white, f); B(x0, s0, x1, s0 + (s1 - s0) * 0.55, 0.5, 0.56, accent, f); } };
  const toilet = (x, s, rot) => { const g = new THREE.Group(); g.position.set(X(x), 0, Z(s)); g.rotation.y = rot * Math.PI / 180; k.add(g);
    bb(-0.19, 0, -0.1, 0.19, 0.4, 0.42, ceramic, g); bb(-0.2, 0.4, -0.1, 0.2, 0.43, 0.42, white, g); bb(-0.2, 0.3, -0.3, 0.2, 0.85, -0.1, ceramic, g); };
  const basin = (x0, s0, x1, s1) => { B(x0, s0, x1, s1, 0.5, 0.85, white, k); B(x0 + 0.08, s0 + 0.08, x1 - 0.08, s1 - 0.08, 0.85, 0.87, ceramic, k); disc(P((x0 + x1) / 2, (s0 + s1) / 2, 0.93), 'y', 0.012, 0.14, steel, k); };
  const plant = (x, s) => { disc(P(x, s, 0.2), 'y', 0.17, 0.4, white, f); disc(P(x, s, 0.75), 'y', 0.3, 0.7, green, f, 10); };

  // kitchen
  B(0, 0.1, 0.62, 3.1, 0, 0.9, white, k); B(0, 0.1, 0.64, 3.1, 0.9, 0.94, wood, k);            // base units and worktop on the west wall
  B(0.12, 1.2, 0.52, 1.8, 0.945, 0.95, steel, k); disc(P(0.1, 1.5, 1.05), 'y', 0.012, 0.22, steel, k);   // sink and tap
  B(0, 0.1, 0.35, 3.1, 1.5, 2.2, white, k);                                                    // wall cupboards
  B(4.0, 0.1, 4.6, 2.2, 0, 2.2, white, k); B(4.05, 2.2, 4.6, 2.9, 0, 1.9, steel, k);           // tall units and the fridge on the east wall
  const fridge = new THREE.Group(); k.add(fridge); B(4.0, 2.2, 4.045, 2.9, 0.04, 1.9, steel, fridge); B(3.97, 2.8, 4.0, 2.83, 0.8, 1.4, dark, fridge);
  hinge('fridge', 'Fridge door', fridge, { at: P(4.0, 2.2), open: -110 });
  B(1.7, 1.2, 3.2, 2.1, 0, 0.9, dark, k); B(1.65, 1.15, 3.25, 2.15, 0.9, 0.94, wood, k);       // island
  B(2.1, 1.38, 2.8, 1.92, 0.94, 0.95, dark, k);                                                // hob
  for (const [a, b] of [[2.28, 1.52], [2.62, 1.52], [2.28, 1.78], [2.62, 1.78]]) disc(P(a, b, 0.953), 'y', 0.09, 0.006, steel, k);
  chair(2.0, 2.45, 0, dark); chair(2.9, 2.45, 0, dark);                                        // two seats at the island
  // dining
  B(1.4, 3.75, 3.2, 4.65, 0.71, 0.75, wood, f); for (const [a, b] of [[1.5, 3.85], [3.1, 3.85], [1.5, 4.55], [3.1, 4.55]]) B(a - 0.03, b - 0.03, a + 0.03, b + 0.03, 0, 0.71, dark, f);
  chair(1.9, 3.5, 180); chair(2.7, 3.5, 180); chair(1.9, 4.9, 0); chair(2.7, 4.9, 0); chair(1.15, 4.2, 90); chair(3.45, 4.2, -90);
  // living
  B(0.9, 5.9, 2.7, 8.3, 0.02, 0.03, rugM, f);
  B(2.75, 5.8, 3.65, 8.3, 0.1, 0.42, fabric, f); B(3.45, 5.8, 3.65, 8.3, 0.42, 0.8, fabric, f);       // sofa, back to the east
  B(1.5, 7.5, 2.75, 8.3, 0.1, 0.42, fabric, f); B(2.75, 5.8, 3.65, 5.98, 0.42, 0.62, fabric, f);      // chaise and an armrest
  B(2.9, 6.3, 3.4, 6.75, 0.42, 0.56, accent, f); B(2.9, 7.3, 3.4, 7.75, 0.42, 0.56, linen, f);        // cushions
  disc(P(1.75, 6.7, 0.36), 'y', 0.4, 0.04, wood, f, 32); disc(P(1.75, 6.7, 0.17), 'y', 0.05, 0.34, dark, f);   // coffee table
  B(0, 5.9, 0.4, 8.1, 0, 0.04, wood, f); B(0, 5.9, 0.4, 8.1, 0.41, 0.45, wood, f); B(0, 5.9, 0.02, 8.1, 0.04, 0.41, wood, f);
  for (const s of [5.9, 6.62, 7.34, 8.06]) B(0, s, 0.4, s + 0.04, 0.04, 0.41, wood, f);
  for (let i = 0; i < 3; i++) {   // the drawers of the media unit
    const s0 = 5.95 + i * 0.72, s1 = s0 + 0.66, d = new THREE.Group(); f.add(d);
    B(0.4, s0 - 0.02, 0.42, s1 + 0.02, 0.05, 0.4, white, d); B(0.03, s0, 0.4, s1, 0.06, 0.075, linen, d); B(0.03, s0, 0.4, s0 + 0.015, 0.075, 0.3, linen, d); B(0.03, s1 - 0.015, 0.4, s1, 0.075, 0.3, linen, d); B(0.03, s0, 0.045, s1, 0.075, 0.3, linen, d);
    slide('drawer', `Drawer ${i + 1}`, d, { axis: 'x', open: 0.32 });
  }
  B(0.02, 6.3, 0.06, 7.7, 0.75, 1.55, dark, f);               // media unit and TV
  B(4.05, 5.4, 4.6, 8.8, 0, 2.2, white, f); plant(0.4, 8.6); plant(4.25, 3.4);                        // storage wall, plants
  // master bedroom
  bed(10.0, 0.95, 12, 2.75, 'e'); B(11.55, 0.4, 12, 0.85, 0, 0.5, wood, f); B(11.55, 2.85, 12, 3.3, 0, 0.5, wood, f);
  B(7.3, 1.45, 7.9, 3.75, 0, 2.2, white, f); plant(11.6, 3.5);                                        // wardrobe
  // bedroom 2
  bed(8.6, 6.9, 9.6, 8.9, 's'); B(6.3, 8.4, 7.9, 9.0, 0.71, 0.75, wood, f); B(6.3, 8.4, 6.36, 9.0, 0, 0.71, wood, f); B(7.84, 8.4, 7.9, 9.0, 0, 0.71, wood, f);
  chair(7.1, 8.15, 180, fabric); B(4.7, 5.4, 5.3, 7.6, 0, 2.2, white, f); B(4.7, 7.9, 5.1, 8.9, 0, 1.2, wood, f);   // desk chair, wardrobe, bookshelf
  // hall
  B(10.0, 4.72, 11.4, 5.1, 0, 0.45, wood, f); B(10.0, 4.95, 11.4, 5.1, 1.5, 1.56, wood, f);           // bench and coat rail shelf
  // ensuite
  B(4.7, 0, 5.6, 0.9, 0.025, 0.07, ceramic, k); B(5.6, 0, 5.63, 0.9, 0.07, 2.0, glass, k); B(4.7, 0.9, 5.6, 0.93, 0.07, 2.0, glass, k);   // shower
  basin(5.9, 0, 6.6, 0.45); toilet(6.2, 1.4, 0);
  // bathroom
  B(6.45, 1.9, 7.2, 3.6, 0, 0.55, ceramic, k); B(6.52, 1.97, 7.13, 3.53, 0.3, 0.56, white, k);        // bath
  basin(5.3, 1.8, 6.0, 2.25); toilet(5.0, 2.9, 90);

  // ---------- labels, views, controls ----------
  const room = (name, x0, s0, x1, s1) => label(`${name} · ${((x1 - x0) * (s1 - s0)).toFixed(1)} m²`, P((x0 + x1) / 2, (s0 + s1) / 2, 1.5), { style: 'sm' });
  room('Kitchen', 0, 0, 4.6, 3.2); room('Dining', 0, 3.2, 4.6, 5.3); room('Living', 0, 5.3, 4.6, 9);
  room('Ensuite', 4.7, 0, 7.2, 1.7); room('Bathroom', 4.7, 1.8, 7.2, 3.8); room('Master bedroom', 7.3, 0, 12, 3.8);
  room('Hall', 4.7, 3.9, 12, 5.0); room('Bedroom 2', 4.7, 5.1, 9.6, 9);
  choice('walls', 'Walls', [['cut', 'Cut at 1.2 m'], ['full', 'Full height']], 'cut', v => { high.visible = winHigh.visible = v === 'full'; });

  view('overview', 'Overview', [-7, 13, 9], [0, 0.5, -4.6]);
  view('top', 'From above', [0, 19, -4.59], [0, 0, -4.6]);
  view('kitchen', 'Kitchen', P(3.6, 6.2, 5.5), P(2.2, 1.8, 0.8));
  view('living', 'Living room', P(1.2, 2.6, 6.5), P(2.2, 7.2, 0.5));
  view('bedrooms', 'Bedrooms', [9, 9, 5], P(8.8, 4.2, 0.5));
  info({ title: 'Sample apartment', legend: [['#c9a77c', 'Oak floors'], ['#c2cbcd', 'Tiled wet rooms'], ['#b4b0a8', 'Outer walls'], ['#d9d5cc', 'Inner walls']],
    stats: [['95 m²', 'Floor area'], ['2', 'Bedrooms'], ['2.6 m', 'Ceiling'], ['12.6 × 9.6 m', 'Outside']] });
}
