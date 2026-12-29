// The app around the stage: tabs, live reload, error banner, library and project browsers,
// select and draw tools for pointing Claude Code at things, and the reports Claude Code reads.
import { createStage, whereFrom } from './stage.js';
import { createMarkup } from './markup.js';
import { createNapkin } from './napkin.js';
import { createCards } from './cards.js';
import { createViewbar } from './viewbar.js';
import { createTimeline } from './timeline.js';
import { modelGLB } from './export.js';
import { createUpgradeLine } from './upgrade.js';
import { createShare } from './share.js';
import { THREE } from './three.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const stage = createStage($('#stage')); window.viewer = { stage };   // for the browser console
const T = x => stage.tr(x);
let current = null, lists = { items: [], projects: [] }, loading = null, queued = null, lastGood = null, failed = null;   // failed: the model whose build the error banner is about

// ---------- tabs ----------
function tab(name) {
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === name));
  document.querySelectorAll('main>section').forEach(s => s.classList.toggle('on', s.id === name));
}
document.querySelector('.tabs').onclick = e => { const t = e.target.dataset.tab; if (t) { tab(t); if (t !== 'preview') refreshLists(); } };

// ---------- status ----------
function status(s) {
  fetch('/api/status', { method: 'POST', body: JSON.stringify({ ...s, at: new Date().toISOString() }, null, 2) }).catch(() => {});
}
function showError(e, dir) {
  failed = dir;
  const where = whereFrom(e);
  $('#err').innerHTML = `<strong>Build failed${lastGood ? ' · still showing the last good version' : ''}</strong>\n${esc(where)}\n${esc(e.message || e)}`;
  $('#err').classList.add('on');
  status({ state: 'error', path: dir, where, error: String(e.message || e), showing: lastGood });
}
window.addEventListener('error', e => { if (!e.filename?.includes('check=')) console.warn(e.message); });
stage.onFrameError = e => showError(e, current);
stage.onChanged = () => syncControls();

// ---------- open and reload ----------
async function open(dir, { keepCamera = false } = {}) {
  if (loading) { queued = { dir, keepCamera: keepCamera && queued?.keepCamera !== false }; return; }
  const switching = current !== undefined && current !== null && dir !== current; current = dir;   // the first open after a page reload keeps the owner's marks
  $('#where').textContent = dir;
  if (switching) { elements = []; await selectElement(null); }   // before the build: it may fail, and the list must not stay the other project's
  loading = true;
  try {
    const rep = await stage.load(dir, { keepCamera: keepCamera && lastGood === dir });   // keep the camera only for a reload of the same model
    // after the app page itself reloaded, put the camera back where it was
    const saved = JSON.parse(sessionStorage.getItem('cam') || 'null'); sessionStorage.removeItem('cam');
    if (saved?.dir === dir) {
      if (saved.lang) stage.setLang(saved.lang);
      for (const [k, v] of Object.entries(saved.layers || {})) stage.setLayer(k, v);
      const late = k => stage.model.controls.some(c => c.key === k && c.type === 'timeline');   // last: a choice may give its timeline another length
      for (const [k, v] of Object.entries(saved.controls || {}).sort(([a], [b]) => late(a) - late(b))) await stage.setControl(k, v);
      for (const [k, v] of Object.entries(saved.moves || {})) stage.setMove(k, v, { glide: false });
      stage.setCamera(saved.cam); Object.assign(rep, stage.report());
    }
    lastGood = dir; failed = null; $('#err').classList.remove('on'); $('#empty')?.remove();
    if (switching) markup.clear(); markup.unmeasure();
    viewbar.build(dir, keepCamera && !switching ? undefined : saved ? null : stage.model.views[0]?.key ?? '');
    buildControls(); await buildInfo(dir); await buildElements();
    status({ ...rep, elements: elementNames() });
    saveThumb(dir);   // library items and projects both get a card picture
    upgrade.check(dir);
  } catch (e) { console.error(e); showError(e, dir); upgrade.hide(); buildElements(); }
  loading = false;
  if (queued) { const q = queued; queued = null; open(q.dir, q); }
}

function saveThumb(dir) {
  requestAnimationFrame(() => {
    const c = stage.snapshot({ view: stage.model.views[0]?.key ?? null, width: 480, labels: false });
    c.toBlob(b => fetch(`/api/thumb?path=${encodeURIComponent(dir)}`, { method: 'POST', body: b }).then(() => refreshLists()), 'image/png');
  });
}

// ---------- floating panels: collapse to a title bar, remembered between sessions ----------
const collapsed = JSON.parse(localStorage.getItem('collapsed') || '{}');
// sum: one line shown in the header (what is chosen, how many are on), so a folded panel still says its state
const panel = (id, title, body, { sum, folded = false } = {}) => { const el = $('#' + id); el.classList.toggle('min', collapsed[id] ?? folded);
  el.innerHTML = `<button class="ph" data-collapse="${id}" title="Collapse or expand"><span>${esc(title)}</span>${sum != null ? `<em>${sum}</em>` : ''}<i><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5l4 4 4-4"/></svg></i></button><div class="pb"><div class="pi">${body}</div></div>`; };
document.addEventListener('click', e => { const b = e.target.closest('[data-collapse]'); if (!b) return; const id = b.dataset.collapse;
  collapsed[id] = !$('#' + id).classList.contains('min'); localStorage.setItem('collapsed', JSON.stringify(collapsed));
  $('#' + id).classList.toggle('min', collapsed[id]); });

