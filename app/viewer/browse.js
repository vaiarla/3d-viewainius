// The Library and Projects tabs: the same cards as tiles or as rows, in the order the user picked, and naming in place.
import { slug } from './slug.js';
const SORTS = { changed: 'Last changed', name: 'Name', added: 'Date added' }, KEY = 'browse';
const day = t => t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const sorted = (list, sort) => [...list].sort((a, b) => (sort === 'name' ? 0 : (b[sort] || 0) - (a[sort] || 0)) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

const svg = (n, d) => `<svg width="${n}" height="${n}" viewBox="0 0 ${n} ${n}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TILES = svg(18, [[2, 2], [10.5, 2], [2, 10.5], [10.5, 10.5]].map(([x, y]) => `<rect x="${x}" y="${y}" width="5.5" height="5.5" rx="1.3"/>`).join(''));
const ROWS = svg(18, '<path d="M6.5 4h9.5M6.5 9h9.5M6.5 14h9.5"/><path stroke-width="2.4" d="M2.6 4h.01M2.6 9h.01M2.6 14h.01"/>');
const SORT = svg(16, '<path d="M4.5 3v10M2 10.5 4.5 13 7 10.5M9.5 4H14M9.5 8h3.5M9.5 12H12"/>'), DOWN = svg(10, '<path d="M2 3.5 5 6.5 8 3.5"/>');

export function createBrowse({ library, projects, search, esc, toast, state, reload }) {   // state(): { items, projects, current }
  const kept = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  let view = kept.view === 'rows' ? 'rows' : 'tiles', sort = SORTS[kept.sort] ? kept.sort : 'changed';
  const homes = [library, projects];
  for (const bar of homes.map(h => h.querySelector('.bar'))) bar.insertAdjacentHTML('beforeend', `<div class="seg" role="group" aria-label="View"><button data-view="tiles" title="Tiles" aria-label="Tiles">${TILES}</button><button data-view="rows" title="Rows" aria-label="Rows">${ROWS}</button></div>
    <div class="dd"><button data-sortmenu title="Sort" aria-haspopup="true" aria-expanded="false">${SORT}<span></span>${DOWN}</button><div class="float" hidden></div></div>`);

  const image = x => `<div class="im" style="${x.thumb ? `background-image:url('${x.thumb}')` : ''}">${x.thumb || view === 'rows' ? '' : x.hasModel ? 'open once to make a preview' : 'no model.js yet'}</div>`;
  const facts = x => { const m = x.meta, d = m.dimensions_mm; return [m.manufacturer, d && `${d.l}×${d.w}×${d.h} mm`].filter(Boolean).join(' · '); };
  const when = x => sort === 'added' ? `Added ${day(x.added)}` : x.changed ? `Changed ${day(x.changed)}` : '';
  const one = x => { const open = `data-open="${esc(x.path)}"`, cur = x.path === state().current ? ' cur' : '', nm = `<div class="nm" title="${esc(x.name)}">${esc(x.name)}</div>`, f = facts(x);
    return view === 'rows' ? `<button class="row${cur}" ${open}>${image(x)}<div class="tx">${nm}${f ? `<div class="sb">${esc(f)}</div>` : ''}</div><span>${day(x.changed)}</span><span>${day(x.added)}</span></button>`
      : `<button class="card${cur}" ${open}>${image(x)}<div class="tx">${nm}<div class="sb">${esc(f || when(x))}</div></div></button>`; };
  const heads = () => view === 'rows' ? `<div class="row head"><span></span>${['name', 'changed', 'added'].map(k => `<button data-sort="${k}" aria-pressed="${k === sort}">${SORTS[k]}</button>`).join('')}</div>` : '';
  const group = (list, first = '', head = '') => `<div class="${view === 'rows' ? 'rows' : 'cards'}">${head}${first}${sorted(list, sort).map(one).join('')}</div>`;

  function draw() {
    if (homes.some(h => h.querySelector('input.ren'))) return;   // the user is typing a name: drawn again when that is done
    const { items: all, projects: list } = state(), q = search.value.trim().toLowerCase();
    const items = all.filter(x => !q || JSON.stringify([x.name, x.id, x.category, x.meta.manufacturer, x.meta.tags]).toLowerCase().includes(q));
    const cats = [...new Set(items.map(x => x.category || 'other'))].sort();
    library.querySelector('.all').innerHTML = items.length ? cats.map((c, i) => `<h2>${esc(c)}</h2>${group(items.filter(x => (x.category || 'other') === c), '', i ? '' : heads())}`).join('') : '<div class="nothing">No library items yet.</div>';
    projects.querySelector('.all').innerHTML = group(list, `<button class="${view === 'rows' ? 'row' : 'card'} new" data-new title="Start an empty project"><b>+</b><span>New project</span></button>`, heads());
    projects.querySelector('.count').textContent = list.length;
    for (const h of homes) { h.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view)); h.querySelector('[data-sortmenu] span').textContent = SORTS[sort]; }
  }

  // from one view or order to the other: every picture glides to its new place, the rest fades over (gliding text would be stretched on the way)
  let moving = null;
  const seen = h => [...h.querySelectorAll('[data-open]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  const name = (list, ids) => list.forEach(e => { const n = ids.get(e.dataset.open); if (n != null) e.querySelector('.im').style.viewTransitionName = `pic-${n}`; });
  function change(next) {
    ({ view = view, sort = sort } = next); localStorage.setItem(KEY, JSON.stringify({ view, sort })); closeMenus();
    const home = homes.find(h => h.classList.contains('on'));
    if (!home || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return draw();
    moving?.skipTransition();
    const ids = new Map([...home.querySelectorAll('[data-open]')].map((e, i) => [e.dataset.open, i]));
    name(seen(home), ids); document.documentElement.classList.add('gliding');
    const t = moving = document.startViewTransition(() => { draw(); name(seen(home), ids); });
    t.ready.catch(() => {});   // skipped by a newer one, or the window is hidden: the new view is there all the same
    t.finished.finally(() => { if (moving !== t) return; moving = null; document.documentElement.classList.remove('gliding'); home.querySelectorAll('[style*=view-transition-name]').forEach(e => { e.style.viewTransitionName = ''; }); });
  }

  const closeMenus = () => homes.forEach(h => { h.querySelector('.dd .float').hidden = true; h.querySelector('[data-sortmenu]').setAttribute('aria-expanded', false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
  document.addEventListener('click', e => {
    const on = s => e.target.closest(s), b = on('.browse [data-view],.browse [data-sort]'), m = on('[data-sortmenu]');
    if (m) { const box = m.nextElementSibling, open = box.hidden; closeMenus(); box.hidden = !open; m.setAttribute('aria-expanded', open);
      box.innerHTML = Object.entries(SORTS).map(([k, t]) => `<button data-sort="${k}"><i>${k === sort ? '✓' : ''}</i>${t}</button>`).join(''); return; }
    if (b) { const next = b.dataset.view ? { view: b.dataset.view } : { sort: b.dataset.sort }; if (next.view === view || next.sort === sort) closeMenus(); else change(next); return; }
    closeMenus(); const n = on('[data-new]'); if (n) newProject(n);
  });

  // an input in place of a name. done(text) on Enter, and on leaving it when keep is set; Escape leaves the name as it was
  function ask(box, { value = '', hint, keep, done }) {
    const inp = document.createElement('input'), sub = document.createElement('div'); inp.className = 'ren'; inp.value = value; inp.placeholder = 'Name'; inp.maxLength = 120; sub.className = 'hint';
    const tell = () => { sub.textContent = hint(inp.value.trim()); }; tell(); box.replaceChildren(inp, sub); inp.focus(); inp.select();
    let gone = false;
    const end = async save => { if (gone) return; gone = true; const text = inp.value.trim(); inp.disabled = true; if (save && text && text !== value) await done(text); inp.remove(); reload(); };
    inp.oninput = tell; inp.onblur = () => end(keep); inp.onclick = e => { e.stopPropagation(); e.preventDefault(); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') end(false); };
    inp.onkeyup = e => { if (e.key === ' ') e.preventDefault(); };   // the card around it is a button: a space must not press it
  }
  const post = url => fetch(url, { method: 'POST' }).then(r => r.json()).catch(() => ({ error: 'The app does not answer' }));
  function newProject(tile) {   // the server opens it in the preview
    const box = document.createElement('div'); box.className = tile.className + ' naming'; box.innerHTML = '<div class="tx"></div>'; tile.replaceWith(box);
    ask(box.firstChild, { hint: t => t ? `Folder: ${slug(t, 'new-project')}` : 'Enter makes it, Esc cancels', done: async t => { const r = await post(`/api/project/new?name=${encodeURIComponent(t)}`); if (r.error) toast(r.error, 6000); } });
  }
  function rename(card, x) {
    const used = x.usedBy?.length;
    ask(card.querySelector('.tx'), { value: x.name, keep: true, hint: t => used ? `The folder stays ${x.id}: ${x.usedBy.join(', ')} uses it` : `Folder: ${slug(t, x.id)}`,
      done: async t => { const r = await post(`/api/rename?path=${encodeURIComponent(x.path)}&name=${encodeURIComponent(t)}`); if (r.error) toast(r.error, 6000); } });
  }
  search.oninput = draw;
  return { draw, rename };
}
