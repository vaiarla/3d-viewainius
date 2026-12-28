// The 3D stage: one shared look (lighting, ground, materials) for every model, and the model loader.
// Used by the app and by exported pages. Knows nothing about the app's tabs or any skin.
import { THREE } from './three.js';
import { makeKit } from './kit.js';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';   // github.com/gkjohnson/three-mesh-bvh (MIT)
import { createNavigation } from './navigation.js';
import { createLook } from './look.js';
import { advance, check, fit as inside } from './timeline.js';
import { between, createHandles } from './moving.js';
import CameraControls from 'camera-controls';   // github.com/yomotsu/camera-controls (MIT)
CameraControls.install({ THREE });

// Large meshes get a BVH once the model is on screen, so finding the surface under the mouse (every drag starts with it)
// stays fast: without one, Three tests every triangle (about 30 ms for a million). Instanced meshes keep Three's own
// raycast. A model that moves the vertices of a large mesh itself would get stale picks; models move objects, not vertices.
const BVH_MIN = 20000;
function speedUpPicking(root) {
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.geometry.boundsTree) return;
    const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (n < BVH_MIN) return;
    computeBoundsTree.call(g); o.raycast = acceleratedRaycast;
  });
}

export function createStage(el, { base = '/ws/' } = {}) {
  const R = new THREE.WebGLRenderer({ antialias: true, stencil: true });   // stencil: the filled faces of a section cut
  R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.outputColorSpace = THREE.SRGBColorSpace;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  el.prepend(R.domElement);
  const labelsEl = document.createElement('div'); labelsEl.className = 'stage-labels'; el.append(labelsEl);
  const LR = new THREE.CSS2DRenderer({ element: labelsEl });

  const scene = new THREE.Scene(); const BG = '#d3d1cd';   // light warm grey (was cool #cdd3d8)
  scene.background = new THREE.Color(BG); scene.fog = new THREE.Fog(BG, 8, 20);
  scene.environment = new THREE.PMREMGenerator(R).fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;   // the room reflections are much brighter since Three 0.155: matched to the 0.147 pictures
  const cam = new THREE.PerspectiveCamera(34, 1, 0.01, 60);
  const ctl = new CameraControls(cam, R.domElement); ctl.maxPolarAngle = Math.PI * 0.495; ctl.smoothTime = 0.12; ctl.draggingSmoothTime = 0.06;
  ctl.dollyToCursor = true;   // zoom towards the mouse pointer
  const nav = createNavigation({ ctl, ACTION: CameraControls.ACTION, el, canvas: R.domElement });
  scene.add(new THREE.HemisphereLight('#f4f6f8', '#a9a9a4', 0.32));
  const sun = new THREE.DirectionalLight('#fff6ea', 0.8 * Math.PI)   /* x PI: Three 0.155+ light units */; scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0002;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#757877', roughness: 1, envMapIntensity: .1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const marks = new THREE.Group(), tools = new THREE.Group(); scene.add(marks, tools);   // selection outlines and the measured line (not part of the model)
  let grid = null, gridOn = true;
  const kit = makeKit(THREE);
  const glb = new THREE.GLTFLoader();

  const look = createLook({ THREE, R, scene, cam, ground, getModel: () => model });
  let model = null, labelsOn = true, dirty = true, size = 1, lang = 'en';
  const hooks = { changed: null, frameError: null };
  const tr = x => x == null ? '' : typeof x === 'function' ? x(lang) : typeof x === 'object' && !Array.isArray(x) ? (x[lang] ?? x.en ?? Object.values(x)[0]) : String(x);

  // ---------- where each mesh was made: file:line in model.js, for selection ----------
  const SRC_RE = new RegExp(base.replace(/\//g, '\\/') + '([^?\\s:)]+)(?:\\?[^:\\s)]*)?:(\\d+):\\d+');
  // the outermost model.js line on the stack is where the part is placed (inner ones are helpers like box() or pipe())
  const SRC_ALL = new RegExp(SRC_RE.source, 'g');
  Error.stackTraceLimit = Math.max(Error.stackTraceLimit || 0, 100);   // Chrome's engine (the Windows app) keeps only 10 lines otherwise, and the outermost is the one needed
  const callerSrc = () => { const all = [...String(new Error().stack).matchAll(SRC_ALL)].map(m => `${m[1]}:${m[2]}`);
    if (!all.length) return null; const outer = all[all.length - 1], via = [...new Set(all.slice(0, -1))].filter(x => x !== outer).map(x => x.split(':').pop());
    return via.length ? `${outer} (via line ${via.join(', ')})` : outer; };
  const origAdd = THREE.Object3D.prototype.add;
  function trackSources(on) {
    THREE.Object3D.prototype.add = on ? function (...objs) {
      for (const o of objs) if ((o.isMesh || o.isLine || o.isPoints) && !o.userData.src) o.userData.src = callerSrc();
      return origAdd.apply(this, objs);
    } : origAdd;
  }

  // ---------- building a model from its model.js ----------
  async function importModel(dir, stamp) {
    const url = `${base}${dir}/model.js?v=${stamp}`;
    try { return await import(url); }
    catch (e) { const where = e instanceof SyntaxError ? await syntaxWhere(url) : null;
      const err = new Error(where ? where.message : String(e.message || e)); err.where = where ? `${dir}/model.js:${where.line}:${where.col}` : `${dir}/model.js`; throw err; }
  }
  // the browser only reports the line of a syntax error to window.onerror, so load it once as a <script>
  function syntaxWhere(url) { return new Promise(ok => { const u = url + '&check=' + Math.random(), s = document.createElement('script');
    const done = v => { removeEventListener('error', on); s.remove(); ok(v); };
    const on = e => { if (e.filename && e.filename.includes('check=')) { e.preventDefault(); done({ line: e.lineno, col: e.colno, message: e.message }); } };
    addEventListener('error', on); s.type = 'module'; s.onload = () => done(null); s.onerror = () => done(null); s.src = u; document.head.append(s); setTimeout(() => done(null), 3000); }); }

  async function build(dir) {
    const stamp = Date.now(), t0 = performance.now();
    const m = { dir, root: new THREE.Group(), layers: new Map(), views: [], controls: [], moves: [], info: {}, frames: [], warnings: [], items: [], loaded: [], langs: new Set(), clipping: false };
    trackSources(true);
    try { await buildInto(m, m.root, dir, stamp, { top: true, params: {} }); } finally { trackSources(false); }
    settleMoves(m);
    m.ms = Math.round(performance.now() - t0); return m;
  }

  // the parts that move, once everything is built: leave out what cannot move, and bring a part of an imported file from the
  // model's coordinates (what the user and Claude see) to its own
  function settleMoves(m) {
    if (!m.moves.length) return; m.root.updateMatrixWorld(true);
    m.moves = m.moves.filter(mv => {
      mv.objects = mv.objects.filter(o => { for (let p = o.parent; p; p = p.parent) if (mv.objects.includes(p)) return false; return true; });   // it already goes along with the other one
      const solid = o => { let n = 0; o.traverse(x => { if (x.isMesh) n++; }); return n; }, inModel = o => { for (; o; o = o.parent) if (o === m.root) return true; return false; };
      if (!mv.objects.every(o => o.parent && inModel(o)) || !mv.objects.some(solid)) { mv.objects.forEach(o => delete o.userData.move); m.warnings.push(`${mv.from}: ${mv.kind}('${mv.key}') has nothing to move: the part is not in the model, or bake() merged it into its group`); return false; }
      const parent = mv.objects[0].parent; let file = false; for (let p = mv.objects[0]; p; p = p.parent) if (p.userData.file) file = true;
      if (file) { const c = parent.matrixWorld.clone().invert().multiply(mv.root.matrixWorld); mv.at.applyMatrix4(c); const a = mv.axis.applyMatrix3(new THREE.Matrix3().setFromMatrix4(c));
        if (mv.kind === 'hinge') { a.normalize(); if (c.determinant() < 0) mv.dir *= -1; } }   // a slide keeps the length: one metre in the model may be 1000 in the file
      return true; });
    for (const mv of m.moves) if (m.controls.some(c => c.key === mv.key)) m.warnings.push(`${mv.from}: ${mv.kind}('${mv.key}') has the key of a control; give it another one`);
  }

  async function buildInto(m, root, dir, stamp, { top, params, labels = top }) {
    const mod = await importModel(dir, stamp);
    const fn = mod.default || mod.build;
    if (typeof fn !== 'function') { const e = new Error('model.js must `export default function build(ctx)`'); e.where = `${dir}/model.js`; throw e; }
    const text = x => { if (x && typeof x === 'object' && !Array.isArray(x)) Object.keys(x).forEach(k => m.langs.add(k)); return x; };
    const layerGroups = new Map();
    // group: the heading the app lists the layer under ('model', 'plans', 'notes' or any text); the layer's first call decides
    const layer = (key, name, { visible = true, group } = {}) => {
      const known = m.layers.get(key);
      if (layerGroups.has(key)) return layerGroups.get(key);
      const g = new THREE.Group(); g.name = key; g.userData.layer = key; root.add(g); layerGroups.set(key, g);
      let L = known; if (!L) m.layers.set(key, L = { key, name: text(name) || { main: 'Model', dims: 'Dimensions' }[key] || key, groups: [], visible, group: group || (key === 'dims' ? 'notes' : 'model') });
      g.visible = L.visible; L.groups.push(g); return g;
    };
    // the file type a plan came from (DWG, PDF, ...), shown next to its layer
    const plansTag = (key, source) => { const L = m.layers.get(key), ext = /\.([a-z0-9]+)$/i.exec(source || '')?.[1]; if (L && ext && !L.tag) L.tag = ext.toUpperCase(); };
    // label(text | {en, lv} | lang => text, [x, y, z], { layer, style: 'sm' | 'big' | 'dm' | '', when: () => bool })
    const label = (txt, pos, { layer: lk = 'main', style = 'sm', when } = {}) => {
      if (!labels) return null; const e = document.createElement('div'); e.className = 'lb ' + style;
      const o = new THREE.CSS2DObject(e); o.position.set(...pos); Object.assign(o.userData, { isLabel: true, style, text: text(txt), when });
      e.textContent = tr(txt); layer(lk).add(o); return o;
    };
    const dMat = new THREE.LineBasicMaterial({ color: '#2A5FFF' }), tMat = new THREE.MeshBasicMaterial({ color: '#2A5FFF' });
    const dim = (a, b, txt, { layer: lk = 'dims', r } = {}) => {
      if (!labels) return; r = r ?? Math.max(0.002, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 0.008); const g = layer(lk, lk === 'dims' ? 'Dimensions' : lk);
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([kit.V(...a), kit.V(...b)]), dMat));
      [a, b].forEach(p => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), tMat); s.position.set(...p); g.add(s); });
      label(txt, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], { layer: lk, style: 'dm' });
    };
    // controls drawn by the viewer (or an export skin). fn(value) runs once after the build and on every change.
    const control = c => { if (!top) return { get: () => c.value, set: () => {} };
      text(c.name); (c.options || []).forEach(o => text(o[1])); m.controls.push(c);
      return { get: () => c.value, set: v => setControl(c.key, v) }; };
    const mover = (kind, key, name, object, { at = [0, 0, 0], axis = kind === 'hinge' ? 'y' : 'z', open = kind === 'hinge' ? 90 : 0.4, value = 0 } = {}) => {
      const objects = [object].flat(), a = typeof axis === 'string' ? new THREE.Vector3(...['x', 'y', 'z'].map(k => +(k === axis))) : new THREE.Vector3(...axis);
      if (!key || !objects.length || !objects.every(o => o?.isObject3D)) throw new Error(`${kind}(key, name, part, options): the part must be a mesh or a group`);
      if (!(a.length() > 0) || !(Math.abs(open) > 0) || !at.every(Number.isFinite)) throw new Error(`${kind}('${key}'): check at, axis and open`);
      const base = top ? key : `${dir.split('/').pop()}-${key}`; let k = base; for (let n = 2; m.moves.some(x => x.key === k); n++) k = `${base}-${n}`;   // the same door in a loop, or an item placed twice
      const mv = { kind, key: k, name: text(name) || key, objects, at: new THREE.Vector3(...at), axis: a.normalize(), max: Math.abs(open), dir: Math.sign(open), root, from: dir };
      mv.value = mv.home = between(mv, value); objects.forEach(o => { o.userData.move = k; }); m.moves.push(mv);
    };
    const ctx = {
      THREE, kit, params, layer, label, dim, tr,
      root,   // the model's own group, for parts that belong to no layer (e.g. a roof that lifts)
      url: rel => `${base}${dir}/${rel}`,
      // view(key, name, cameraPosition, target, onGo?) — the first view is the default
      view: (key, name, pos, target, go) => { if (top) m.views.push({ key, name: text(name), pos, target, go }); },
      info: o => { if (top) { text(o.title); (o.legend || []).forEach(l => text(l[1])); (o.stats || []).forEach(s => { text(s[0]); text(s[1]); }); Object.assign(m.info, o); } },
      toggle: (key, name, value, fn) => control({ type: 'toggle', key, name, value: !!value, fn }),
      choice: (key, name, options, value, fn) => control({ type: 'choice', key, name, options, value: value ?? options[0][0], fn }),
      slider: (key, name, { min = 0, max = 1, step = 0.1, value, range = false, format } = {}, fn) =>   // range: two handles, value [low, high]
        control({ type: 'slider', key, name, min, max, step, range, value: value ?? (range ? [min, max] : min), format, fn }),
      // a story with a start and an end: the viewer draws a tile to play it and to go through it. fn(moment), or fn(null) for the still picture
      timeline: (key, name, { start = 0, end = 1, unit = '', value, seconds = 12, from, still, sub, show = true, every, tick, format } = {}, fn) => {
        const c = { type: 'timeline', key, name, start, end, unit, seconds, from, still, sub, show, every, tick, format, fn, playing: false, speed: 1 };
        check(c);
        c.value = inside(c, value); text(sub); text(still); if (top && m.controls.some(x => x.type === 'timeline')) m.warnings.push(`timeline('${key}'): the app shows one timeline at a time, the first one with show on`);
        return { ...control(c), update: o => { if (top) updateTimeline(m, c, o); } }; },
      // parts that move: the viewer draws a symbol and a handle on them. at, axis: in the coordinates of the part's parent group
      hinge: (key, name, part, o) => mover('hinge', key, name, part, o),   // open: degrees, minus is the other way
      slide: (key, name, part, o) => mover('slide', key, name, part, o),   // open: metres along axis
      setLayer: (key, on) => { setLayer(key, on, m); const L = m.layers.get(key); if (L) L.setByModel = true; hooks.changed?.(); },   // m: the model being built, not the one on screen (BUG-011)
      layerVisible: key => m.layers.get(key)?.visible ?? false,
      clipping: (on = true) => { m.clipping = on; },   // allow material.clippingPlanes (section cuts)
      get lang() { return lang; },
      warn: msg => m.warnings.push(`${dir}: ${msg}`),
      onFrame: f => m.frames.push(f),
      // place a library item: await ctx.place('brake-disc-caliper', { at: [x, y, z], rot: 90, params: {...} })
      place: async (key, { at = [0, 0, 0], rot = 0, params: p = {}, layer: lk = 'main', labels: lb = false, name } = {}) => {
        const id = mod.sharedItems && Object.hasOwn(mod.sharedItems, key) ? mod.sharedItems[key] : key;   // another name here for an item that came with a shared model (share.mjs)
        const g = new THREE.Group(); g.name = name || id; g.userData.item = id; g.position.set(...at); g.rotation.y = rot * Math.PI / 180;
        layer(lk).add(g); m.items.push(id);
        await buildInto(m, g, `library/items/${id}`, stamp, { top: false, params: p, labels: lb }); return g;
      },
      // load a .glb that sits next to model.js (imported CAD/SketchUp geometry)
      loadGLB: async (rel, { layer: lk = 'main' } = {}) => {
        const src = callerSrc(); if (top) m.loaded.push(rel);
        const gl = await new Promise((ok, no) => glb.load(`${base}${dir}/${rel}?v=${stamp}`, ok, undefined, e => no(new Error(`could not load ${dir}/${rel}: ${e.message || e}`))));
        gl.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.src = `${dir}/${rel} · ${o.name || 'mesh'} (loaded at ${src})`; } });
        gl.scene.userData.file = rel; layer(lk).add(gl.scene); return gl.scene;
      },
      // a 2D plan (DWG/DXF imported by app/importers/dxf.mjs) drawn flat on the ground: the "carpet" to place things on.
      // rel: its underlay.json; plan x -> x, plan y -> -z; at/rot move it; only/hide pick drawing layers by name.
      // A picture or PDF (meta.image) lies flat the same way; width (metres) sets its real size.
      underlay: async (rel, { at = [0, 0, 0], rot = 0, layer: lk = 'plan', name = 'Plan', only, hide = [], opacity = 0.8, lift = 0.004, width } = {}) => {
        if (top) m.loaded.push(rel);
        const u = `${base}${dir}/${rel}`, meta = await fetch(`${u}?v=${stamp}`).then(r => { if (!r.ok) throw new Error(`could not load ${dir}/${rel}`); return r.json(); });
        const g = new THREE.Group(); g.name = 'underlay'; g.userData.underlay = meta.source; g.position.set(at[0], at[1] + lift, at[2]); g.rotation.y = rot * Math.PI / 180;
        if (meta.image) {
          const w = width || meta.size_m[0], d = +(w * meta.px[1] / meta.px[0]).toFixed(3);
          const map = await new THREE.TextureLoader().loadAsync(`${u.replace(/[^/]+$/, meta.image)}?v=${stamp}`); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
          const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }));
          pic.position.set(w / 2, 0, -d / 2); pic.name = meta.source; pic.renderOrder = -1; pic.userData.src = `${dir}/${rel} · picture`; g.add(pic);
          layer(lk, name, { group: 'plans' }).add(g); plansTag(lk, meta.source); g.userData.meta = { ...meta, size_m: [w, d] }; return g;
        }
        const bin = new Float32Array(await fetch(`${u.replace(/\.json$/, '.bin')}?v=${stamp}`).then(r => r.arrayBuffer()));
        const ink = c => { const k = new THREE.Color(c), hsl = {}; k.getHSL(hsl); return hsl.s < 0.15 ? new THREE.Color('#2b2a28') : k; };   // white/grey CAD lines -> dark ink on the light ground
        for (const L of meta.layers) {
          if (only ? !only.includes(L.name) : (!L.visible || hide.includes(L.name))) continue;
          const pos = new Float32Array(L.segments * 2 * 3);
          for (let i = 0, j = L.offset * 2; i < L.segments * 2; i++, j += 2) { pos[i * 3] = bin[j]; pos[i * 3 + 2] = -bin[j + 1]; }
          const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: ink(L.color), transparent: true, opacity, depthWrite: false }));
          line.name = L.name; line.renderOrder = -1; line.userData.src = `${dir}/${rel} · layer ${L.name}`; g.add(line);
        }
        layer(lk, name, { group: 'plans' }).add(g); plansTag(lk, meta.source); g.userData.meta = meta; return g;
      },
    };
    await fn(ctx);
  }

  function dispose(root) {
    root.traverse(o => {
      if (o.isCSS2DObject && o.element?.parentNode) o.element.parentNode.removeChild(o.element);
      o.geometry?.dispose();
      (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach(mt => { Object.values(mt).forEach(v => { if (v?.isTexture) { v.dispose(); v.image?.close?.(); } }); mt.dispose(); });   // close: a picture from a GLB is an ImageBitmap, which the browser frees late by itself (BUG-028)
    });
  }

  // ---------- fitting the shared look to the model's size ----------
  function fit(box) {
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    size = Math.max(s.x, s.y, s.z, 0.05);
    ground.scale.set(size * 60, size * 60, 1); ground.position.set(c.x, Math.min(0, box.min.y) - size * 0.0008, c.z);
    if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
    const step = Math.pow(10, Math.floor(Math.log10(size / 3))), n = Math.ceil(size * 4 / step);
    grid = new THREE.GridHelper(n * step, n, '#646766', '#6c6f6e'); grid.material.transparent = true; grid.material.opacity = .5;
    grid.position.set(Math.round(c.x / step) * step, ground.position.y + size * 0.0004, Math.round(c.z / step) * step); scene.add(grid); grid.visible = gridOn;
    sun.position.set(c.x - size * 0.5, c.y + size * 1.1, c.z + size * 0.85); sun.target.position.copy(c);
    const r = size * 0.75; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: size * 0.1, far: size * 4 });
    const big = size > 20; if (sun.shadow.mapSize.x !== (big ? 4096 : 2048)) { sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    sun.shadow.normalBias = size * 0.0004 + 0.001; sun.shadow.camera.updateProjectionMatrix();
    scene.fog.near = size * 4; scene.fog.far = size * 10;
    cam.near = size / 500; cam.far = size * 60; cam.updateProjectionMatrix();
    ctl.minDistance = size * 0.02; ctl.maxDistance = size * 6;
    return { c, s };
  }
  function defaultView(box) {   // front-right, a little above, whole model in frame
    const c = box.getCenter(new THREE.Vector3()), r = box.getBoundingSphere(new THREE.Sphere()).radius;
    const d = r / Math.sin(THREE.MathUtils.degToRad(cam.fov) / 2) * 1.05, dir = new THREE.Vector3(0.55, 0.42, 0.72).normalize();
    return { pos: c.clone().addScaledVector(dir, d).toArray(), target: c.toArray() }; }

  // ---------- public: load / reload ----------
  async function load(dir, { keepCamera = false } = {}) {
    const next = await build(dir);   // throws on error; the old model stays on screen
    // size of the model itself: dimension lines and labels are left out
    const box = new THREE.Box3(); next.root.updateMatrixWorld(true);
    next.root.traverse(o => { if (!o.isMesh && !o.isLine) return; for (let p = o; p; p = p.parent) if (p.name === 'dims') return; box.expandByObject(o); });
    if (box.isEmpty()) box.set(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 1, .5));
    const old = model;
    // carry layer and control settings over a reload
    if (keepCamera && old) {
      next.layers.forEach((L, k) => { const o = old.layers.get(k); if (o && !L.setByModel) {   // the model's own setLayer() wins over the carried state
         L.visible = o.visible; L.groups.forEach(g => g.visible = o.visible); } });
      next.controls.forEach(c => { const o = old.controls.find(x => x.key === c.key && x.type === c.type); if (o) { c.value = o.value; if (c.type === 'timeline') { c.playing = o.playing; c.speed = o.speed; } } });
      for (const mv of next.moves) { const o = old.moves.find(x => x.key === mv.key && x.kind === mv.kind); if (o && o.value !== o.home) mv.value = between(mv, going.get(o.key)?.to ?? o.value); }   // a door left open stays open
    }
    going.clear();
    // timelines last: a choice may give its timeline another length
    // control callbacks run before the swap: if one throws, the last good model stays on screen
    try { const last = c => c.type === 'timeline'; for (const c of [...next.controls.filter(c => !last(c)), ...next.controls.filter(last)]) { if (last(c)) c.value = inside(c, c.value); await c.fn?.(c.value); } } catch (e) { dispose(next.root); throw e; }
    if (old && !keepCamera) { look.setCut(null); look.setApart(0); look.showAll(); }   // another model: the cut was made for the old one
    if (old && keepCamera) look.renew(next);
    if (old) { look.strip(); scene.remove(old.root); dispose(old.root); }
    clearSelection();
    if (!next.langs.has(lang)) lang = next.langs.has('en') || !next.langs.size ? 'en' : [...next.langs][0];
    model = next; model.box = box; scene.add(model.root); setTimeout(() => speedUpPicking(next.root));
    if (look.cut) look.setCut({}); look.dress(); showGrip();
    fit(box);
    if (!keepCamera) goView(model.views[0]?.key, true);
    dirty = true; return report();
  }
  function goView(key, instant, { cameraOnly = false, quiet = cameraOnly } = {}) {   // quiet: the camera comes back after a picture   // cameraOnly: pictures move the camera, never the model's state
    const v = model?.views.find(v => v.key === key) || defaultView(model.box);
    if (!cameraOnly) { if (v.go) { look.strip(); try { v.go(); } finally { look.renew(); look.dress(); } } hooks.changed?.(); }
    fly(v.pos, v.target, instant, quiet);
  }
  function fly(pos, target, instant, quiet) {
    if (!quiet) hooks.flown?.();
    const smooth = !instant && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    ctl.setFocalOffset(0, 0, 0, false); const there = ctl.setLookAt(...pos, ...target, smooth); dirty = true;
    if (smooth) { gliding = true; there.then(() => { gliding = false; }); } else ctl.update(0);   // the promise also ends a flight to where the camera already is, which brings no 'rest'
  }
  // the whole model, seen from a direction ([x, y, z], from the model to the eye); no direction: from where the camera is now
  function lookFrom(d) {
    if (!model) return; const v = defaultView(look.reach()), c = new THREE.Vector3(...v.target), far = c.distanceTo(new THREE.Vector3(...v.pos));
    const dir = d ? new THREE.Vector3(...d) : ctl.getPosition(new THREE.Vector3()).sub(ctl.getTarget(new THREE.Vector3()));
    fly(c.clone().addScaledVector(dir.normalize(), far).toArray(), v.target);
  }
  // fill the view with a rectangle of the screen (two corners, in page pixels), without turning the camera
  function zoomToBox(x0, y0, x1, y1) {
    const rc = R.domElement.getBoundingClientRect(), k = Math.max(Math.abs(x1 - x0) / rc.width, Math.abs(y1 - y0) / rc.height); if (!model || !(k > 0)) return;
    const dir = cam.getWorldDirection(new THREE.Vector3()), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    // how far away is what the rectangle shows: the nearest surface on a grid of points in it, else the turning point
    let deep = Infinity; for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { const h = hitAt(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * j / 6); if (h) deep = Math.min(deep, h.point.sub(cam.position).dot(dir)); }
    if (deep === Infinity) deep = ctl.getTarget(new THREE.Vector3()).sub(cam.position).dot(dir);
    aim(mx, my); const at = ray.ray.at(deep / ray.ray.direction.dot(dir), new THREE.Vector3());
    fly(at.clone().addScaledVector(dir, -Math.max(deep * k, ctl.minDistance)).toArray(), at.toArray());
  }
  function getCamera() { const r = n => Math.round(n * 1000) / 1000;
    return { pos: ctl.getPosition(new THREE.Vector3()).toArray().map(r), target: ctl.getTarget(new THREE.Vector3()).toArray().map(r) }; }
  function setCamera(c) { ctl.setFocalOffset(0, 0, 0, false); ctl.setLookAt(...c.pos, ...c.target, false); ctl.update(0); dirty = true; }
  function setLayer(key, on, mdl = model) { const L = mdl?.layers.get(key); if (!L) return; const set = () => { L.visible = on; L.groups.forEach(g => g.visible = on); }; if (mdl === model) look.around(set); else set(); dirty = true; }
  function setLabels(on) { labelsOn = on; dirty = true; }
  async function setControl(key, value) {
    const c = model?.controls.find(c => c.key === key); if (!c) return setMove(key, value, { glide: false });   // a door or a drawer: true, false, or how far
    if (c.type === 'timeline') { if (typeof value === 'boolean') return play(key, value); c.playing = false; c.hold = 0; c.value = inside(c, value); await showMoment(c); hooks.changed?.(); return; }   // true, false: play, pause
    c.value = c.type === 'slider' ? (c.range ? String(value).split(',').map(Number).sort((a, b) => a - b) : +value) : c.type === 'toggle' ? !!value : value;
    look.renew(); look.strip(); try { await c.fn?.(c.value); } finally { look.renew(); look.dress(); }   // the model changes its own materials and parts, not ours
    dirty = true; hooks.changed?.();
  }
  // ---------- the timeline ----------
  const timeline = key => model?.controls.find(c => c.type === 'timeline' && c.key === key);
  // show the moment. What the user switched on (a cut, hidden parts, edges) is taken off while the model changes itself, and put on again.
  // A model that has to load something for it gives a promise: the next moment waits, and only the newest one is drawn
  function showMoment(c) {
    if (c.busy) { c.again = true; return c.busy; }
    const mine = () => model?.controls.includes(c), fail = e => { c.playing = false; if (mine()) { hooks.frameError?.(e); hooks.changed?.(); } };
    const under = fn => { if (!(look.cut || look.see || look.edges || look.hiding || look.apart)) return fn(); look.renew(); look.strip(); try { return fn(); } finally { look.renew(); look.dress(); } };
    try { const r = under(() => c.fn?.(c.value));
      if (typeof r?.then === 'function') c.busy = r.then(null, fail).then(() => { c.busy = null; dirty = true; if (!mine()) return; under(() => {}); if (c.again) { c.again = false; return showMoment(c); } });
    } catch (e) { fail(e); }
    try { if (c.value != null) c.format?.(c.value); } catch (e) { c.format = undefined; fail(e); }   // the tile then uses its own words: an error there would stop the view
    dirty = true; hooks.time?.(); return c.busy;
  }
  function play(key, on) { const c = timeline(key); if (!c) return; if (on && c.value != null && c.value >= c.end) { c.value = c.start; showMoment(c); } c.hold = 0; c.playing = !!on; hooks.changed?.(); }
  function seek(key, value) { const c = timeline(key); if (!c) return; c.playing = false; c.hold = 0; c.value = inside(c, value); showMoment(c); }
  // the model changed its timeline: another storm has another length
  function updateTimeline(m, c, o) {
    const next = Object.fromEntries(['name', 'sub', 'still', 'start', 'end', 'unit', 'from', 'seconds', 'show', 'every', 'tick', 'format'].filter(k => k in o).map(k => [k, o[k]])); check({ ...c, ...next }); Object.assign(c, next);
    if (!c.show) c.playing = false; if (m !== model) return;   // still building: load() brings the moment inside
    const v = inside(c, c.value); if (v !== c.value) { c.value = v; showMoment(c); } hooks.changed?.();
  }
  function setLang(l) { lang = l; model?.root.traverse(o => { if (o.userData.isLabel) o.element.textContent = tr(o.userData.text); }); dirty = true; hooks.changed?.(); }

  function report() {
    let tris = 0, meshes = 0; model.root.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    const b = model.box, sz = b.getSize(new THREE.Vector3());
    const r = n => Math.round(n * 1000) / 1000;
    const warnings = [...model.warnings]; if (tris > 3e6) warnings.push(`${Math.round(tris / 1e6)} M triangles: will be slow, simplify or bake`);
    return { state: 'ok', path: model.dir, buildMs: model.ms, meshes, triangles: Math.round(tris),
      size_m: { x: r(sz.x), y: r(sz.y), z: r(sz.z) }, min: b.min.toArray().map(r), max: b.max.toArray().map(r),
      layers: [...model.layers.values()].map(L => L.key), views: model.views.map(v => v.key),
      controls: Object.fromEntries(model.controls.map(c => [c.key, c.value])), lang,
      items: [...new Set(model.items)], loaded: [...new Set(model.loaded)], warnings, camera: getCamera(), ...(model.moves.length ? { moving: Object.fromEntries(model.moves.map(mv => [mv.key, { now: r(mv.value), open: mv.max, unit: mv.kind === 'hinge' ? 'degrees' : 'metres' }])) } : {}), ...(look.cut ? { section: look.cut } : {}), ...(look.apart ? { exploded: look.apart } : {}), ...(look.hiding ? { parts_hidden: true } : {}) };
  }

  // ---------- turning: a drag that starts on the model turns around the spot under the mouse ----------
  // (as in SketchUp and Fusion). setOrbitPoint keeps the picture still by giving the camera a focal offset; once the
  // camera comes to rest the offset is folded back into a plain position and target, which is all the rest of the app
  // (views, saved camera, status) knows about. A drag that starts on empty space turns around the target as before.
  let gliding = false, downAt = null;   // gliding: a view is still flying in (setOrbitPoint must not run then)
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || !nav.turns(e) || e.target !== R.domElement || !ctl.enabled || gliding) return;
    const h = hitAt(e.clientX, e.clientY);
    if (!h || h.distance < ctl.minDistance || h.distance > ctl.maxDistance) return;   // outside the zoom limits the offset would not add up
    ctl.setOrbitPoint(h.point.x, h.point.y, h.point.z); downAt = [e.clientX, e.clientY];
  }, true);   // capture: before camera-controls starts the drag
  const off = new THREE.Vector3(), dir = new THREE.Vector3(), at = new THREE.Vector3();
  function fold() {
    if (ctl.getFocalOffset(off).lengthSq() < 1e-12) return;
    const d = cam.position.distanceTo(ctl.getTarget(at)); cam.getWorldDirection(dir);
    const p = cam.position.clone(), t = p.clone().addScaledVector(dir, d);
    ctl.setFocalOffset(0, 0, 0, false); ctl.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, false); ctl.update(0); dirty = true;
  }
  ctl.addEventListener('rest', () => { gliding = false; fold(); });
  // a click without a drag never brings 'rest': fold at once, or the camera keeps the offset (and the old turning point)
  addEventListener('pointerup', e => { const a = downAt; downAt = null; if (a && Math.hypot(e.clientX - a[0], e.clientY - a[1]) < 3) { ctl.update(0); fold(); } });

  // ---------- picking: what is under a screen point ----------
  const ray = new THREE.Raycaster();
  function aim(clientX, clientY) { const rc = R.domElement.getBoundingClientRect();
    ray.setFromCamera({ x: (clientX - rc.left) / rc.width * 2 - 1, y: -(clientY - rc.top) / rc.height * 2 + 1 }, cam); }
  // the nearest visible surface under a screen point (hidden layers, dimensions, glass and cut-away parts don't count)
  // whole: also what a section cut took away
  function hitAt(clientX, clientY, whole = false) {
    if (!model) return null;
    aim(clientX, clientY);
    const hits = ray.intersectObject(model.root, true).filter(h => solidHit(h, whole));
    const face = !whole && look.capHit(ray.ray); if (face && (!hits[0] || face.distance < hits[0].distance)) return face;
    return hits[0] || null;
  }
  function solidHit(h, whole) {
    if (!(h.object.isMesh) || h.object.material?.visible === false) return false;
    for (let p = h.object; p; p = p.parent) { if (!p.visible || p.name === 'dims') return false; }
    const mats = Array.isArray(h.object.material) ? h.object.material : [h.object.material];
    if (mats.some(mt => mt.transparent && mt.opacity < 0.3)) return false;   // see through glass
    const planes = R.localClippingEnabled ? mats.flatMap(mt => mt.clippingPlanes || []) : [];
    return planes.every(pl => (whole && pl === look.plane) || pl.distanceToPoint(h.point) >= 0);
  }
  // something else is between the camera and a point on a moving part
  const sight = new THREE.Raycaster(); sight.camera = cam;   // sprites and thick lines ask for it
  function blocked(p, mv) {
    const d = p.clone().sub(cam.position), far = d.length(); sight.set(cam.position, d.normalize()); sight.far = far - mv.box.getSize(new THREE.Vector3()).length() * 0.04;
    return sight.intersectObject(model.root, true).some(h => solidHit(h) && moveAt(h.object) !== mv);
  }
  const moveAt = o => { for (; o; o = o.parent) if (o.userData.move) { const mv = model.moves.find(m => m.objects.includes(o)); if (mv) return mv; } return null; };
  // a point on the screen, where it is in the model with every door shut and no part pulled away
  const realPoint = (o, v) => { const mx = look.rest(o); return mx ? v.clone().applyMatrix4(o.matrixWorld.clone().invert()).applyMatrix4(mx) : v.clone(); };
  // the point under the mouse for a measurement: a corner of the surface when one is within 12 pixels
  function snapPoint(clientX, clientY, whole = false) {
    const h = hitAt(clientX, clientY, whole); if (!h) return null; const out = v => Object.assign(v.toArray(), { real: realPoint(h.object, v).toArray() });   // real: where it is in the assembled model
    if (!h.face) return out(h.point);
    const rc = R.domElement.getBoundingClientRect(), o = h.object, p = o.geometry.attributes.position, mx = o.matrixWorld.clone(), s = new THREE.Vector3(); let best = h.point, near = 12;
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(); o.getMatrixAt(h.instanceId, m); mx.multiply(m); }
    for (const i of [h.face.a, h.face.b, h.face.c]) { const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mx); s.copy(v).project(cam); if (s.z > 1 || (!whole && look.cut && look.plane.distanceToPoint(v) < 0)) continue;   // behind the camera, or cut away
      const d = Math.hypot((s.x + 1) / 2 * rc.width + rc.left - clientX, (1 - s.y) / 2 * rc.height + rc.top - clientY); if (d < near) { near = d; best = v; } }
    return out(best);
  }
  // a measured line on the model: up to two points and a text. It stays in place when the camera moves
  const css = (cls, text, at) => { const e = document.createElement('div'); e.className = cls; e.textContent = text; const o = new THREE.CSS2DObject(e); o.position.set(...at); tools.add(o); };
  // an arrow on the cut to drag it with
  let grip = null;
  function showGrip() {
    const c = look.cut; if (!c || !model) { if (grip) { grip.removeFromParent(); grip.element.remove(); grip = null; } return; }
    if (!grip) { const e = document.createElement('div'); e.className = 'grip'; e.title = 'Drag to move the cut'; e.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2v14M5 6l4-4 4 4M5 12l4 4 4-4"/></svg>';
      grip = new THREE.CSS2DObject(e); scene.add(grip);
      e.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); e.setPointerCapture(ev.pointerId); const c0 = look.cut, x0 = ev.clientX, y0 = ev.clientY, [sx, sy] = along(c0), len = sx * sx + sy * sy || 1;
        e.onpointermove = m => { look.setCut({ at: c0.at + ((m.clientX - x0) * sx + (m.clientY - y0) * sy) / len }); showGrip(); hooks.changed?.(); };
        e.onpointerup = e.onpointercancel = u => { u.stopPropagation(); e.onpointermove = null; }; }; }
    look.box().getCenter(grip.position); grip.position[c.axis] = c.at; dirty = true;
  }
  // how many pixels, right and down, one metre along the cut's axis is on the screen, at the arrow
  function along(c) { const a = grip.position.clone(), b = a.clone(), u = model.box.getSize(new THREE.Vector3()).length() / 100; b[c.axis] += u; a.project(cam); b.project(cam);
    const v = [(b.x - a.x) / 2 * el.clientWidth / u, -(b.y - a.y) / 2 * el.clientHeight / u], metre = el.clientHeight / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / cam.position.distanceTo(grip.position);
    return Math.hypot(...v) < metre * 0.15 ? [0, -metre] : v; }   // looking along the axis: up on the screen is further
  function turnGrip() { if (!grip || !look.cut) return; const [x, y] = along(look.cut); grip.element.firstChild.style.transform = `rotate(${Math.atan2(y, x) + Math.PI / 2}rad)`; }
  function setCut(c) { hooks.flown?.(); look.setCut(c); showGrip(); dirty = true; hooks.changed?.(); }
  function setApart(a) { hooks.flown?.(); hooks.apart?.(); look.setApart(a); showGrip(); dirty = true; hooks.changed?.(); }   // marks and measured points are where the parts were
  // show the model as it was when the user drew on it. quiet: only for a picture, it goes back at once
  function setPose(p, quiet) { if (!quiet && p.apart !== look.apart) hooks.apart?.(); look.setPose(p); marks.children.forEach(g => { if (g.userData.move) holdMark(g); }); dirty = true; if (!quiet) { going.clear(); showGrip(); hooks.changed?.(); } }
  function setShown(what, keys) { hooks.flown?.(); if (what === 'hide') look.hide(keys); else if (what === 'only') look.isolate(keys[0]); else look.showAll(); dirty = true; hooks.changed?.(); }
  // where a selected thing is on the screen now: a door may have moved since it was clicked
  const boxNow = h => { const mv = h._move && model.moves.find(m => m.key === h._move); return mv ? mv.box.clone().applyMatrix4(look.frame(mv)) : h._box; };
  const boxOf = p => p.box.clone().translate(look.pulled(p));
  // fill the view with some parts, seen from where the camera is now
  function flyTo(boxes) { const b = new THREE.Box3(); boxes.forEach(x => b.union(x)); if (b.isEmpty()) return; const v = defaultView(b), t = new THREE.Vector3(...v.target), far = Math.max(t.distanceTo(new THREE.Vector3(...v.pos)), ctl.minDistance);
    fly(t.clone().addScaledVector(ctl.getPosition(new THREE.Vector3()).sub(ctl.getTarget(new THREE.Vector3())).normalize(), far).toArray(), v.target); }
  function showMeasure(pts = [], text = '') {
    tools.children.slice().forEach(o => { tools.remove(o); o.element?.remove(); o.geometry?.dispose(); o.material?.dispose(); });
    pts.forEach(p => css('mdot', '', p));
    if (pts.length === 2) { const l = new THREE.Line2(new THREE.LineGeometry().setPositions(pts.flat()), new THREE.LineMaterial({ color: '#2A5FFF', linewidth: 3, depthTest: false, transparent: true })); l.renderOrder = 1000; tools.add(l);
      css('lb dm', text, pts[0].map((v, i) => (v + pts[1][i]) / 2)); }
    dirty = true;
  }
  function pick(clientX, clientY) {
    const h = hitAt(clientX, clientY); if (!h) return null;
    const o = h.object, r = n => Math.round(n * 1000) / 1000;
    // where it was made: per triangle range for baked meshes, else per mesh
    let src = o.userData.src, box = new THREE.Box3(), own = null;   // own: the box in the mesh's own coordinates
    const ranges = o.userData.srcRanges;
    if (ranges && h.faceIndex != null) {
      const k = ranges.findIndex((x, i) => h.faceIndex >= x[0] && (i === ranges.length - 1 || h.faceIndex < ranges[i + 1][0]));
      if (k >= 0) { src = ranges[k][1] || src; const a = ranges[k][0], b = k + 1 < ranges.length ? ranges[k + 1][0] : o.geometry.attributes.position.count / 3;
        const p = o.geometry.attributes.position, v = new THREE.Vector3(); for (let i = a * 3; i < b * 3; i++) box.expandByPoint(v.fromBufferAttribute(p, i)); own = box.clone(); box.applyMatrix4(o.matrixWorld); }
    } else if (o.isInstancedMesh && h.instanceId != null) {
      o.geometry.computeBoundingBox(); const mx = new THREE.Matrix4(); o.getMatrixAt(h.instanceId, mx);
      own = o.geometry.boundingBox.clone().applyMatrix4(mx); box.copy(own).applyMatrix4(o.matrixWorld);
    } else box.setFromObject(o);
    let layerKey = null, item = null; const chain = [];
    for (let p = o; p && p !== model.root; p = p.parent) { if (p.userData.layer && !layerKey) layerKey = p.userData.layer; if (p.userData.item && !item) item = p.userData.item; if (p.name) chain.unshift(p.name); }
    const mt = Array.isArray(o.material) ? o.material[h.face?.materialIndex ?? 0] : o.material;
    const n = h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : null;
    // an exploded part or an open door is told and measured where it belongs; _box is where it is on the screen
    const part = look.partOf(o), rest = look.rest(o), mv = moveAt(o); h.point.copy(realPoint(o, h.point)); if (rest && !own) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); own = o.geometry.boundingBox; }
    const real = rest ? own.clone().applyMatrix4(rest) : box, bs = real.getSize(new THREE.Vector3());
    return { _part: part, _merged: part?.merged && !item && !mv, _move: mv?.key, src, layer: layerKey, item, path: chain.join(' / '), instance: o.isInstancedMesh ? h.instanceId : undefined,
      point: h.point.toArray().map(r), normal: n?.toArray().map(r), color: mt?.color ? '#' + mt.color.getHexString() : null,
      box: { min: real.min.toArray().map(r), max: real.max.toArray().map(r), size: bs.toArray().map(r) }, _box: box };
  }
  const holdMark = g => { const mv = model?.moves.find(m => m.key === g.userData.move); if (mv) g.matrix.copy(look.frame(mv)); g.matrixWorldNeedsUpdate = true; };
  function mark(sel, add) {
    if (!add) clearSelection();
    const mv = sel?._move && model.moves.find(m => m.key === sel._move);
    if (mv) { const g = new THREE.Group(); g.matrixAutoUpdate = false; g.userData.move = mv.key; marks.add(g); outline(mv.box, g); holdMark(g); }   // the outline goes along with the door
    else if (sel?._box) outline(sel._box, marks);
    dirty = true;
  }
  function outline(box, to) {
    const h = new THREE.Box3Helper(box.clone().expandByScalar(size * 0.002), new THREE.Color('#ff2d55')); h.material.depthTest = false; h.renderOrder = 999; to.add(h);
      const f = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ff2d55', transparent: true, opacity: 0.18, depthTest: false }));   // tinted fill so it reads at any size
      box.getCenter(f.position); box.getSize(f.scale).addScalar(size * 0.004); f.renderOrder = 998; to.add(f);
  }
  function clearSelection() { marks.children.slice().forEach(h => { marks.remove(h); h.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }); dirty = true; }

  // ---------- doors, lids and drawers ----------
  const going = new Map();   // key -> { mv, from, to, t0 }: parts on their way
  const handles = createHandles({ THREE, el, canvas: R.domElement, cam, look, getModel: () => model, blocked, tr, flip,
    set: (key, v) => setMove(key, v, { glide: false, drag: true }), done: key => { hooks.moved?.(key, true); hooks.changed?.(); } });
  const placeMoves = () => { look.repose(); marks.children.forEach(g => { if (g.userData.move) holdMark(g); }); dirty = true; };
  // value: true (open), false (shut), or degrees / metres. drag: more is to come
  function setMove(key, value, { glide = true, drag = false } = {}) {
    const mv = model?.moves.find(m => m.key === key), to = value === true ? mv?.max : value === false ? 0 : +value; if (!mv || !Number.isFinite(to)) return;
    hooks.flown?.(); going.delete(key);
    if (glide && !matchMedia('(prefers-reduced-motion: reduce)').matches) { going.set(key, { mv, from: mv.value, to: between(mv, to), t0: performance.now() }); return; }
    mv.value = between(mv, to); placeMoves(); hooks.moved?.(key, !drag); if (!drag) hooks.changed?.();
  }
  function flip(key) { const mv = model?.moves.find(m => m.key === key); if (mv) setMove(key, (going.get(key)?.to ?? mv.value) <= mv.max / 2); }
  function resetMoves() { model?.moves.forEach(mv => { if (mv.value !== mv.home || going.has(mv.key)) setMove(mv.key, mv.home); }); }
  function glideMoves(now) {
    const ended = []; for (const [key, g] of going) { const k = Math.min(1, Math.max(0, now - g.t0) / 450); g.mv.value = g.from + (g.to - g.from) * (1 - (1 - k) ** 3); if (k === 1) { g.mv.value = g.to; ended.push(key); } }
    const keys = [...going.keys()]; ended.forEach(k => going.delete(k)); placeMoves(); keys.forEach(k => hooks.moved?.(k, ended.includes(k))); if (ended.length) hooks.changed?.();
  }

  // ---------- picture of the stage, labels included (for thumbnails and for Claude Code) ----------
  // a picture of a named view as the user would see it (roof lifted etc.), then everything is put back
  async function snapshotView({ view, width, labels = true } = {}) {
    const cam = getCamera(), ctl = model.controls.map(c => [c.key, JSON.stringify(c.value)]), lay = [...model.layers].map(([k, L]) => [k, L.visible]);
    goView(view, true, { quiet: true }); await new Promise(r => setTimeout(r, 60));
    const out = snapshot({ width, labels });
    for (const [k, v] of ctl) { const c = model.controls.find(c => c.key === k); if (c && !c.playing && JSON.stringify(c.value) !== v) { const o = JSON.parse(v); await setControl(k, Array.isArray(o) ? o.join(',') : o); } }
    for (const [k, on] of lay) setLayer(k, on);
    setCamera(cam); hooks.changed?.(); return out;
  }
  function snapshot({ view, width, labels = true, overlay } = {}) {
    const saved = getCamera();
    if (view !== undefined) goView(view, true, { cameraOnly: true });
    const src = R.domElement, k = src.width / el.clientWidth;
    let out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
    const c = out.getContext('2d'), shoot = () => { render(); c.drawImage(src, 0, 0); };
    if (labels) shoot(); else { tools.visible = false; if (grid) grid.visible = true; try { look.bare(shoot); } finally { tools.visible = true; if (grid) grid.visible = gridOn; } }   // a card picture: no measurement, no cut, always the grid
    if (labels) { const er = el.getBoundingClientRect();
      labelsEl.querySelectorAll('.lb').forEach(e => { if (e.style.display === 'none') return; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        if (r.width === 0 || r.right < er.left || r.left > er.right || r.bottom < er.top || r.top > er.bottom) return;
        c.fillStyle = cs.backgroundColor; c.beginPath(); c.roundRect((r.left - er.left) * k, (r.top - er.top) * k, r.width * k, r.height * k, 3 * k); c.fill();
        c.fillStyle = cs.color; c.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`; c.textBaseline = 'middle';
        c.fillText(e.textContent, (r.left - er.left + parseFloat(cs.paddingLeft)) * k, (r.top - er.top + r.height / 2) * k); }); }
    if (overlay) c.drawImage(overlay, 0, 0, out.width, out.height);
    if (width && width < out.width) { const s = document.createElement('canvas'); s.width = width; s.height = Math.round(out.height * width / out.width);
      s.getContext('2d').drawImage(out, 0, 0, s.width, s.height); out = s; }
    if (view !== undefined) setCamera(saved);
    dirty = true; return out;
  }

  // a small picture of one imported file (a card in the Elements list), without touching the open model
  async function picture(dir, file, width = 256) {
    const url = `${base}${dir}/${file}`, out = document.createElement('canvas'), c = out.getContext('2d'); out.width = width; out.height = Math.round(width * 0.78);
    c.fillStyle = BG; c.fillRect(0, 0, out.width, out.height);
    const cover = (img, w, h, k) => c.drawImage(img, (out.width - w * k) / 2, (out.height - h * k) / 2, w * k, h * k);
    if (file.endsWith('.json')) {
      const meta = await fetch(url).then(r => r.json());
      if (meta.image) { const img = new Image(); img.src = url.replace(/[^/]+$/, meta.image); await img.decode(); cover(img, img.width, img.height, Math.min(out.width / img.width, out.height / img.height)); return out; }
      const bin = new Float32Array(await fetch(url.replace(/\.json$/, '.bin')).then(r => r.arrayBuffer())), [w, h] = meta.size_m, k = Math.min(out.width / w, out.height / h) * 0.92;
      const X = x => out.width / 2 + (x - w / 2) * k, Y = y => out.height / 2 - (y - h / 2) * k; c.strokeStyle = '#2b2a28'; c.lineWidth = 0.7; c.beginPath();
      for (const L of meta.layers) if (L.visible) for (let i = L.offset * 2, end = i + L.segments * 4; i < end; i += 4) { c.moveTo(X(bin[i]), Y(bin[i + 1])); c.lineTo(X(bin[i + 2]), Y(bin[i + 3])); }
      c.stroke(); return out;
    }
    const root = (await glb.loadAsync(url)).scene, s = new THREE.Scene(), v = cam.clone(), b = new THREE.Box3().setFromObject(root), ball = b.getBoundingSphere(new THREE.Sphere()), r = ball.radius || 1;
    s.background = new THREE.Color(BG); s.environment = scene.environment; s.environmentIntensity = 0.6; const key = new THREE.DirectionalLight('#fff6ea', 0.8 * Math.PI); key.position.set(-0.5, 1.1, 0.85);
    s.add(root, key, new THREE.HemisphereLight('#f4f6f8', '#a9a9a4', 0.5));
    const src = R.domElement, k = Math.max(out.width / src.width, out.height / src.height);   // the picture is the middle of the view: the part must fit in what is left of it
    v.position.copy(ball.center).addScaledVector(new THREE.Vector3(0.55, 0.42, 0.72).normalize(), r / Math.sin(THREE.MathUtils.degToRad(v.fov) / 2) / Math.min(1, out.height / (src.height * k), out.width / (src.height * k)));
    v.near = r / 50; v.far = r * 60; v.lookAt(ball.center); v.updateProjectionMatrix();
    R.render(s, v); cover(src, src.width, src.height, k);
    render(); dispose(root); return out;   // the open model is back before the browser shows a frame
  }

  // ---------- render loop (renders only when something moved) ----------
  function render() {
    if (model) model.root.traverse(o => { if (!o.userData.isLabel) return;
      let vis = !look.apart && (labelsOn || o.userData.style === 'dm'); for (let p = o.parent; p && vis; p = p.parent) if (!p.visible) vis = false;
      if (vis && o.userData.when) { try { vis = !!o.userData.when(); } catch { vis = false; } }
      o.visible = vis; });
    R.render(scene, cam); look.after(); turnGrip(); LR.render(scene, cam); handles.update();
  }
  const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h); LR.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; };
  new ResizeObserver(resize).observe(el); resize();
  let last = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);   // first: an error further down must not stop the view for good
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (ctl.update(dt)) dirty = true;
    if (model?.frames.length && !look.apart) {   // an exploded model stands still: a turning part would carry its offset round
      model.frames = model.frames.filter(f => { try { f(dt, now / 1000); return true; } catch (e) { hooks.frameError?.(e); return false; } }); dirty = true; }
    if (model && !look.apart) for (const c of model.controls) if (c.playing && !c.busy && advance(c, dt)) showMoment(c);
    if (going.size) glideMoves(now);
    if (dirty) { dirty = false; render(); }
    handles.check();
  }
  requestAnimationFrame(tick);

  return { setMove, flip, resetMoves, move: key => model?.moves.find(m => m.key === key), handles: { get symbols() { return handles.symbols; }, set symbols(v) { handles.symbols = v; dirty = true; }, state(key, busy) { handles.state(key, busy); dirty = true; } },
    load, goView, fly, lookFrom, zoomToBox, snapPoint, showMeasure, nav, look, setApart, setPose, boxOf, boxNow, setShown, flyTo, setCut, setSee(on) { look.setSee(on); dirty = true; }, setGhost(on) { look.setGhost(on); dirty = true; }, setEdges(on) { look.setEdges(on); dirty = true; }, setGrid(on) { gridOn = on; if (grid) grid.visible = on; dirty = true; }, get gridOn() { return gridOn; }, getCamera, setCamera, setLayer, setLabels, setControl, play, seek, setLang, tr, pick, mark, clearSelection, snapshot, snapshotView, picture, report,
    get model() { return model; }, get labelsOn() { return labelsOn; }, get lang() { return lang; },
    set onChanged(f) { hooks.changed = f; }, set onTime(f) { hooks.time = f; }, set onFlown(f) { hooks.flown = f; }, set onApart(f) { hooks.apart = f; }, set onMoved(f) { hooks.moved = f; }, set onFrameError(f) { hooks.frameError = f; },
    enableControls(on) { ctl.enabled = on; }, THREE, scene, camera: cam, controls: ctl, renderer: R };
}

// "file.js:12:5" from an error's stack, for the first frame inside the workspace
export function whereFrom(e, base = '/ws/') {
  if (e.where) return e.where;
  const m = String(e.stack || '').match(new RegExp(base.replace(/\//g, '\\/') + '([^?\\s:)]+)(?:\\?[^:\\s)]*)?:(\\d+):(\\d+)'));
  return m ? `${m[1]}:${m[2]}:${m[3]}` : '';
}
