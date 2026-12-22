import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findParts, matchParts } from '../viewer/parts.js';

const at = (x, y, z, src, s = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s)); m.position.set(x, y, z); m.userData.src = src; return m; };
test('what one line of model.js made and touches is one part; two chairs stay two', () => {
  const root = new THREE.Group(), layer = new THREE.Group(); root.add(layer);
  for (const x of [0, 5]) layer.add(at(x, 0, 0, 'm.js:9'), at(x, 1, 0, 'm.js:9 (via line 3)'), at(x, 2, 0, 'm.js:9 (via line 4)'));
  layer.add(at(0, -1, 0, 'm.js:4'));   // the floor under a chair was made elsewhere
  assert.deepEqual(findParts(THREE, root).map(p => p.key + ' ' + p.objects.length), ['m.js:9#0 3', 'm.js:9#1 3', 'm.js:4#0 1']);
});
test('a placed item and an imported file are one part each; a model that is only one file comes apart', () => {
  const root = new THREE.Group(), item = new THREE.Group(), file = new THREE.Group(); item.userData.item = 'pump'; file.userData.file = 'a.glb'; item.add(at(0, 0, 0, 'i'), at(9, 0, 0, 'i')); file.add(at(0, 3, 0, 'f'), at(0, 9, 0, 'f')); root.add(item, file);
  assert.deepEqual(findParts(THREE, root).map(p => p.key), ['pump#0', 'a.glb#0']);
  root.remove(item); assert.equal(findParts(THREE, root).length, 2);
});
test('dimension lines and labels are no parts', () => {
  const root = new THREE.Group(), dims = new THREE.Group(); dims.name = 'dims'; dims.add(at(0, 0, 0, 'd')); root.add(dims); assert.equal(findParts(THREE, root).length, 0);
});
test('a lone library item stays whole', () => {
  const root = new THREE.Group(), item = new THREE.Group(); item.userData.item = 'chair'; item.add(at(0, 0, 0, 'i'), at(0, 5, 0, 'i')); root.add(item); assert.equal(findParts(THREE, root).length, 1);
});
test('a hidden part is found again after an edit moved the lines; a deleted one is not swapped for another', () => {
  const build = (...m) => { const r = new THREE.Group(); r.add(...m); return findParts(THREE, r); };
  const old = build(at(0, 0, 0, 'm.js:41:3'), at(5, 0, 0, 'm.js:42:3'));
  const moved = build(at(9, 0, 0, 'm.js:41:3'), at(0, 0, 0, 'm.js:42:3'), at(5, 0, 0, 'm.js:43:3'));
  assert.deepEqual([...matchParts(old, moved, ['m.js:42:3#0'])], ['m.js:43:3#0']);
  assert.deepEqual([...matchParts(old, build(at(0, 0, 0, 'm.js:42:3')), ['m.js:42:3#0'])], []);
  assert.deepEqual([...matchParts(old, build(at(0, 0, 0, 'm.js:42:3'), at(6, 0, 0, 'm.js:43:3')), ['m.js:42:3#0'])], ['m.js:43:3#0']);   // moved by the edit: by order
});
