// Which mouse button or trackpad gesture turns, moves and zooms the camera. The user picks a set in Settings.
// camera-controls has one action per button and reads it on every mouse move, so the action is decided once,
// when the button goes down, and stays until the next press (letting go of Shift during a drag changes nothing).
export const PRESETS = {
  now: { name: 'Standard', rotate: 'Left-drag', pan: 'Right-drag, or Shift + drag', zoom: 'Wheel, two fingers or pinch', hint: 'drag turn · scroll zoom · right-drag move',
    left: 'rotate', shiftLeft: 'pan', middle: 'zoom', right: 'pan' },
  claude: { name: 'Claude', rotate: 'Left-drag, or Shift + two fingers', pan: 'Two fingers, or Shift + drag', zoom: 'Pinch or wheel', hint: 'drag turn · pinch zoom · two fingers move',
    left: 'rotate', shiftLeft: 'pan', middle: 'rotate', right: 'pan', swipe: 'pan', shiftSwipe: 'rotate' },
  sketchup: { name: 'SketchUp', rotate: 'Middle-drag', pan: 'Shift + middle-drag', zoom: 'Wheel, two fingers or pinch', hint: 'middle-drag turn · shift + it move', mouse: true,
    middle: 'rotate', shiftMiddle: 'pan' },
  fusion: { name: 'Fusion', rotate: 'Shift + middle-drag', pan: 'Middle-drag', zoom: 'Wheel, two fingers or pinch', hint: 'middle-drag move · shift + it turn', mouse: true,
    middle: 'pan', shiftMiddle: 'rotate' },
  solidworks: { name: 'SolidWorks', rotate: 'Middle-drag', pan: 'Ctrl + middle-drag', zoom: 'Wheel, two fingers or pinch', hint: 'middle-drag turn · ctrl + it move', mouse: true,
    middle: 'rotate', ctrlMiddle: 'pan' },
};
const BUTTONS = ['left', 'middle', 'right'];
const cap = s => s[0].toUpperCase() + s.slice(1);

// what a press does: 'rotate' | 'pan' | 'zoom' | 'none'. moving: the Move tool is on, so the left button moves the model
export function actionFor(preset, e, moving = false) {
  const b = BUTTONS[e.button], p = PRESETS[preset] || PRESETS.now; if (!b) return 'none';
  if (moving && b === 'left') return 'pan';
  return (e.shiftKey && p['shift' + cap(b)]) || (e.ctrlKey && p['ctrl' + cap(b)]) || p[b] || 'none';
}
// a wheel with steps, or fingers on a trackpad? Browsers don't say; the first event of a scroll gives it away.
// macOS reports wheel steps as multiples of 4.000244; fingers give whole numbers.
export function isWheel(e) {
  const w = e.wheelDeltaY || e.wheelDeltaX || 0, d = Math.abs(e.deltaY || e.deltaX);   // Shift turns a wheel step sideways
  const n = Math.round(d / 4.000244), steps = n > 0 && !Number.isInteger(d) && Math.abs(d - n * 4.000244) < 1e-4 * n;
  return e.deltaMode === 1 || (w !== 0 && w % 120 === 0) || steps || (!(e.deltaX && e.deltaY) && d >= 50);
}

export function createNavigation({ ctl, ACTION, el, canvas }) {
  const ACT = { rotate: ACTION.ROTATE, pan: ACTION.TRUCK, zoom: ACTION.DOLLY, none: ACTION.NONE };
  let preset = localStorage.getItem('controls'), moving = false, scroll = { at: -1e9, wheel: true };
  if (!PRESETS[preset]) preset = 'now';
  // capture: before camera-controls sees the event
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || !BUTTONS[e.button]) return;
    ctl.mouseButtons[BUTTONS[e.button]] = ACT[actionFor(preset, e, moving)];
  }, true);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('wheel', e => {
    if (e.nav || e.target.closest?.('#napkin')) return;   // the one sent below; the sheet covers the model
    if (e.timeStamp - scroll.at > 150) scroll.wheel = isWheel(e); scroll.at = e.timeStamp;
    const p = PRESETS[preset], swipe = !e.ctrlKey && !scroll.wheel && (e.shiftKey ? p.shiftSwipe : p.swipe);
    ctl.mouseButtons.wheel = ACT[swipe || 'zoom'];
    if (!e.ctrlKey && (e.target === canvas || !e.target.closest?.('.grip, .mv'))) return;   // over the arrow of a section cut or the handle of a door: pass it on
    // a pinch arrives as Ctrl + wheel, and camera-controls would change the lens instead of the distance (no view puts
    // that back): send it on as a plain wheel event
    e.preventDefault(); e.stopPropagation(); send(e, e.deltaX, e.deltaY, e.deltaMode);
  }, { capture: true, passive: false });
  function send(e, deltaX, deltaY, deltaMode = 0) {
    const c = new WheelEvent('wheel', { deltaX, deltaY, deltaMode, clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true });
    c.nav = true; canvas.dispatchEvent(c);
  }
  // Safari's engine (the Mac app) reports a pinch as its own gesture, with the scale since it began.
  // camera-controls multiplies the distance by 0.95 for every 10 units of wheel: the logarithm turns a scale into that.
  let scale = 1; const onSheet = e => e.target.closest?.('#napkin');
  el.addEventListener('gesturestart', e => { e.preventDefault(); scale = 1; });
  el.addEventListener('gesturechange', e => { e.preventDefault(); if (!(e.scale > 0) || onSheet(e)) return;
    ctl.mouseButtons.wheel = ACT.zoom; send(e, 0, 10 * Math.log(e.scale / scale) / Math.log(0.95)); scale = e.scale; });
  return {
    turns: e => actionFor(preset, e, moving) === 'rotate',
    get preset() { return preset; }, set preset(p) { if (PRESETS[p]) { preset = p; localStorage.setItem('controls', p); } },
    get moving() { return moving; }, set moving(on) { moving = on; },
  };
}
