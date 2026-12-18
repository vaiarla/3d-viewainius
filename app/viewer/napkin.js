// The napkin: a whiteboard over the view for a rough sketch of what the user wants built.
// Five markers and an eraser (drawing by signature_pad). Every change is saved to
// workspace/.viewer/napkin.{json,png}; Claude Code gets the picture with the user's next message.
// Separate from markup.js on purpose: marks point at parts of the 3D model, the napkin is a blank sheet.
import SignaturePad from 'signature_pad';

const PAPER = '#FBF7EE';
export const INKS = [['black', '#1E140D'], ['red', '#D7263D'], ['blue', '#1B6CA8'], ['green', '#2E8B57'], ['orange', '#E8692C']];
const PEN = { minWidth: 1.2, maxWidth: 3.2 }, ERASER = { minWidth: 18, maxWidth: 22 };
const PICTURE_WIDTH = 1400;   // px: wide enough to read, small enough for Claude to look at
const SAVE_AFTER_MS = 400;

export function createNapkin({ stageEl, getPath, toast }) {
  let open = false, tool = 'black', sent = false, timer = null;
  const el = document.createElement('div'); el.id = 'napkin'; el.hidden = true;
  el.innerHTML = '<div class="sheet"><canvas></canvas><span class="credit">Napkin design © Girts</span></div><div class="nbar float"></div>';   // a sheet floating over the dimmed model
  stageEl.append(el);
  const sheet = el.querySelector('.sheet'), cv = el.querySelector('canvas'), bar = el.querySelector('.nbar');
  const pad = new SignaturePad(cv, { ...PEN, penColor: INKS[0][1] });

  // a canvas forgets its drawing when it changes size: draw the strokes again
  function resize() {
    if (!open) return;
    const k = devicePixelRatio || 1, data = pad.toData();
    cv.width = sheet.clientWidth * k; cv.height = sheet.clientHeight * k; cv.getContext('2d').scale(k, k);
    pad.fromData(data);
  }
  new ResizeObserver(resize).observe(sheet);

  function setTool(t) {
    tool = t; const ink = INKS.find(i => i[0] === t);
    Object.assign(pad, ink ? { ...PEN, penColor: ink[1], compositeOperation: 'source-over' } : { ...ERASER, compositeOperation: 'destination-out' });
    render();
  }
  function render() {
    const n = pad.toData().length;
    bar.innerHTML = INKS.map(([name, hex]) => `<button class="ink" data-tool="${name}" aria-pressed="${tool === name}" title="${name} marker" style="--ink:${hex}"></button>`).join('') +
      `<button class="chip" data-tool="eraser" aria-pressed="${tool === 'eraser'}">Eraser</button><span class="sep"></span>` +
      `<button class="chip" data-a="undo">Undo</button><button class="chip" data-a="clear">Clear</button><button class="chip" data-a="close" title="N or Esc">Back to model</button>${n ? '<button class="chip go" data-a="send" title="Saves the sketch and brings Claude Code to the front">Send to Claude</button>' : ''}` +
      `<span class="note">${n ? (sent ? 'Claude has seen this' : 'Claude sees this with your next message') : 'Sketch what you want. Rough is fine.'}</span>`;
  }
  bar.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    if (b.dataset.a === 'undo') { const d = pad.toData(); d.pop(); pad.fromData(d); changed(); }
    if (b.dataset.a === 'clear') { pad.clear(); changed(); }
    if (b.dataset.a === 'close') toggle();
    if (b.dataset.a === 'send') send(); };
  pad.addEventListener('endStroke', changed);

  function changed() { sent = false; render(); clearTimeout(timer); timer = setTimeout(save, SAVE_AFTER_MS); }
  // the picture Claude reads: the strokes on paper (erased areas show paper, not holes), at a sensible size
  function picture() {
    const out = document.createElement('canvas'), s = Math.min(1, PICTURE_WIDTH / cv.width);
    out.width = Math.round(cv.width * s); out.height = Math.round(cv.height * s);
    const g = out.getContext('2d'); g.fillStyle = PAPER; g.fillRect(0, 0, out.width, out.height); g.drawImage(cv, 0, 0, out.width, out.height);
    return new Promise(ok => out.toBlob(ok, 'image/png'));
  }
  async function save() {
    const strokes = pad.toData();
    if (!strokes.length) { await fetch('/api/napkin/clear', { method: 'POST' }); return; }
    await fetch('/api/napkin.png', { method: 'POST', body: await picture() });   // the picture first: the note below says it is there
    await fetch('/api/napkin', { method: 'POST', body: JSON.stringify({ path: getPath(), at: new Date().toISOString(), strokes }) });
  }
  // the app cannot type for the user: it saves the sketch, steps aside and brings Claude Code's terminal forward
  async function send() {
    clearTimeout(timer); await save(); if (open) toggle();
    const r = await fetch('/api/claude/front', { method: 'POST' }).then(r => r.json()).catch(() => ({}));
    toast(r.ok ? `Sketch is with Claude: tell it what you want in ${r.app}` : 'Sketch saved. No Claude Code session is running in this workspace: start one, it gets the sketch with your first message', 7000);
  }
  async function toggle() {
    open = !open; el.hidden = !open; if (open) el.animate([{ opacity: 0 }, { opacity: 1 }], 160), sheet.animate([{ transform: 'translateY(14px) scale(.97)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
    if (open) {
      resize();
      if (!pad.toData().length) { const saved = await fetch('/api/napkin').then(r => r.json()).catch(() => null); if (saved?.strokes?.length) pad.fromData(saved.strokes); }
      setTool(tool);
    }
    return open;
  }
  render();
  return { toggle, isOpen: () => open, consumed() { sent = true; render(); } };
}