// ---------- Elements: the library items the open project uses and the files imported into it ----------
// A click selects one for Claude; its name is unique in the list, so the user can also just say it.
let elements = [], element = null, elementSent = false, clicks = 0;
const pictures = new Map();   // one picture per file and version, also when it could not be made: never try the same file on every save
const elementNames = () => elements.map(e => ({ name: e.name, ...(e.item ? { item: e.item } : { file: e.file }), in_model: e.used }));
async function buildElements() {
  const dir = current, before = clicks, r = dir?.startsWith('projects/') ? await fetch(`/api/elements?path=${encodeURIComponent(dir)}`).then(r => r.json()).catch(() => null) : null;
  if (dir !== current) return;
  const now = stage.model?.dir === dir ? stage.report() : null;   // null: nothing of this project is built, so what it uses is not known
  elements = !r ? [] : [...r.files.map(f => ({ ...f, key: f.file, used: now ? now.loaded.includes(f.file) : true, im: f.thumb && `/ws/${dir}/${f.thumb}` })),
    ...(now?.items || []).map(id => { const x = lists.items.find(x => x.id === id); return { key: id, item: id, name: x?.name || id, used: true, im: x?.thumb }; })].sort((a, b) => a.used - b.used);   // new files first
  if (before === clicks) { element = r?.selected && elements.some(e => e.key === r.selected) ? r.selected : null; elementSent = !!element && r.told; }   // a click made meanwhile is newer than the answer
  drawElements();
  drawPictures(dir, elements);   // not awaited: Claude's status must not wait for pictures
}
async function drawPictures(dir, list) {
  for (const e of list) if (e.file && !e.im) {   // made once, then kept beside the file
    const key = `${dir}/${e.file}@${e.version}`;
    if (!pictures.has(key)) pictures.set(key, stage.picture(dir, e.file).then(c => {
      c.toBlob(b => fetch(`/api/thumb?path=${encodeURIComponent(dir)}&file=${encodeURIComponent(e.file)}`, { method: 'POST', body: b }).catch(() => {}), 'image/png'); return c.toDataURL(); }).catch(() => null));
    e.im = await pictures.get(key); if (list !== elements) return;   // a newer list draws its own
    if (e.im) drawElements();
  }
}
function drawElements() {
  const el = $('#elements'), top = el.querySelector('.els')?.scrollTop || 0, sel = elements.find(e => e.key === element), fresh = elements.filter(e => !e.used).length;
  el.hidden = !elements.length; if (el.hidden) return;
  panel('elements', 'Elements', `<div class="els">${elements.map(e => `<button class="el" data-el="${esc(e.key)}" aria-pressed="${e.key === element}"><i class="im" style="${e.im ? `background-image:url('${esc(e.im)}')` : ''}"></i><span><b title="${esc(e.name)}">${esc(e.name)}</b><small class="${e.used ? '' : 'new'}">${e.used ? e.item ? 'Library item' : e.kind === 'plan' ? 'Imported plan' : 'Imported model' : 'Not in the model yet'}</small></span></button>`).join('')}</div>
    <div class="elf">${!sel ? 'Click one, then tell Claude what to do with it.' : elementSent ? `Claude knows you mean ${esc(sel.name)}.` : `Claude gets ${esc(sel.name)} with your next message.`}</div>`, { sum: sel ? esc(sel.name) : `${elements.length}${fresh ? ` · ${fresh} new` : ''}` });
  el.querySelector('.els').scrollTop = top;
}
async function selectElement(key) {
  const e = elements.find(x => x.key === key && key !== element); element = e ? key : null; elementSent = false; const mine = ++clicks; drawElements();   // a second click takes the choice back
  const ok = await (e ? fetch('/api/element', { method: 'POST', body: JSON.stringify({ path: current, item: e.item, file: e.file, name: e.name }) }) : fetch('/api/element', { method: 'DELETE' })).then(r => r.ok, () => false);
  if (!ok && e && mine === clicks) { element = null; toast(`${e.name} could not be selected`); buildElements(); }
}
$('#elements').addEventListener('click', e => { const b = e.target.closest('[data-el]'); if (b) selectElement(b.dataset.el); });

