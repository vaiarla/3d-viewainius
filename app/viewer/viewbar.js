// The bar at the top right and its Views panel: Home, Fit, a cube to look from a side, the model's own views and
// views the user saved (views.json in the model's folder). Also the Settings dialog with the camera controls.
import { PRESETS } from './navigation.js';

const SIDES = { Front: [0, 0, 1], Back: [0, 0, -1], Left: [-1, 0, 0], Right: [1, 0, 0], Top: [0, 1, 0] };

export function createViewbar({ stage, bar, panel, cube, settings, hint, getPath, esc, onView, toast }) {
  let views = [], saved = [], dir = null, active = null, open = false, naming = false, asked = 0;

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
    bar.innerHTML = `<button class="chip" data-p="views" aria-pressed="${open}" title="Views, view cube, saved views">Views</button>`;
    panel.hidden = !open; cube.hidden = !stage.model || !(open || kept()); turn();
    if (!open) return;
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
  // the server adds or removes one view and answers with the list: another window may have saved views too
  async function store(change) {
    const at = dir, r = await fetch(`/api/views?path=${encodeURIComponent(at)}`, { method: 'POST', body: JSON.stringify(change) }).then(r => r.json()).catch(e => ({ error: e.message }));
    if (r.error) return toast(`Saved views: ${r.error}`, 6000);
    if (dir === at) { saved = r; active = change.add ? 's' + (r.length - 1) : null; if (!naming) draw(); }
  }
  function mark(key) { active = key; if (!naming) draw(); }
  bar.onclick = e => { if (e.target.closest('[data-p]')) { open = !open; naming = false; draw(); } };
  panel.onclick = e => { const b = e.target.closest('button'), d = b?.dataset; if (!b) return;
    if (d.a === 'home') home(); if (d.a === 'fit') fit();
    if (d.a === 'keep') { localStorage.setItem('keepcube', kept() ? '0' : '1'); draw(); }
    if (d.a === 'save') { naming = true; draw(); }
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
    home, fit, showSettings() { drawSettings(); settings.hidden = false; },
    // a model was opened or rebuilt
    async build(path, key) {
      if (path !== dir) { dir = path; saved = []; naming = false; }
      views = stage.model.views; if (key !== undefined) active = key; if (!naming) draw();
      const n = ++asked, list = await fetch(`/api/views?path=${encodeURIComponent(path)}`).then(r => r.json()).catch(e => ({ error: e.message }));
      if (n !== asked || path !== getPath()) return; if (list.error) return toast(`Saved views: ${list.error}`, 6000);
      saved = list; if (!naming) draw();
    },
    moved(from, to) { if (dir === from) dir = to; },
    redraw() { if (!naming) draw(); },
    show: mark,   // the app or Claude switched to one of the model's views
    close() { if (!settings.hidden) { settings.hidden = true; return true; } if (open) { open = false; draw(); return true; } return false; },
  };
}
