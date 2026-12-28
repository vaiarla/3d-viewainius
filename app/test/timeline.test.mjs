// The arithmetic and the words of the timeline tile (viewer/timeline.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, check, fit, moment, span, ticks } from '../viewer/timeline.js';

const storm = o => ({ start: 0, end: 6, unit: 'h', seconds: 12, speed: 1, value: 0, ...o });
const names = c => ticks(c).filter(t => t.text != null).map(t => t.text);
const mekunu = storm({ end: 15, from: '2018-05-25T12:00' });

test('a moment stays inside; without a still picture there is always a moment', () => {
  assert.equal(fit(storm(), 9), 6); assert.equal(fit(storm(), -1), 0); assert.equal(fit(storm(), '2.5'), 2.5);
  assert.equal(fit(storm(), null), 0); assert.equal(fit(storm({ still: 'Deepest' }), null), null); assert.equal(fit(storm({ still: 'Deepest' }), 'still'), null);
});
test('what the tile could not show is refused', () => {
  const ok = storm({ key: 'x' }); assert.equal(check(ok), ok); check({ ...ok, from: '2018-05-25' }); check({ ...ok, from: '2018-05-25T12:00:30' });
  for (const bad of [{ end: 0 }, { end: NaN }, { seconds: 0 }, { from: '2018-05-25T12:00Z' }, { from: '2018-05-25T12:00+04:00' }, { from: '2018-13-45' }, { from: '2018-05-25', unit: '' }]) assert.throws(() => check({ ...ok, ...bad }), /timeline\('x'\)/, JSON.stringify(bad));
});
test('one play takes the seconds it was given, stands still at the end and starts again', () => {
  const c = storm(); let t = 0; while (c.value < 6) { advance(c, .05); t += .05; }
  assert.ok(Math.abs(t - 12) < .11, `took ${t} s`);
  assert.equal(advance(c, 1), false); assert.equal(c.value, 6); assert.equal(advance(c, 1), true); assert.equal(c.value, 0);
  const fast = storm({ speed: 2 }); advance(fast, 1); assert.equal(fast.value, 1);
  const still = storm({ value: null, still: 'Deepest' }); advance(still, .1); assert.equal(still.value, 0);
});
test('the moment in words, with minutes that never read 60', () => {
  assert.deepEqual(moment(storm(), 1.2), ['1 h 12 min', 'of 6 h']); assert.deepEqual(moment(storm(), 1.9999), ['2 h 00 min', 'of 6 h']); assert.deepEqual(moment(storm(), 6), ['6 h', 'of 6 h']);
  assert.deepEqual(moment(mekunu, 9.5), ['25 May 2018, 21:30', '9 h 30 min']); assert.equal(moment(mekunu, 12)[0], '26 May 2018, 00:00');
  assert.equal(moment(storm({ format: v => `step ${v}` }), 3)[0], 'step 3'); assert.equal(span(1.5, 'min'), '1 min 30 s');
});
test('the scale has few names, at round places, for any length', () => {
  assert.deepEqual(names(storm()), ['0 h', '1 h', '2 h', '3 h', '4 h', '5 h', '6 h']);
  assert.deepEqual(names(mekunu), ['12:00', '15:00', '18:00', '21:00', '00:00', '03:00']);
  assert.deepEqual(names(storm({ end: 365, unit: 'day', from: '2027-01-01' })).slice(0, 2), ['1 January', '2 March']);
  for (const unit of ['s', 'min', 'h', 'day', '', 'steps']) for (const end of [.01, 1, 7, 24, 100, 2000]) { const n = names(storm({ unit, end })).length; assert.ok(n >= 1 && n <= 8, `${end} ${unit}: ${n} names`); }
});