// ---------- neutral controls, generated from what the model declares ----------
// Cards the user arranges (cards.js): Layers, Options, Sliders, and Info when it was dragged away from the right column. A card with nothing in it is hidden.
const cards = createCards($('#controls'), $('#info'), $('#timeline'));
const timeline = createTimeline({ el: $('#timeline'), stage, esc, toast }); stage.onTime = () => timeline.move();
const GROUPS = { model: '3D model', plans: '2D plans', notes: 'Annotations' };
function buildControls() {
  const m = stage.model, el = $('#controls');
  const hasLabels = (() => { let n = 0; m.root.traverse(o => { if (o.userData.isLabel && o.userData.style !== 'dm') n++; }); return n > 0; })();
  const box = (attr, name, tag = '') => `<button class="cbx" ${attr}><i></i>${esc(name)}${tag ? `<small>${esc(tag)}</small>` : ''}</button>`;
  // layers by heading: 3D model, 2D plans, annotations, then any heading a model named itself
  const groups = new Map(Object.keys(GROUPS).map(k => [k, []]));
  for (const L of m.layers.values()) { const g = L.group || 'model'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(box(`data-l="${esc(L.key)}"`, T(L.name), L.tag)); }
  if (hasLabels) groups.get('notes').push(box('data-l="__labels"', 'Labels'));
  const filled = [...groups].filter(([, rows]) => rows.length);
  const layersHtml = filled.map(([g, rows]) => (filled.length > 1 ? `<div class="gh">${esc(GROUPS[g] || g)}${rows.length > 2 ? `<span><button data-all>all</button>·<button data-none>none</button></span>` : ''}</div>` : '') + `<div class="g">${rows.join('')}</div>`).join('');
  const ctl = c => c.type === 'toggle' ? box(`data-c="${esc(c.key)}"`, T(c.name))
    : c.type === 'choice' ? `<div class="gh">${esc(T(c.name))}</div><div class="g">${c.options.map(([k, n]) => `<button class="cbx rd" data-c="${esc(c.key)}" data-val="${esc(k)}"><i></i>${esc(T(n))}</button>`).join('')}</div>`
    : `<div class="sl"><span class="sub">${esc(T(c.name))}</span><div class="track">${(c.range ? [0, 1] : [1]).map(i => `<input type="range" data-c="${esc(c.key)}" data-end="${i}" min="${c.min}" max="${c.max}" step="${c.step}">`).join('')}</div><output></output></div>`;
  const options = m.controls.filter(c => c.type === 'toggle' || c.type === 'choice'), sliders = m.controls.filter(c => c.type === 'slider');
  const lang = m.langs.size > 1 ? `<div class="gh">Language</div><div class="chips">${[...m.langs].map(l => `<button class="chip" data-lang="${l}" aria-pressed="${stage.lang === l}">${l.toUpperCase()}</button>`).join('')}</div>` : '';
  const card = id => `<div id="${id}" class="float ctl"></div>`;
  const info = el.querySelector('#info'), tile = $('#timeline');   // they stay: filled by buildInfo and timeline.js
  el.innerHTML = ['ctl-layers', 'ctl-options', 'ctl-sliders'].map(card).join(''); el.append(tile); if (info) el.append(info);
  if (filled.length) panel('ctl-layers', 'Layers', `<div class="sc">${layersHtml}</div>`, { sum: '' }); else $('#ctl-layers').hidden = true;
  if (options.length || lang) panel('ctl-options', 'Options', `<div class="sc">${options.map(ctl).join('')}${lang}</div>`, { sum: '' }); else $('#ctl-options').hidden = true;
  if (sliders.length) panel('ctl-sliders', 'Sliders', `<div class="sc">${sliders.map(ctl).join('')}</div>`, { sum: '' }); else $('#ctl-sliders').hidden = true;
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.closest('.ph')) return;
    if ('l' in b.dataset) { const on = b.getAttribute('aria-pressed') !== 'true';
      if (b.dataset.l === '__labels') stage.setLabels(on); else stage.setLayer(b.dataset.l, on); }
    if ('all' in b.dataset || 'none' in b.dataset) b.closest('.gh').nextElementSibling.querySelectorAll('[data-l]').forEach(x => {
      if (x.dataset.l === '__labels') stage.setLabels('all' in b.dataset); else stage.setLayer(x.dataset.l, 'all' in b.dataset); });
    if ('c' in b.dataset) { const c = m.controls.find(c => c.key === b.dataset.c); stage.setControl(c.key, c.type === 'toggle' ? !c.value : b.dataset.val); }
    if ('lang' in b.dataset) { stage.setLang(b.dataset.lang); viewbar.redraw(); buildControls(); buildInfo(current); return; }
    syncControls();
  };
  el.oninput = e => { const i = e.target; if (!i.dataset.c) return; const c = stage.model.controls.find(c => c.key === i.dataset.c);
    if (!c?.range) return stage.setControl(c.key, +i.value);
    const v = [...c.value]; v[+i.dataset.end] = +i.value;
    if (v[0] > v[1]) v[+i.dataset.end] = v[1 - i.dataset.end];   // handles stop at each other
    stage.setControl(c.key, v); };
  syncControls();
  cards.layout();
}
// a model, a view or Claude changed a control, layer or view: update the cards and their one-line summaries
function syncControls() {
  const m = stage.model, el = $('#controls'); if (!m) return; viewbar.sync(); const had = $('#timeline').hidden; timeline.sync(); if (had !== $('#timeline').hidden) cards.layout();
  el.querySelectorAll('[data-l]').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === '__labels' ? stage.labelsOn : m.layers.get(b.dataset.l)?.visible ?? false));
  el.querySelectorAll('[data-c]').forEach(b => { const c = m.controls.find(c => c.key === b.dataset.c); if (!c) return;
    if (b.tagName === 'INPUT') { const v = c.range ? c.value : [c.min, c.value], pct = x => (x - c.min) / (c.max - c.min) * 100;
      b.value = c.range ? v[+b.dataset.end] : c.value; const t = b.parentElement;
      t.style.setProperty('--lo', pct(c.range ? v[0] : v[1]) + '%'); t.style.setProperty('--hi', c.range ? pct(v[1]) + '%' : '100%');   // one handle: filled up to it
      t.nextElementSibling.textContent = c.format ? c.format(c.value) : c.value; }
    else b.setAttribute('aria-pressed', c.type === 'toggle' ? c.value : c.value === b.dataset.val); });
  const sum = (id, html) => { const s = $(`#${id} .ph em`); if (s) s.innerHTML = html; };
  const on = sel => { const all = [...el.querySelectorAll(sel)]; return `<small>${all.filter(b => b.getAttribute('aria-pressed') === 'true').length}/${all.length} on</small>`; };
  sum('ctl-layers', on('.cbx[data-l]'));
  const toggles = '#ctl-options .cbx[data-c]:not(.rd)';   // a choice always has one on: it does not count
  sum('ctl-options', el.querySelector(toggles) ? on(toggles) : '');
  sum('ctl-sliders', `<small>${m.controls.filter(c => c.type === 'slider').length}</small>`);
}
// Claude or bin/viewer switched the view
function showView(key) { viewbar.show(key || ''); syncControls(); }

