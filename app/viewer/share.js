// The Share window (right-click a card: whole model, shape or picture, saved in Downloads) and the question before a shared
// model from somebody else is opened. What goes into the file and what is refused: app/share.mjs.
import { modelGLB } from './export.js';

const size = n => n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const EXTRAS = { originals: ['Original drawings', 'The CAD files you dropped in'], extra: ['Other files', 'The model does not load them'], notes: ['Work log and notes', ''] };

export function createShare({ el, stage, THREE, esc, toast, show }) {
  let now = null, busy = false;   // now: { path, plan, format, extras } or { opening }
  const post = (url, body) => fetch(url, { method: 'POST', body }).then(r => r.json()).catch(e => ({ error: e.message }));
  function close() { if (busy) return false; if (el.hidden) return false; if (now?.opening) post(`/api/shared/cancel?id=${now.opening.id}`); el.hidden = true; now = null; return true; }
  const box = (title, sub, html, go) => { el.innerHTML = `<div class="pbox float" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="st">${esc(title)}</div>${sub ? `<div class="ss">${esc(sub)}</div>` : ''}${html}<div class="sf"><span class="ss" data-size></span><button class="hbtn" data-close>Cancel</button><button class="hbtn go" data-go>${go}</button></div></div>`; el.hidden = false; };

  // ---------- share ----------
  async function share(path) {
    const plan = await fetch(`/api/share?path=${encodeURIComponent(path)}`).then(r => r.json()).catch(e => ({ error: e.message })); if (plan.error) return toast(plan.error, 6000);
    now = { path, plan, format: 'vwns', extras: new Set() };
    const op = (k, name, text) => `<button class="op" role="radio" data-f="${k}"><i></i><span><b>${name}</b><small>${text}</small></span></button>`;
    const row = (name, bytes, key, tip = '') => `<button class="cbx" ${key ? `data-x="${key}"` : 'disabled aria-pressed="true"'} title="${esc(tip)}"><i></i>${esc(name)}<small>${size(bytes)}</small></button>`;
    box(`Share ${plan.name}`, '', `<div role="radiogroup" aria-label="Format">${op('vwns', 'Whole model (.vwns)', 'For someone with 3D Viewainius. Everything works: options, doors, timeline. They can change it with Claude.')}${op('glb', 'Shape only (.glb)', 'For Blender and many other 3D programs. As it looks now: no options, no timeline.')}${op('png', 'Picture (.png)', 'The current view, with labels.')}</div>
      <div data-in><div class="gh">What goes in</div>${row('Model and its data', plan.model)}${plan.items.length ? row(`${count(plan.items.length, 'library item', 'library items')} it uses`, plan.itemBytes, '', plan.items.join(', ')) : ''}${Object.entries(EXTRAS).filter(([k]) => plan[k].files).map(([k, [n, t]]) => row(k === 'extra' ? `${n}: ${plan[k].names.join(', ')}` : n, plan[k].bytes, k, t || plan[k].names.join(', '))).join('')}</div>`, 'Save in Downloads');
    draw(); el.querySelector('[data-go]').focus();
  }
  function draw() {
    el.querySelectorAll('.op').forEach(b => b.setAttribute('aria-checked', b.dataset.f === now.format)); el.querySelectorAll('[data-x]').forEach(b => b.setAttribute('aria-pressed', now.extras.has(b.dataset.x)));
    const whole = now.format === 'vwns', p = now.plan; el.querySelector('[data-in]').hidden = !whole;
    el.querySelector('[data-size]').textContent = whole ? `${size(p.model + p.itemBytes + [...now.extras].reduce((n, k) => n + p[k].bytes, 0))} or less` : '';   // the zip makes most of it smaller
  }
  async function save() {
    const { path, plan, format, extras } = now; let r, left = '';
    if (format === 'vwns') r = await post(`/api/share?path=${encodeURIComponent(path)}&extras=${[...extras]}`);
    else {
      await show(path); let blob;   // both show the open model, as the user sees it
      if (format === 'png') blob = await new Promise(ok => stage.snapshot().toBlob(ok, 'image/png'));
      else { const see = stage.look.see; if (see) stage.setSee(false); let made; try { made = modelGLB(THREE, stage.model.root); } finally { if (see) stage.setSee(true); } const g = await made; blob = g.blob; left = g.left.length ? ` Left out: ${g.left.join(', ')}.` : ''; }   // see-through is only for the screen
      r = await post(`/api/share/save?type=${format}&name=${encodeURIComponent(plan.name)}`, blob);
    }
    if (r.error) throw new Error(r.error); toast(`Saved in Downloads: ${r.name} (${size(r.bytes)}).${left}`, left ? 10000 : 6000);
  }

  // ---------- open one from somebody else ----------
  async function receive(file) {
    if (busy) return; close(); toast(`Reading ${file.name}…`); const r = await post('/api/shared', file); if (r.error) return toast(`${file.name}: ${r.error}`, 9000); toast(`${file.name} is read`, 1);
    now = { opening: r }; const n = s => r.items.filter(i => i.state === s).length, parts = [[n('new'), 'new'], [n('same'), 'you already have'], [n('other'), 'with a name you use for something else: yours stay, these get a new name']].filter(([k]) => k).map(([k, t]) => `${k} ${t}`);
    box(`Open "${r.name}"?`, `${file.name}, ${size(r.bytes)}`, `<ul><li>${r.kind === 'project' ? '1 project, goes into Projects' : '1 library item, goes into the Library'}</li>${r.items.length ? `<li>${count(r.items.length, 'library item', 'library items')} it uses: ${esc(parts.join(', '))}</li>` : ''}</ul>
      <p><b>Only open models from people you trust.</b> A model is a small program: it can change your other models, and Claude reads its notes.</p>`, 'Open');
    el.querySelector('[data-close]').focus();   // Enter must not say yes by itself
  }
  async function open() {
    const r = await post(`/api/shared/open?id=${now.opening.id}`); if (r.error) throw new Error(r.error); now.opening = null;
    toast(`Opened. It is in ${r.path.startsWith('projects/') ? 'Projects' : 'the Library'}${r.added.length ? `, with ${count(r.added.length, 'new library item', 'new library items')}` : ''}.`);
  }

  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('[data-close]')) return close(); if (busy || !now) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) { now.format = b.dataset.f; draw(); } if (b.dataset.x) { const k = b.dataset.x; if (!now.extras.delete(k)) now.extras.add(k); draw(); }
    if (!('go' in b.dataset)) return;
    const text = b.textContent; busy = true; b.disabled = true; b.textContent = now.opening ? 'Opening…' : 'Saving…';
    try { await (now.opening ? open() : save()); busy = false; close(); } catch (err) { busy = false; b.disabled = false; b.textContent = text; toast(err.message, 9000); }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });   // the keys of the 3D view do nothing here
  return { share, receive, close };
}
