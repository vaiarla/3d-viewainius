// A section cut fills only closed bodies: a wrong answer here paints hatching over the whole view.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { isClosed } from '../viewer/look.js';

test('closed bodies are recognised, open sheets are not', () => {
  const hole = new THREE.Shape([[0, 0], [4, 0], [4, 3], [0, 3]].map(p => new THREE.Vector2(...p))); hole.holes.push(new THREE.Path([[1, 1], [2, 1], [2, 2], [1, 2]].map(p => new THREE.Vector2(...p))));
  for (const g of [new THREE.BoxGeometry(1, 2, 3), new THREE.CylinderGeometry(1, 1, 2, 24), new THREE.SphereGeometry(1, 24, 12), new THREE.TorusGeometry(1, .2, 8, 24), new THREE.ExtrudeGeometry(hole, { depth: .2, bevelEnabled: false }), new THREE.BoxGeometry(1, 1, 1).toNonIndexed()]) assert.ok(isClosed(g), g.type);
  for (const g of [new THREE.PlaneGeometry(1, 1), new THREE.CylinderGeometry(1, 1, 2, 24, 1, true), new THREE.CircleGeometry(1, 12)]) assert.ok(!isClosed(g), g.type);
});