async function buildInfo(dir) {
  const meta = await fetch(`/ws/${dir}/${dir.startsWith('projects/') ? 'project' : 'item'}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const inf = stage.model.info, rep = stage.report();
  const row = (k, v) => v != null && v !== '' ? `<dt class="k">${esc(T(k))}</dt><dd>${esc(T(v))}</dd>` : '';
  const d = meta.dimensions_mm;
  panel('info', 'Info', `<h3>${esc(meta.name || T(inf.title) || dir.split('/').pop())}</h3><div class="k">${esc([meta.category, meta.manufacturer, meta.model].filter(Boolean).join(' · '))}</div>
    <dl>${row('Size (model)', `${rep.size_m.x} × ${rep.size_m.y} × ${rep.size_m.z} m`)}${d ? row('Datasheet', `${d.l} × ${d.w} × ${d.h} mm (L×W×H)`) : ''}${row('Weight', meta.weight_kg && meta.weight_kg + ' kg')}${row('Power', meta.power_w && meta.power_w + ' W')}
    ${row('Triangles', rep.triangles.toLocaleString())}${row('Uses', rep.items.join(', '))}</dl>` +
    (inf.stats ? `<dl>${inf.stats.map(([v, s]) => row(s, v)).join('')}</dl>` : '') +
    (inf.legend ? `<div>${inf.legend.map(([c, s]) => `<div><i style="background:${esc(c)}"></i>${esc(T(s))}</div>`).join('')}</div>` : '') +
    (meta.notes?.length ? `<ul>${meta.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '') +
    (rep.warnings.length ? `<ul style="color:var(--bad)">${rep.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''), { sum: '' });
  cards.layout();   // Info may be one of the cards, and now it has its height
}
addEventListener('keydown', e => { if (e.target.closest('input') || e.metaKey || e.ctrlKey || e.altKey) return;   // Cmd+M and the like belong to the Mac
  if (napkin.isOpen()) { if (e.key === 'n' || e.key === 'Escape') napkin.toggle(); return; }   // the sheet covers the model: its keys only
  if (e.key === 'n') napkin.toggle();
  if (!$('#preview').classList.contains('on')) return;
  if (e.key === ' ' && !e.target.closest('button,a,select,textarea') && timeline.toggle()) e.preventDefault();
  if (e.key === 'f') viewbar.fit(); if (e.key === '0') viewbar.home(); if (e.key === 'x') viewbar.toggle('section'); if (e.key === 'T') viewbar.toggle('display'); if (e.key === 'E') viewbar.toggle('explode');
  if (e.key === 'Escape' && (!menu.hidden ? (hideMenu(), true) : viewbar.close())) return;
  if (['s', 'v', 'm', 'd', 'h', 'i', 'z', 'o', 'Escape'].includes(e.key)) markup.key(e); });

// ---------- select and draw: point Claude Code at things ----------
const napkin = createNapkin({ stageEl: $('#stage'), getPath: () => current, toast });
const viewbar = createViewbar({ stage, bar: $('#viewbar'), panel: $('#viewpanel'), cube: $('#cube'), settings: $('#settings'), hint: $('#keys'), getPath: () => current, esc, toast, moveCut: () => markup.moveCut(),
  onView: key => { stage.goView(key || null); showView(key); } });
const markup = createMarkup({ stage, stageEl: $('#stage'), bar: $('#markbar'), tray: $('#tray'), menu: $('#menu'), onSettings: () => viewbar.showSettings(), onCut: p => viewbar.cutAt(p), toast, getPath: () => current, onNapkin: () => napkin.toggle(), onClaude: goToClaude });
// Bring the terminal of the Claude session in this workspace to the front; none running: start one, or show how to install it
async function goToClaude() {
  const r = await fetch('/api/claude/front', { method: 'POST' }).then(r => r.json()).catch(() => ({}));
  if (r.ok) return toast(`Claude Code is in ${r.app}`, 2500);
  if (r.running) return toast('Claude Code is running in this workspace, but its window could not be found: switch to it yourself', 7000);
  const t = await fetch('/api/setup/terminal', { method: 'POST' }).then(r => r.json()).catch(() => ({}));
  if (t.ok) toast('No Claude Code session was running in this workspace: starting one in Terminal'); else showSetup();
}

// ---------- library and projects, with a right-click menu ----------
async function refreshLists() {
  lists = await fetch('/api/list').then(r => r.json()).catch(() => lists);
  const card = x => { const m = x.meta, d = m.dimensions_mm;
    return `<button class="card${x.path === current ? ' cur' : ''}" data-open="${esc(x.path)}"><div class="im" style="${x.thumb ? `background-image:url('${x.thumb}')` : ''}">${x.thumb ? '' : x.hasModel ? 'open once to make a preview' : 'no model.js yet'}</div>
      <div class="tx"><div class="nm">${esc(x.name)}</div><div class="sb">${esc([m.manufacturer, d && `${d.l}×${d.w}×${d.h} mm`].filter(Boolean).join(' · ') || x.id)}</div></div></button>`; };
  const q = $('#q').value.trim().toLowerCase();
  const items = lists.items.filter(x => !q || JSON.stringify([x.name, x.id, x.category, x.meta.manufacturer, x.meta.tags]).toLowerCase().includes(q));
  const cats = [...new Set(items.map(x => x.category || 'other'))].sort();
  $('#libList').innerHTML = items.length ? cats.map(c => `<h2>${esc(c)}</h2><div class="cards">${items.filter(x => (x.category || 'other') === c).map(card).join('')}</div>`).join('') : '<div class="nothing">No library items yet.</div>';
  $('#projList').innerHTML = `<div class="cards"><button class="card new" data-new title="Start an empty project"><b>+</b><span>New project</span></button>${lists.projects.map(card).join('')}</div>`;
}
$('#q').oninput = refreshLists;
document.addEventListener('click', e => {
  if (!e.target.closest('#menu')) hideMenu();
  if (e.target.closest('[data-new]')) { fetch('/api/project/new', { method: 'POST' }); return; }   // the server opens it in the preview
  const c = e.target.closest('[data-open]'); if (c && !c.querySelector('input')) fetch(`/api/open?path=${encodeURIComponent(c.dataset.open)}`);
});

// the model of a card on screen, built and without an error
async function showModel(p) {
  tab('preview'); if (current !== p || lastGood !== p) fetch(`/api/open?path=${encodeURIComponent(p)}`);
  for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 100)); if (current !== p || loading) continue; if (failed === p) throw new Error('This model has an error: correct it first'); if (lastGood === p) return; }
  throw new Error('The model takes too long to open');
}
const upgrade = createUpgradeLine({ el: $('#upline'), esc, toast, onClaude: goToClaude, onSetup: showSetup });
const share = createShare({ el: $('#share'), stage, THREE, esc, toast, show: showModel });

const menu = $('#menu');
function hideMenu() { menu.hidden = true; }
document.addEventListener('contextmenu', e => {
  const c = e.target.closest('[data-open]'); if (!c) return;
  e.preventDefault();
  const p = c.dataset.open, x = [...lists.items, ...lists.projects].find(x => x.path === p);
  const used = x?.usedBy?.length ? `<div class="warn">Used by ${esc(x.usedBy.join(', '))}</div>` : '';
  menu.innerHTML = `<button data-act="open">Open</button><button data-act="rename">Rename…</button>${x?.hasModel ? '<button data-act="share">Share…</button>' : ''}<button data-act="copy">Copy path for Claude</button><button data-act="reveal">${/Windows/.test(navigator.userAgent) ? 'Show in folder' : 'Show in Finder'}</button><hr>${used}<button data-act="move"${used ? ' disabled' : ''}>Move to ${p.startsWith('projects/') ? 'Library' : 'Projects'}</button><button data-act="delete" class="bad">Move to trash…</button>`;
  menu.hidden = false; menu.style.left = Math.min(e.clientX, innerWidth - 230) + 'px'; menu.style.top = Math.min(e.clientY, innerHeight - 250) + 'px';
  menu.onclick = async ev => {
    const a = ev.target.dataset.act; if (!a) return; ev.stopPropagation();
    if (a === 'open') { hideMenu(); fetch(`/api/open?path=${encodeURIComponent(p)}`); }
    if (a === 'copy') { hideMenu(); navigator.clipboard?.writeText(`${appInfo.workspace}/${p}`).then(() => toast('Path copied'), () => toast('Could not copy the path')); }
    if (a === 'reveal') { hideMenu(); fetch(`/api/reveal?path=${encodeURIComponent(p)}`); }
    if (a === 'share') { hideMenu(); share.share(p); }
    if (a === 'rename') { hideMenu(); renameCard(c, p, x?.name); }
    if (a === 'move') { hideMenu(); const r = await fetch(`/api/move?path=${encodeURIComponent(p)}`, { method: 'POST' }).then(r => r.json()).catch(e => ({ error: e.message }));
      if (r.error) return toast(r.error);
      const lib = r.path.startsWith('library/'); tab(lib ? 'library' : 'projects'); refreshLists(); toast(`${x?.name || p} is now in ${lib ? 'the Library' : 'Projects'}`); }
    if (a === 'delete') { ev.target.textContent = 'Click again to move to trash'; ev.target.dataset.act = 'delete2'; }
    if (a === 'delete2') { hideMenu(); const r = await fetch(`/api/delete?path=${encodeURIComponent(p)}`).then(r => r.json()); refreshLists(); toast(r.error || `Moved to ${r.trash} (restore by moving it back)`); }
  };
});
function renameCard(card, p, name) {
  const nm = card.querySelector('.nm'); const inp = document.createElement('input'); inp.value = name || ''; inp.className = 'ren';
  nm.replaceWith(inp); inp.focus(); inp.select();
  let gone = false;
  const done = async save => { if (gone) return; gone = true; if (save && inp.value.trim()) await fetch(`/api/rename?path=${encodeURIComponent(p)}&name=${encodeURIComponent(inp.value.trim())}`); refreshLists(); };
  inp.onkeydown = e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); };
  inp.onblur = () => done(true); inp.onclick = e => e.stopPropagation();
}
// ---------- drop a file on the window: the server converts it (see app/imports.mjs) ----------
let dragDepth = 0;
const openTab = () => document.querySelector('[data-tab][aria-selected="true"]').dataset.tab;
const openProject = () => current?.startsWith('projects/') ? current : '';
function dropText() {   // the tab decides where the file goes; the file's type is not known before the drop
  const models = 'GLB, STEP, SKP', plans = 'DWG, DXF, PDF, pictures', all = `Models: ${models}  ·  Plans: ${plans}`, p = openProject();
  const [title, where, sub] = { library: ['Add to the Library', '', `Models you can place in any project: ${models}`], projects: ['Start a new project', '', all],
    preview: p ? ['Add to this project', lists.projects.find(x => x.path === p)?.name || p.split('/').pop(), all] : ['Start a new project', '', 'No project is open, so the file starts a new one'] }[openTab()];
  $('#drop b').textContent = title; $('#drop em').textContent = where; $('#drop em').hidden = !where; $('#drop span').textContent = sub;
}
addEventListener('dragenter', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); if (!dragDepth++) dropText(); $('#drop').hidden = false; });
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('drop', async e => {
  e.preventDefault(); dragDepth = 0; $('#drop').hidden = true;
  const shared = [...e.dataTransfer.files].find(f => /\.vwns$/i.test(f.name)); if (shared) return share.receive(shared);   // one at a time: the user is asked about it
  const to = openTab(); let target = openProject(), show = null;   // read once: opening a result changes both
  for (const f of [...e.dataTransfer.files]) {
    toast(`Importing ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`);
    const r = await fetch(`/api/import?name=${encodeURIComponent(f.name)}&to=${to}&target=${encodeURIComponent(target)}`, { method: 'POST', body: f }).then(r => r.json()).catch(e => ({ error: e.message }));
    if (r.error) { toast(r.error.startsWith(f.name) ? r.error : `Could not import ${f.name}: ${r.error}`, 9000); continue; }
    if (r.created) { show = r.path; if (to === 'preview') target = r.path; }   // more files of the same drop join the project the first one started
    const place = r.path.startsWith('library/') ? 'the Library' : r.created ? 'a new project' : lists.projects.find(x => x.path === r.path)?.name || r.path;
    toast(r.kind === 'skp' ? `${f.name}, in ${place}: ${r.summary}` : r.shown ? `${f.name} is in ${place}. Claude sees it with your next message.` : r.placed ? `${f.name} replaced the earlier version in ${place}.` : `${f.name} is in the Elements list of ${place}. Tell Claude where it goes.`, r.kind === 'skp' ? 9000 : 5000);
  }
  refreshLists();
  if (show) fetch(`/api/open?path=${encodeURIComponent(show)}`);
});

// ---------- setup: workspace folder + Claude Code plugin (opens by itself on first launch) ----------
const appWindow = window.webkit?.messageHandlers?.native || window.viewainiusWindow;   // mac/main.swift or windows/main.cjs; none in a plain browser
window.viewainiusWindow?.onFolder(dir => window.folderChosen?.(dir));
let restartHint = false;   // just installed or reinstalled: the panel says to restart Claude Code until it is closed
async function setupState() { const s = await fetch('/api/setup').then(r => r.json()); claude.plugin = !!s.plugin; showClaude(); if (s.donate) { $('#beer').href = s.donate; $('#beer').hidden = false; } return s; }
// ---------- the Claude button: is the plugin installed, and what is Claude Code doing right now (told by the plugin's hooks) ----------
const claude = { plugin: false, state: 'none', model: null, error: null };
// 'claude-sonnet-4-5-20250929' -> 'Sonnet 4.5'
const modelName = id => { const p = String(id || '').replace(/^claude-/, '').replace(/\[.*\]$/, '').split('-').filter(x => !/^\d{6,}$/.test(x)); if (!p[0]) return '';
  const words = p.filter(x => !/^\d+$/.test(x)).map(w => w[0].toUpperCase() + w.slice(1)).join(' '), nums = p.filter(x => /^\d+$/.test(x)).join('.'); return [words, nums].filter(Boolean).join(' '); };
function showClaude(next) {
  if (next) upgrade.claude(next.state);
  const was = claude.state, btn = $('#claudebtn'), w0 = btn.offsetWidth; if (next) Object.assign(claude, next);
  const { plugin, state, error } = claude, name = modelName(claude.model), limit = error === 'rate_limit';
  $('#cdot').className = [plugin ? 'on' : '', ['working', 'waiting', 'error'].includes(state) ? state : ''].join(' ').trim();
  $('#cstate').textContent = state === 'working' ? [name, 'working…'].filter(Boolean).join(' · ') : state === 'waiting' ? 'waiting for you' : state === 'error' ? (limit ? 'usage limit reached' : 'stopped: ' + String(error).replace(/_/g, ' ')) : name;
  $('#claudebtn').title = !plugin ? 'Claude Code is not connected yet. Click to set it up.'
    : state === 'working' ? 'Claude is working.' : state === 'waiting' ? 'Claude asked you something: go to Claude Code and answer.' : state === 'error' ? (limit ? 'Claude stopped: your usage limit is reached.' : 'Claude stopped with an error.')
    : state === 'idle' ? 'Claude is ready and waiting for your next message.' : 'Claude Code plugin is installed. No session is open in this workspace.';
  // while Claude works the dot becomes a small star that keeps changing shape, like the one in Claude Code itself
  clearInterval(showClaude.spin); $('#cdot').textContent = '';
  if (state === 'working') { const STAR = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢']; let i = 4; $('#cdot').textContent = STAR[i];
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) showClaude.spin = setInterval(() => { $('#cdot').textContent = STAR[i = (i + 1) % STAR.length]; }, 130); }
  const w1 = btn.offsetWidth; if (w0 && w1 !== w0) btn.animate([{ width: w0 + 'px' }, { width: w1 + 'px' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });   // the button grows and shrinks smoothly with its text
  if (next && state !== was) { if (state === 'waiting') toast('Claude is waiting for you: press "Go to Claude"', 6000); if (state === 'error') toast(limit ? 'Claude stopped: your usage limit is reached' : 'Claude stopped with an error: ' + String(error).replace(/_/g, ' '), 8000); }
}
async function showSetup() {
  const s = await setupState(), ago = s.lastClaude ? Math.round((Date.now() - s.lastClaude) / 1000) : null;
  const step = (n, done, title, body) => `<div class="step${done ? ' done' : ''}"><h4><span class="n">${done ? '✓' : n}</span>${title}</h4>${body}</div>`;
  $('#sbody').innerHTML =
    step(1, s.chosen, 'Workspace folder', `<p>Your library and projects live here, outside the app. Claude Code works in this folder.</p>
      <div class="row"><input type="text" id="wsin" value="${esc(s.workspace)}" spellcheck="false">${appWindow ? '<button class="hbtn" data-choose>Choose…</button>' : ''}<button class="hbtn" data-usews>Use this folder</button></div>`) +
    step(2, s.plugin, 'Claude Code', !s.claude
      ? `<p>Claude Code is not installed. It is Anthropic's tool that runs in the Terminal, not the Claude desktop app (that one cannot drive this viewer). It needs a paid Claude plan.</p>
         <p>The button opens Terminal and runs Anthropic's own installer: <code>${esc(s.claudeInstall)}</code>. <a href="https://code.claude.com/docs/en/setup">Other ways to install</a></p>
         <div class="row"><button class="hbtn" data-installclaude>Install Claude Code</button><span data-installnote></span></div>`
      : `<p>Installs the 3D Viewainius plugin into Claude Code: tools to open, check and screenshot models, the model rules, and passing your marks and dropped files to Claude.
         It runs <code>claude plugin marketplace add "${esc(s.market)}"</code> and <code>claude plugin install 3d-viewainius@viewainius</code>.</p>
         <div class="row"><button class="hbtn" data-connect>${s.plugin ? 'Reinstall' : 'Connect to Claude Code'}</button>${s.plugin ? (restartHint ? '<span class="must">Installed. One more step: quit Claude Code (type /exit there), then press "Go to Claude". A session that was already open keeps the old version.</span>' : '<span>Installed. Restart open Claude sessions to load it.</span>') : ''}</div><pre hidden></pre>`) +
    step(3, ago != null, 'Start drawing', `<p>${ago != null ? `Claude used the viewer ${ago < 90 ? ago + ' s' : Math.round(ago / 60) + ' min'} ago.` : 'Open Claude Code in the workspace and ask for a model, e.g. “draw a 2 m pallet rack and show it”.'}</p>
      <div class="row">${s.claude ? '<button class="hbtn" data-term>Open Claude in Terminal</button>' : ''}</div>`) +
    `<div class="sfoot"><span>3D Viewainius is free.</span>${s.donate ? `<a href="${s.donate}">Like it? Support development</a>` : ''}</div>`;
  $('#setup').hidden = false;
}
window.folderChosen = p => { $('#wsin').value = p; };
$('#claudebtn').onclick = showSetup;
$('#setup').addEventListener('click', async e => {
  const t = e.target;
  if (t.matches('[data-close]') || t.id === 'setup') { $('#setup').hidden = true; restartHint = false; fetch('/api/setup/seen', { method: 'POST' }); return; }
  if (t.matches('[data-choose]')) appWindow.postMessage({ cmd: 'chooseFolder' });
  if (t.matches('[data-usews]')) { const r = await fetch(`/api/setup/workspace?path=${encodeURIComponent($('#wsin').value)}`, { method: 'POST' }).then(r => r.json());
    if (r.error) return toast(r.error); toast('Workspace: ' + r.workspace); refreshLists(); showSetup(); }
  if (t.matches('[data-connect]')) { t.disabled = true; t.textContent = 'Installing…';
    const r = await fetch('/api/setup/connect', { method: 'POST' }).then(r => r.json()); const pre = t.closest('.step').querySelector('pre');
    pre.hidden = false; pre.textContent = r.log || r.error; toast(r.ok ? 'Installed. Now quit Claude Code and press "Go to Claude"' : 'Could not connect: see the log', 7000);
    if (r.ok) { restartHint = true; setTimeout(showSetup, 2500); } else { t.disabled = false; t.textContent = 'Try again'; } }
  if (t.matches('[data-term]')) fetch('/api/setup/terminal', { method: 'POST' });
  if (t.matches('[data-installclaude]')) { t.disabled = true; await fetch('/api/setup/install-claude', { method: 'POST' });
    t.parentElement.querySelector('[data-installnote]').textContent = 'Follow it in the Terminal window. This panel moves on by itself when it is done.';
    for (let i = 0; i < 120 && !$('#setup').hidden; i++) { await new Promise(r => setTimeout(r, 3000)); if ((await setupState()).claude) return showSetup(); }   // look for it for up to 6 minutes
    t.disabled = false; }
});
setupState().then(s => { if (!s.seen && !s.chosen) showSetup(); });
let appInfo = {};   // version and workspace folder, kept so a click can use them without waiting
const loadInfo = () => fetch('/api/info').then(r => r.json()).then(i => { appInfo = i; $('#ver').textContent = `v${i.version}`; });
loadInfo();
// a newer release: a button in the top bar. It updates by itself (Homebrew) or downloads the .dmg in the browser
let upd = {}, updTimer;
const updateNote = (title, text) => { $('#updnote').innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`; $('#updnote').hidden = false; };
$('#updnote').onclick = () => { $('#updnote').hidden = true; };
function showUpdate(u) {
  const finished = upd.updating && !u.updating, r = u.result, ready = r?.how === 'brew'; upd = u;
  const b = $('#updbtn'); b.hidden = !u.available && !ready; b.disabled = u.updating;
  b.textContent = u.updating ? 'Updating…' : ready ? (appWindow ? 'Restart to finish' : 'Updated: restart the app') : `Update to ${u.latest}`;
  if (!finished) return;
  if (ready) updateNote(`${r.version} is installed`, 'macOS will block the first start once: open System Settings › Privacy & Security and click Open Anyway.');
  else if (r?.how === 'dmg') updateNote(`Downloading ${u.latest} in your browser`, 'Quit the app, open the .dmg and drag the app into Applications. Choose Replace.');
  else if (r?.how === 'exe') updateNote(`Downloading ${u.latest} in your browser`, 'Quit the app, then open the downloaded file. It replaces the old version.');
  else if (r?.how === 'page') updateNote('Download page opened in your browser', 'Download the new version there, quit the app and install it.');
  else if (r?.how === 'brew-failed') updateNote('Update failed. Nothing was downloaded in your browser', `Homebrew says: ${r.error} Try again later, or download ${u.latest} from viewainius.com. The full message is in Library/Logs/3D Viewainius/server.log.`);
  else updateNote('Update failed', 'Try again, or download the new version from GitHub.');
}
// the server asks GitHub at most twice a day; while an update runs, this asks the server how it goes
async function checkUpdate(install) {
  clearTimeout(updTimer);
  try { showUpdate(await fetch(install ? '/api/update/install' : '/api/update', { method: install ? 'POST' : 'GET' }).then(r => r.json())); } catch { /* the server is restarting: ask again */ }
  updTimer = setTimeout(checkUpdate, upd.updating ? 1500 : 3600e3);
}
checkUpdate();
$('#updbtn').addEventListener('click', () => {
  if (upd.result?.how === 'brew') return appWindow?.postMessage({ cmd: 'restart', app: upd.result.app });
  $('#updnote').hidden = true; showUpdate({ ...upd, updating: true }); checkUpdate(true);
});

// ---------- plugins: read the terms, then one click installs ----------
async function showPlugins() {
  const list = await fetch('/api/plugins').then(r => r.json());
  $('#plist').innerHTML = list.map(p => `<div class="plug" data-p="${p.id}"><h4>${esc(p.name)} <span class="st ${p.installed ? 'on' : ''}">${p.installed ? 'installed' : 'not installed'}</span></h4>
    <p>${esc(p.reads)}</p><p>${esc(p.note)}</p>
    <div class="row"><span>Licence: ${esc(p.licence)}</span><a href="${p.terms}">Read the terms</a><a href="${p.home}">Website</a></div>
    ${p.installed ? '' : p.how === 'brew' ? (p.brew ? `<div class="row"><label><input type="checkbox" data-agree> I have read the terms</label><button class="hbtn" data-install disabled>Install</button></div><pre hidden></pre>`
      : `<div class="row">Needs Homebrew first: <a href="https://brew.sh">brew.sh</a></div>`) : `<div class="row"><a class="hbtn" href="${p.url}">Open the download page</a></div>`}</div>`).join('');
  $('#plugins').hidden = false;
}
$('#plugbtn').onclick = showPlugins;
$('#plugins').addEventListener('click', e => {
  if (e.target.matches('[data-close]') || e.target.id === 'plugins') return $('#plugins').hidden = true;
  const card = e.target.closest('.plug'); if (!card) return;
  if (e.target.matches('[data-agree]')) card.querySelector('[data-install]').disabled = !e.target.checked;
  if (e.target.matches('[data-install]')) { e.target.disabled = true; e.target.textContent = 'Installing…'; const pre = card.querySelector('pre'); pre.hidden = false; pre.textContent = '';
    fetch(`/api/plugins/install?id=${card.dataset.p}`, { method: 'POST' }); }
});
function pluginEvent(m) {
  const card = document.querySelector(`.plug[data-p="${m.id}"]`); if (!card) return;
  const pre = card.querySelector('pre'); if (pre && m.line) { pre.textContent += m.line + '\n'; pre.scrollTop = 1e9; }
  if (m.done) { toast(m.ok ? 'Plugin installed' : 'Install failed: see the log'); if (m.ok) showPlugins(); }
}

function toast(msg, ms = 5000) { const b = $('#toast'); b.textContent = msg; b.hidden = false; clearTimeout(b._t); b._t = setTimeout(() => b.hidden = true, ms); }

// ---------- live link to the server ----------
function connect() {
  const es = new EventSource('/api/events');
  es.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.type === 'hello') { refreshLists(); if (m.claude) showClaude(m.claude); if (m.open && m.open !== current) open(m.open); }
    if (m.type === 'claude') showClaude({ state: m.state, model: m.model, error: m.error });
    if (m.type === 'reload-app') {   // keep what the owner was looking at across the page's own reload
      if (stage.model) { const r = stage.report(), md = stage.model;
        sessionStorage.setItem('cam', JSON.stringify({ dir: current, cam: r.camera, controls: r.controls, moves: Object.fromEntries(md.moves.map(mv => [mv.key, mv.value])), lang: r.lang, layers: Object.fromEntries([...md.layers.values()].map(L => [L.key, L.visible])) })); }
      location.reload(); }
    if (m.type === 'view' && stage.model) { stage.goView(m.key || null, true); showView(m.key); }
    if (m.type === 'control' && stage.model) stage.setControl(m.key, m.value === 'true' ? true : m.value === 'false' ? false : isNaN(+m.value) ? m.value : +m.value);
    if (m.type === 'layer' && stage.model) { stage.setLayer(m.key, m.value !== 'false'); syncControls(); }
    if (m.type === 'tab') { tab(m.name); if (m.name !== 'preview') refreshLists(); }
    if (m.type === 'window') appWindow?.postMessage({ cmd: 'snapshot', id: m.id });
    if (m.type === 'consumed') markup.consumed();
    if (m.type === 'element-seen') { elementSent = true; drawElements(); }
    if (m.type === 'napkin-seen') napkin.consumed();
    if (m.type === 'moved' && current === m.from) { current = m.to; viewbar.moved(m.from, m.to); if (lastGood === m.from) lastGood = m.to; }   // same model, new folder: its marks stay
    if (m.type === 'open') { tab('preview'); open(m.path); }
    if (m.type === 'plugin') pluginEvent(m);
    if (m.type === 'workspace') { refreshLists(); setupState(); loadInfo(); }
    if (m.type === 'import' && m.stage === 'done' && m.result?.shown && m.result.path === current) open(current);   // the drop became the model: frame it
    if (m.type === 'import' && m.stage === 'done' && m.result?.path === current) buildElements();   // also when the model has an error and does not rebuild
    if (m.type === 'import' && m.stage !== 'done' && m.stage !== 'error') toast(`${m.name}: ${m.stage}…`, /waiting/.test(m.stage) ? 120000 : 5000);
    if (m.type === 'change') {
      refreshLists();
      if (!current) return;
      const deps = [current, ...(stage.model?.items || []).map(id => `library/items/${id}`)];
      if (m.paths.some(p => deps.some(d => p.startsWith(d + '/')) && !/\.(png|md|txt)$/.test(p))) open(current, { keepCamera: true });
    }
    if (m.type === 'export') {   // Claude asks for the open model as a file
      const say = (q, b) => fetch(`/api/export-done?id=${m.id}&${new URLSearchParams(q)}`, { method: 'POST', body: b });
      if (!stage.model) { say({ error: 'no model is open' }); return; }
      if (loading || current !== lastGood || $('#err').classList.contains('on')) { say({ error: `${current} is still building or has an error: check status, then try again` }); return; }   // else the file would hold another model or an old version
      const cut = stage.look.cut || stage.model.clipping ? ['the section cut: the file holds the whole parts'] : [];
      const see = stage.look.see; if (see) stage.setSee(false);   // the see-through look is only for the screen
      const made = modelGLB(THREE, stage.model.root); if (see) stage.setSee(true);
      made.then(r => say({ path: current, meshes: r.meshes, left: [...cut, ...r.left].join(', ') }, r.blob)).catch(e => say({ error: e.message }));
    }
    if (m.type === 'snap') {
      if (!stage.model) return;
      status({ ...stage.report(), elements: elementNames() });
      const w = m.width ? { width: Number(m.width) } : {};
      (m.view ? stage.snapshotView({ view: m.view, ...w }) : Promise.resolve(stage.snapshot(w))).then(c => c.toBlob(b => fetch(`/api/snap?id=${m.id}`, { method: 'POST', body: b }), 'image/png'));
    }
  };
  es.onerror = () => { $('#where').textContent = 'server not reachable, retrying…'; };
  es.onopen = () => { if (current) $('#where').textContent = current; };
}
connect();
