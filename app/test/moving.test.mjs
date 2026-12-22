// Parts that move: the arithmetic of hinges and slides, and the drag of the handle.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { between, holdPoint, motion, nearestValue } from '../viewer/moving.js';
import { findParts } from '../viewer/parts.js';

const V = (...a) => new THREE.Vector3(...a), near = (v, w) => assert.ok(v.distanceTo(V(...w)) < 1e-9, `${v.toArray()} is not ${w}`);
const door = (o = {}) => ({ kind: 'hinge', at: V(1, 0, 2), axis: V(0, 1, 0), max: 90, dir: 1, value: 0, ...o }), drawer = (o = {}) => ({ kind: 'slide', at: V(), axis: V(0, 0, 1), max: 0.4, dir: 1, value: 0, ...o });

test('a hinge turns around its own line, a minus turns the other way', () => {
  near(V(2, 1, 2).applyMatrix4(motion(THREE, door(), 90)), [1, 1, 1]);
  near(V(2, 1, 2).applyMatrix4(motion(THREE, door({ dir: -1 }), 90)), [1, 1, 3]);
  near(V(1, 5, 2).applyMatrix4(motion(THREE, door(), 37)), [1, 5, 2]);
  near(V(3, 4, 5).applyMatrix4(motion(THREE, door(), 0)), [3, 4, 5]);
});
test('a slide moves along its axis', () => { near(V(1, 1, 1).applyMatrix4(motion(THREE, drawer(), 0.3)), [1, 1, 1.3]); near(V(1, 1, 1).applyMatrix4(motion(THREE, drawer({ dir: -1 }), 0.3)), [1, 1, 0.7]); });
test('a value stays between shut and open, whatever comes in', () => { assert.deepEqual([-5, 45, 500, NaN, undefined].map(v => between(door(), v)), [0, 45, 90, 0, 0]); });
test('the handle is near the free edge of a door, at the front of a drawer, in the middle of a sliding door', () => {
  near(holdPoint(THREE, door(), new THREE.Box3(V(1, 0, 1.98), V(2, 2, 2.02))), [1.75, 1, 2]);
  near(holdPoint(THREE, door({ at: V(0, 0, 0) }), new THREE.Box3(V(1, 0, -0.02), V(2, 2, 0.02))), [1.75, 1, 0]);   // the hinge line is away from the part
  near(holdPoint(THREE, door({ at: V(0.5, 0, 0) }), new THREE.Box3(V(0, 0, -0.02), V(1, 2, 0.02))), [0.75, 1, 0]);   // a pivot door turns about its middle
  near(holdPoint(THREE, drawer({ axis: V(0, 0, 3.28) }), new THREE.Box3(V(0, 0, -0.5), V(1, 0.2, 0))), [0.5, 0.1, 0]);   // a file in feet
  near(holdPoint(THREE, drawer(), new THREE.Box3(V(0, 0, -0.5), V(1, 0.2, 0))), [0.5, 0.1, 0]);
  near(holdPoint(THREE, drawer({ axis: V(1, 0, 0) }), new THREE.Box3(V(0, 0, 0), V(0.9, 2, 0.04))), [0.45, 1, 0.02]);
});
test('a drag follows the path, catches at both ends, and does not jump where the path runs back over itself', () => {
  const line = [[0, 0, 0], [50, 0, 45], [100, 0, 90]];
  assert.equal(Math.round(nearestValue(line, 70, 8, 60)), 63); assert.equal(nearestValue(line, 1, 0, 3), 0); assert.equal(nearestValue(line, 300, 0, 80), 90);
  const short = Array.from({ length: 31 }, (_, i) => [i * 50 / 30, 0, i * 3]); assert.equal(Math.round(nearestValue(short, 25, 30, 0)), 45);   // a short way, and the mouse beside it
  const back = [[0, 0, 0], [100, 0, 45], [0, 0, 90]];   // a door seen from its edge
  assert.ok(nearestValue(back, 60, 0, 20) < 45); assert.ok(nearestValue(back, 60, 0, 70) > 45);
  assert.equal(nearestValue([[5, 5, 0], [5, 5, 90]], 5, 5, 40), 40);   // seen along its way: nothing to follow
});
test('a door with its handle is one part, apart from the wall it touches', () => {
  const root = new THREE.Group(), leaf = new THREE.Group(), box = (x, src) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); m.position.x = x; m.userData.src = src; return m; };
  leaf.userData.move = 'door'; leaf.add(box(1, 'a:1'), box(1.2, 'a:2')); root.add(box(0, 'a:1'), leaf);
  const parts = findParts(THREE, root); assert.equal(parts.length, 2); assert.deepEqual(parts.map(p => p.key).sort(), ['a:1#0', 'move:door#0']);
});
test('in a model that is one imported file, a door of several meshes is still one part', () => {
  const root = new THREE.Group(), file = new THREE.Group(), leaf = new THREE.Group(), mesh = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  file.userData.file = 'door.glb'; leaf.userData.move = 'door'; leaf.add(mesh(), mesh()); file.add(mesh(), leaf); root.add(file);
  const parts = findParts(THREE, root); assert.equal(parts.length, 2); assert.deepEqual(parts.find(p => p.key === 'move:door#0').objects, [leaf]);
});
