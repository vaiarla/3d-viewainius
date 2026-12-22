// The camera controls: the standard set must stay as users know it, and every set must be able to turn and move.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, actionFor, isWheel } from '../viewer/navigation.js';

const press = (button, mod) => ({ button, shiftKey: mod === 'shift', ctrlKey: mod === 'ctrl' });
test('standard controls: left turns, right moves, Shift + left moves, middle zooms', () => {
  assert.deepEqual([press(0), press(2), press(0, 'shift'), press(1)].map(e => actionFor('now', e)), ['rotate', 'pan', 'pan', 'zoom']);
  assert.equal(actionFor('gone in a later version', press(0)), 'rotate');
});
test('every set of controls can turn and move, and names how', () => {
  for (const [k, p] of Object.entries(PRESETS)) {
    const does = [0, 1, 2].flatMap(b => [undefined, 'shift', 'ctrl'].map(m => actionFor(k, press(b, m))));
    assert.ok(does.includes('rotate') && does.includes('pan'), k); assert.ok(p.name && p.rotate && p.pan && p.zoom && p.hint, k);
  }
  assert.equal(actionFor('solidworks', press(1, 'ctrl')), 'pan'); assert.equal(actionFor('fusion', press(1, 'shift')), 'rotate');
});
test('the Move tool lends the left button to moving, in every set', () => {
  for (const k of Object.keys(PRESETS)) assert.equal(actionFor(k, press(0), true), 'pan');
});
test('a wheel step and two fingers on a trackpad are told apart', () => {
  for (const e of [{ deltaMode: 1, deltaX: 0, deltaY: 3 }, { deltaMode: 0, deltaX: 0, deltaY: 120, wheelDeltaY: -120 }, { deltaMode: 0, deltaX: 0, deltaY: 4.000244140625, wheelDeltaY: -12 }, { deltaMode: 0, deltaX: 100, deltaY: 0 }, { deltaMode: 0, deltaX: 0, deltaY: 12.000732421875, wheelDeltaY: -36 }, { deltaMode: 0, deltaX: 0, deltaY: 20.001220703125, wheelDeltaY: -60 }]) assert.ok(isWheel(e));
  for (const e of [{ deltaMode: 0, deltaX: 1, deltaY: 7, wheelDeltaY: -21 }, { deltaMode: 0, deltaX: 0, deltaY: 1, wheelDeltaY: -3 }, { deltaMode: 0, deltaX: 0, deltaY: 4, wheelDeltaY: -12 }, { deltaMode: 0, deltaX: 0, deltaY: 12, wheelDeltaY: -36 }]) assert.ok(!isWheel(e));
});
