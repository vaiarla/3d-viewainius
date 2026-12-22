// A section cut fills only closed bodies: a wrong answer here paints hatching over the whole view.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { closedBodies } from '../viewer/look.js';

test('closed bodies are recognised, open sheets are not', () => {
  const hole = new THREE.Shape([[0, 0], [4, 0], [4, 3], [0, 3]].map(p => new THREE.Vector2(...p))); hole.holes.push(new THREE.Path([[1, 1], [2, 1], [2, 2], [1, 2]].map(p => new THREE.Vector2(...p))));
  for (const g of [new THREE.BoxGeometry(1, 2, 3), new THREE.CylinderGeometry(1, 1, 2, 24), new THREE.SphereGeometry(1, 24, 12), new THREE.TorusGeometry(1, .2, 8, 24), new THREE.ExtrudeGeometry(hole, { depth: .2, bevelEnabled: false }), new THREE.BoxGeometry(1, 1, 1).toNonIndexed()]) assert.equal(closedBodies(g), 'all', g.type);
  for (const g of [new THREE.PlaneGeometry(1, 1), new THREE.CylinderGeometry(1, 1, 2, 24, 1, true), new THREE.CircleGeometry(1, 12)]) assert.equal(closedBodies(g), null, g.type);
});
test('in meshes baked together, only the closed bodies count', () => {
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), sheet = new THREE.PlaneGeometry(1, 1).translate(5, 0, 0).toNonIndexed();
  const kept = closedBodies(mergeGeometries([sheet, box])); assert.equal(kept.length, 36); assert.equal(Math.min(...kept), 6);
});
