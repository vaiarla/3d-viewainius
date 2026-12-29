// The timeline: a model that tells a story with a start and an end (a flood, a day of sun, an assembly) declares it with
// ctx.timeline(), stage.js plays it, and this file draws its tile: play, a scale to drag or scroll through, the moment in words.
// Motion that only repeats (air, water in a pipe) is onFrame with a toggle, and gets no tile.
const HOLD = 1.5;   // seconds it stands still at the end before it starts again
const MS = { s: 1e3, min: 6e4, h: 36e5, day: 864e5 };
const STEPS = { s: [1, 2, 5, 10, 15, 30, 60], min: [1, 2, 5, 10, 15, 30, 60], h: [.25, .5, 1, 2, 3, 6, 12, 24, 48], day: [1, 2, 7, 14, 30, 60, 90, 180, 365] };
const two = n => String(n).padStart(2, '0'), round = v => +v.toFixed(6);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// what a model may ask for; throws when the tile could not show it. The date is taken as written, so a time zone has no meaning
export function check(c) {
  const no = why => { throw new Error(`timeline('${c.key}'): ${why}`); };
  if (!(Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)) no('end must be after start');
  if (!(c.seconds > 0)) no('seconds must be more than 0');
  if (c.from && !(/^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d)?)?$/.test(c.from) && Number.isFinite(Date.parse(c.from)) && MS[c.unit])) no("from needs a date like '2018-05-25T12:00', without a time zone, and a unit: s, min, h or day");
  return c;
}
// a moment inside the timeline; null is the still picture (c.still), when there is one
export function fit(c, v) {
  if (v == null || v === 'still' || !Number.isFinite(+v)) return c.still ? null : c.start;
  return Math.min(c.end, Math.max(c.start, +v));
}
// dt seconds further, at the speed the user picked. true: the moment changed
export function advance(c, dt) {
  if (c.value == null) { c.value = c.start; c.hold = 0; return true; }
  if (c.value >= c.end) { c.hold = (c.hold || 0) + dt; if (c.hold < HOLD) return false; c.value = c.start; c.hold = 0; return true; }
  c.hold = 0; c.value = Math.min(c.end, c.value + dt * c.speed * (c.end - c.start) / c.seconds); return true;
}
// a length of time in words: 1 h 12 min
export function span(v, unit) {
  if (unit === 'h') { const m = Math.round(v * 60), h = Math.floor(m / 60); return m % 60 || !h ? `${h} h ${two(m % 60)} min` : `${h} h`; }
  if (unit === 'min') { const s = Math.round(v * 60); return s % 60 ? `${Math.floor(s / 60)} min ${two(s % 60)} s` : `${s / 60} min`; }
  const n = unit === 's' ? v.toFixed(1) : String(+v.toFixed(unit === 'day' ? 0 : 1)); return unit ? `${n} ${unit}` : n;
}
// the clock that a moment stands for, when the model says when the story began (from: '2018-05-25T12:00'). No time zones: as written
const clockAt = (c, v) => { const d = new Date(Date.parse(c.from.length > 10 ? c.from + 'Z' : c.from) + (v - c.start) * MS[c.unit]); return { day: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, year: d.getUTCFullYear(), time: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` }; };
// the moment as the tile shows it: [large, small]
export function moment(c, v) {
  if (c.format) return [c.format(v), ''];
  if (c.from) { const t = clockAt(c, v); return [c.unit === 'day' ? `${t.day} ${t.year}` : `${t.day} ${t.year}, ${t.time}`, span(v - c.start, c.unit)]; }
  const at = c.unit === 'h' && v < c.end ? `${Math.floor(Math.round(v * 60) / 60)} h ${two(Math.round(v * 60) % 60)} min` : span(v, c.unit);
  return [at, `of ${span(c.end, c.unit)}`];
}
// the marks on the scale: at most 8 with a name, and one without between two of them. [{ at: 0 to 1, text }]
export function ticks(c) {
  const len = c.end - c.start, ten = 10 ** Math.floor(Math.log10(len / 8)), list = [...(STEPS[c.unit] || []), ...[1, 2, 5, 10, 20, 50].map(k => k * ten)].sort((a, b) => a - b);
  const step = c.every || list.find(s => len / s <= 7.001) || len, out = [];
  for (let i = 0; i * step / 2 <= len * 1.0001; i++) { const v = round(c.start + i * step / 2); if (i % 2) { out.push({ at: (v - c.start) / len, text: null }); continue; }
    let text; if (c.tick) text = c.tick(v); else if (c.from) { const t = clockAt(c, v); text = c.unit === 'day' || step * MS[c.unit] >= MS.day ? t.day : t.time; } else text = c.unit ? `${v} ${c.unit}` : String(v);
    out.push({ at: (v - c.start) / len, text }); }
  return out;
}

const icon = d => `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">${d}</svg>`;
const line = d => `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SIZE = line('<rect x="1.5" y="2.5" width="11" height="9" rx="2"/><path d="M4 8.8h6"/>'), ARROW = line('<path d="M3 5l4 4 4-4"/>');
const PLAY = icon('<path d="M4 2l8 5-8 5z"/>'), PAUSE = icon('<path d="M3 2h3v10H3zM8 2h3v10H8z"/>');

// Three sizes: full, small (one line, no scale) and folded like the other cards. folded(): was it folded; onSize: its height changed
export function createTimeline({ el, stage, esc, toast, folded, onSize }) {
  let drawn = null, small = localStorage.getItem('timeline') === 'small';   // drawn: what the scale was drawn for
  const now = () => stage.model?.controls.find(c => c.type === 'timeline' && c.show), $ = s => el.querySelector(s);
  // the model, the user or Claude changed something: the whole tile
  function sync() {
    const c = now(); el.hidden = !c; if (!c) { drawn = null; return; }
    const marks = ticks(c), key = JSON.stringify([stage.model.dir, stage.lang, c.key, c.name, c.sub, c.still, c.start, c.end, marks, small]);
    if (key !== drawn) { drawn = key;
      el.classList.toggle('small', small); el.classList.toggle('min', !!folded());
      const play = '<button class="play"></button>', scale = `<div class="ts"><div class="track"><input type="range" min="0" max="1000" step="any" aria-label="${esc(stage.tr(c.name))}"></div>${small ? '' : `<div class="tm">${marks.map(m => `<i class="${m.text == null ? '' : 'b'}" style="left:${m.at * 100}%"></i>${m.text == null ? '' : `<span style="left:${m.at * 100}%">${esc(m.text)}</span>`}`).join('')}</div>`}</div>`;
      el.innerHTML = `<div class="ph"><span title="${esc(stage.tr(c.name))}">${esc(stage.tr(c.name))}</span><em>${esc(stage.tr(c.sub ?? ''))}</em>${small ? play + scale : ''}<output></output><button class="ib" data-a="size" title="${small ? 'Full size' : 'Small'}" aria-label="${small ? 'Full size' : 'Small'}">${SIZE}</button><button class="ib" data-collapse="timeline" title="Collapse or expand" aria-label="Collapse or expand"><i>${ARROW}</i></button></div>
        ${small ? '' : `<div class="tr">${play}${scale}<button class="chip" data-a="speed" title="Speed"></button>${c.still ? `<button class="chip" data-a="still">${esc(stage.tr(c.still))}</button>` : ''}</div>`}`; }
    move();
  }
  // only the moment changed
  function move() {
    const c = now(); if (!c || !drawn) return; const off = c.value == null, k = off ? 0 : (c.value - c.start) / (c.end - c.start), input = $('input'), [big, more] = off ? [stage.tr(c.still), ''] : moment(c, c.value);
    input.value = k * 1000; input.setAttribute('aria-valuetext', big); input.parentElement.style.setProperty('--lo', k * 100 + '%'); input.parentElement.classList.toggle('off', off);
    $('output').innerHTML = `${esc(big)}${more ? ` <small>${esc(more)}</small>` : ''}`;
    const b = $('.play'), want = c.playing ? 'Pause (Space)' : 'Play (Space)'; if (b.title !== want) { b.title = want; b.setAttribute('aria-label', want); b.innerHTML = c.playing ? PAUSE : PLAY; }
    const speed = $('[data-a=speed]'); if (speed) speed.textContent = `${c.speed === .5 ? '½' : c.speed}×`; $('[data-a=still]')?.setAttribute('aria-pressed', off);
  }
  function toggle() {
    const c = now(); if (!c) return false;
    if (stage.look.apart && !c.playing) toast('The parts are pulled apart: press Reset, then play', 3500); else stage.play(c.key, !c.playing);
    return true;
  }
  el.addEventListener('click', e => { const b = e.target.closest('button'), c = now(); if (!b || !c) return;
    if (b.matches('.play')) toggle();
    if (b.dataset.a === 'size') { if (!el.classList.contains('min')) small = !small; else $('[data-collapse]').click(); localStorage.setItem('timeline', small ? 'small' : 'full'); sync(); onSize(); }   // folded: it opens first, in the size it had
    if (b.dataset.a === 'speed') { c.speed = c.speed === 1 ? 2 : c.speed === 2 ? .5 : 1; move(); }
    if (b.dataset.a === 'still') stage.setControl(c.key, null); });
  const at = i => { const c = now(); return c.start + i.value / 1000 * (c.end - c.start); };
  el.addEventListener('input', e => { if (now()) stage.seek(now().key, at(e.target)); });
  el.addEventListener('wheel', e => { const c = now(); if (!c) return; e.preventDefault();
    const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
    stage.seek(c.key, (c.value ?? c.start) + d * (c.end - c.start) / 1500); }, { passive: false });
  // arrows on the scale: a hundredth of the story; the browser's own step would be too fine to see
  el.addEventListener('keydown', e => { const c = now(); if (!c || !e.target.matches('input')) return;
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (d) { e.preventDefault(); stage.seek(c.key, (c.value ?? c.start) + d * (c.end - c.start) / 100); } if (e.key === ' ') { e.preventDefault(); toggle(); } });
  return { sync, move, toggle };
}
