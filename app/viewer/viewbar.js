// The bar at the top right and its panels. Views: Home, Fit, a cube to look from a side, the model's own views and views
// the user saved (views.json in the model's folder). Explode: parts pulled apart. Section: a cut through the model. Display: see-through, edges, grid.
// Reset takes all of it back. Also the Settings dialog with the camera controls.
import { PRESETS } from './navigation.js';

const SIDES = { Front: [0, 0, 1], Back: [0, 0, -1], Left: [-1, 0, 0], Right: [1, 0, 0], Top: [0, 1, 0] };

export function createViewbar({ stage, bar, panel, cube, settings, hint, getPath, esc, onView, moveCut, toast }) {
  const shell = panel; panel = shell.firstElementChild;   // the shell slides open and shut, the panel is what is in it
  let views = [], saved = [], dir = null, active = null, open = null, naming = false, asked = 0;

  // ---------- the cube: turns with the camera, a click on a side looks from there ----------
  // (Three's own ViewHelper flies the camera itself, past camera-controls, so it can't be used here)
  cube.innerHTML = `<div class="cb">${Object.keys(SIDES).map(s => `<button data-side="${s}" class="cf ${s.toLowerCase()}">${s}</button>`).join('')}</div>`;
  const turn = () => { if (cube.hidden) return; stage.camera.updateMatrixWorld(); const m = stage.camera.matrixWorldInverse.elements;   // CSS counts y downwards
    cube.firstChild.style.transform = `matrix3d(${[m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1].map(n => n.toFixed(5))})`; };
  stage.controls.addEventListener('update', turn);
  cube.onclick = e => { const s = e.target.dataset.side; if (s) { stage.lookFrom(SIDES[s]); mark(null); } };
  const kept = () => localStorage.getItem('keepcube') === '1';

  // ---------- the panel ----------
  function draw() {
    if (open === 'section' && !stage.look.cut) open = null;
    const was = shell.hidden ? 0 : shell.offsetHeight, turned = open !== drawn; drawn = open;
    drawBar(); if (open) { slide?.cancel(); slide = null; shell.hidden = false; shell.classList.toggle('long', open === 'views'); } cube.hidden = !stage.model || !(open === 'views' || kept()); turn();
    if (open) ({ views: drawViews, section: drawSection, explode: drawExplode, display: drawDisplay })[open]();
    if (turned) glide(was);
  }
  // from the height it had to the height it needs; a shut panel is hidden when it has arrived
  let drawn = null, slide = null;
  function glide(was) {
    const h = open ? shell.offsetHeight : 0; if (!was && !h) { if (!open) shell.hidden = true; return; }   // nothing to see, e.g. another tab is open
    const at = (h, on) => ({ height: h + 'px', minHeight: 0, opacity: on ? 1 : 0, marginTop: on ? 0 : '-8px' });
    slide?.cancel(); slide = shell.animate([at(was, was), at(h, h)], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const mine = slide; mine.onfinish = () => { if (slide !== mine) return; slide = null; if (!open) shell.hidden = true; };
  }
  function drawViews() {
    const row = (attr, name, on, x = '') => `<div class="vr"><button class="vrow" ${attr} aria-pressed="${on}">${esc(name)}</button>${x}</div>`;
    panel.innerHTML = `<div class="vr"><button class="vrow" data-a="home">Home<kbd>0</kbd></button></div><div class="vr"><button class="vrow" data-a="fit">Fit<kbd>F</kbd></button></div>
      <button class="cbx" data-a="keep" aria-pressed="${kept()}"><i></i>Keep cube on screen</button>
      ${views.length ? `<div class="gh">Views of this model</div><div class="sc">${views.map(v => row(`data-v="${esc(v.key ?? '')}"`, stage.tr(v.name), active === (v.key ?? ''))).join('')}</div>` : ''}
      <div class="gh">Saved views</div><div class="sc">${saved.map((v, i) => row(`data-s="${i}"`, v.name, active === 's' + i, `<button class="vx" data-x="${i}" title="Remove this saved view">×</button>`)).join('')}</div>
      ${naming ? `<input class="ren" maxlength="60" value="View ${saved.length + 1}">` : '<button class="vrow" data-a="save">+ Save this view</button>'}`;
    const inp = panel.querySelector('input'); if (!inp) return;
    inp.focus(); inp.select();
    const done = ok => { if (!naming) return; naming = false; if (ok && inp.value.trim()) store({ add: { name: inp.value.trim(), ...stage.getCamera() } }); draw(); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);   // as when a card is renamed: only Escape cancels
  }
  // which buttons have something switched on; Reset is always there, so the bar keeps its size
  function drawBar() {
    const k = stage.look, shown = !!(k.see || k.edges || !stage.gridOn || !stage.handles.symbols), moved = !!stage.model?.moves.some(mv => mv.value !== mv.home);
    if (!bar.children.length) bar.innerHTML = '<button class="chip" data-reset title="Everything back: parts, doors, cut, display">Reset</button>' +
      [['views', 'Views', 'Views, view cube, saved views'], ['explode', 'Explode', 'Pull the parts apart (Shift + E)'], ['section', 'Section', 'Cut through the model (X)'], ['display', 'Display', 'See-through, edges, grid (Shift + T)']].map(([p, n, t]) => `<button class="chip" data-p="${p}" title="${t}">${n}</button>`).join('');
    const on = { explode: !!k.apart, section: !!k.cut, display: shown };   // the buttons stay the same elements: one may be pressed right now
    for (const b of bar.children) { const p = b.dataset.p; if (!p) b.disabled = !(k.cut || k.apart || k.hiding || moved || shown); else { b.classList.toggle('set', !!on[p]); b.setAttribute('aria-pressed', open === p); } }
  }
  // ---------- section: the position counts from the model's left, bottom or back edge ----------
  const unit = () => { const [a, b] = stage.look.range(stage.look.cut.axis); return b - a >= 1 ? ['m', 1, 3] : ['mm', 1000, 1]; };
  const box = (a, n, on) => `<button class="cbx" data-a="${a}" aria-pressed="${on}"><i></i>${n}</button>`;
  function drawSection() {
    const c = stage.look.cut;
    panel.innerHTML = `<div class="r"><span>Position</span><span><input class="num" type="number" step="any"> <small></small></span></div>
      <div class="track"><input type="range" min="0" max="1000"></div>
      <div class="chips axes">${[['x', 'X side'], ['y', 'Y height'], ['z', 'Z depth']].map(([k, n]) => `<button class="chip" data-axis="${k}" aria-pressed="${c.axis === k}">${n}</button>`).join('')}</div>
      <div class="chips"><button class="chip" data-a="movecut" title="Click a point on the model: the cut goes there">Move cut</button><button class="chip" data-a="flip" title="Show the other half">Flip</button><button class="chip" data-a="nocut">Remove cut</button></div>${box('ghost', 'Show the cut-off part', stage.look.ghost)}`;
    const [num, bar] = panel.querySelectorAll('input'), go = v => { const [a] = stage.look.range(stage.look.cut.axis); stage.setCut({ at: a + v }); };
    num.onchange = () => { if (num.value !== '' && Number.isFinite(+num.value)) go(+num.value / unit()[1]); num.blur(); sync(); }; num.onkeydown = e => { if (e.key === 'Enter') num.blur(); if (e.key === 'Escape') { num.value = ''; num.blur(); } e.stopPropagation(); };
    bar.oninput = () => { const [a, b] = stage.look.range(stage.look.cut.axis); go((b - a) * bar.value / 1000); };
    sync();
  }
  function drawExplode() {
    panel.innerHTML = `<div class="r"><span>Amount</span><output></output></div><div class="track"><input type="range" min="0" max="100"></div>`;
    const bar = panel.querySelector('input'), show = () => { const v = Math.round(stage.look.apart * 100); panel.querySelector('output').textContent = v + ' %'; bar.value = v; bar.parentElement.style.setProperty('--lo', v + '%'); bar.parentElement.style.setProperty('--hi', '100%'); };
    bar.oninput = () => { stage.setApart(bar.value / 100); show(); }; show();
  }
  function drawDisplay() {
    panel.innerHTML = `<div class="chips"><button class="chip" data-a="solid" aria-pressed="${!stage.look.see}">Solid</button><button class="chip" data-a="see" aria-pressed="${stage.look.see}">Transparent</button></div>${box('edges', 'Show edges', stage.look.edges)}${box('grid', 'Floor grid', stage.gridOn)}${stage.model?.moves.length ? box('moving', 'Moving parts', stage.handles.symbols) : ''}`;
  }
  // the cut moved (slider, arrow, a reload): the numbers follow, the panel is not rebuilt, so a drag on the slider goes on
  function sync() {
    drawBar(); if (open !== 'section') return; const c = stage.look.cut; if (!c) { open = null; return draw(); }
    const [num, bar] = panel.querySelectorAll('input'), [a, b] = stage.look.range(c.axis), [u, k, d] = unit();
    if (document.activeElement !== num) num.value = +((c.at - a) * k).toFixed(d); num.nextElementSibling.textContent = u;
    bar.value = (c.at - a) / (b - a || 1) * 1000; bar.parentElement.style.setProperty('--lo', bar.value / 10 + '%'); bar.parentElement.style.setProperty('--hi', '100%');
    panel.querySelectorAll('[data-axis]').forEach(x => x.setAttribute('aria-pressed', x.dataset.axis === c.axis));
  }
  function toggle(p) {
    if (!stage.model) return; naming = false;
    if (p === 'section' && open !== p && !stage.look.cut) stage.setCut({});   // before the panel opens: it shows the cut
    if (p === 'explode' && open !== p && !stage.look.apart) { if (stage.look.single) toast('This model is one part: there is nothing to pull apart', 3500); stage.setApart(0.5); }
    open = open === p ? null : p; draw();
  }
  function reset() { stage.setCut(null); stage.setApart(0); stage.setShown('all'); stage.setSee(false); stage.setEdges(false); stage.setGrid(true); stage.resetMoves(); stage.handles.symbols = true; draw(); }
  // the server adds or removes one view and answers with the list: another window may have saved views too
  async function store(change) {
    const at = dir, r = await fetch(`/api/views?path=${encodeURIComponent(at)}`, { method: 'POST', body: JSON.stringify(change) }).then(r => r.json()).catch(e => ({ error: e.message }));
    if (r.error) return toast(`Saved views: ${r.error}`, 6000);
    if (dir === at) { saved = r; active = change.add ? 's' + (r.length - 1) : null; if (!naming) draw(); }
  }
  function mark(key) { active = key; if (!naming) draw(); }
  bar.onclick = e => { const d = e.target.closest('button')?.dataset; if (!d) return; if ('reset' in d) reset(); else toggle(d.p); };
  panel.onclick = e => { const b = e.target.closest('button'), d = b?.dataset; if (!b) return;
    if (d.a === 'home') home(); if (d.a === 'fit') fit();
    if (d.a === 'keep') { localStorage.setItem('keepcube', kept() ? '0' : '1'); draw(); }
    if (d.a === 'save') { naming = true; draw(); }
    if (d.axis) stage.setCut({ axis: d.axis });
    if (d.a === 'flip') stage.setCut({ flip: !stage.look.cut.flip });
    if (d.a === 'movecut') moveCut();
    if (d.a === 'ghost') { stage.setGhost(!stage.look.ghost); b.setAttribute('aria-pressed', stage.look.ghost); }
    if (d.a === 'nocut') { stage.setCut(null); open = null; draw(); }
    if (d.a === 'solid' || d.a === 'see') { stage.setSee(d.a === 'see'); draw(); }
    if (d.a === 'edges') { stage.setEdges(!stage.look.edges); draw(); } if (d.a === 'grid') { stage.setGrid(!stage.gridOn); draw(); } if (d.a === 'moving') { stage.handles.symbols = !stage.handles.symbols; draw(); }
    if ('v' in d) onView(d.v);
    if ('s' in d) { const v = saved[+d.s]; stage.fly(v.pos, v.target); mark('s' + d.s); }
    if ('x' in d) store({ remove: saved[+d.x] }); };
  function home() { if (stage.model) onView(views[0]?.key ?? ''); }
  function fit() { stage.lookFrom(); mark(null); }

  // ---------- settings: camera controls ----------
  function drawSettings() {
    const p = PRESETS[stage.nav.preset];
    settings.querySelector('[data-body]').innerHTML = `<div class="g3">${[['Turn', p.rotate], ['Move', p.pan], ['Zoom', p.zoom]].map(([n, t]) => `<div><b>${n}</b>${esc(t)}</div>`).join('')}</div>
      <div class="chips">${Object.entries(PRESETS).map(([k, x]) => `<button class="chip" data-preset="${k}" aria-pressed="${k === stage.nav.preset}">${esc(x.name)}</button>`).join('')}</div>
      <p>${p.mouse ? 'This set needs a mouse with a middle button (or a wheel that clicks). On a trackpad, use Standard or Claude.' : 'Works with a mouse and with a trackpad.'}</p>`;
    hint.textContent = p.hint;
  }
  settings.onclick = e => { if (e.target === settings || e.target.closest('[data-close]')) settings.hidden = true;
    const k = e.target.dataset.preset; if (k) { stage.nav.preset = k; drawSettings(); } };
  drawSettings(); draw();

  return {
    home, fit, toggle, sync, cutAt(p) { const c = stage.look.cut; if (c) stage.setCut({ at: p['xyz'.indexOf(c.axis)] }); },
    showSettings() { drawSettings(); settings.hidden = false; },
    // a model was opened or rebuilt
    async build(path, key) {
      if (path !== dir) { dir = path; saved = []; naming = false; if (open === 'explode' || open === 'section') open = null; }
      views = stage.model.views; if (key !== undefined) active = key; if (!naming) draw();
      const n = ++asked, list = await fetch(`/api/views?path=${encodeURIComponent(path)}`).then(r => r.json()).catch(e => ({ error: e.message }));
      if (n !== asked || path !== getPath()) return; if (list.error) return toast(`Saved views: ${list.error}`, 6000);
      saved = list; if (!naming) draw();
    },
    moved(from, to) { if (dir === from) dir = to; },
    redraw() { if (!naming) draw(); },
    show: mark,   // the app or Claude switched to one of the model's views
    close() { if (!settings.hidden) { settings.hidden = true; return true; } if (open) { open = null; draw(); return true; } return false; },
  };
}
