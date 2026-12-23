import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { plainCopy } from '../viewer/export.js';

THREE.ColorManagement.enabled = false;   // as in viewer/three.js
const box = (mat, x = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.position.x = x; return m; };
const grey = () => new THREE.MeshStandardMaterial({ color: 0x808080 });

test('a saved model holds what is shown, and nothing that is only for the screen', () => {
  const root = new THREE.Group(), off = new THREE.Group(), dims = new THREE.Group(), plan = new THREE.Group(); off.visible = false; dims.name = 'dims'; plan.userData.underlay = 'plan.dxf';
  off.add(box(grey())); dims.add(box(grey())); plan.add(box(grey())); const fill = box(grey()); fill.layers.set(3);
  const own = box(new THREE.ShaderMaterial()); own.name = 'flow'; const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  root.add(off, dims, plan, fill, own, line, box(grey(), 7));
  const { copy, left } = plainCopy(THREE, root);
  assert.deepEqual(copy.children.map(c => c.matrix.elements[12]), [7]); assert.deepEqual(left, ['flow']);
});
test('colours: written in model.js they become linear, from a GLB file they already are; the open model keeps its own', () => {
  const root = new THREE.Group(), a = box(grey()), b = box(grey()); b.userData.fromFile = true; root.add(a, b);
  const [x, y] = plainCopy(THREE, root).copy.children;
  assert.ok(Math.abs(x.material.color.r - 0.216) < 0.002); assert.ok(Math.abs(y.material.color.r - 0.502) < 0.002); assert.ok(Math.abs(a.material.color.r - 0.502) < 0.002);
});
test('repeated parts come out one by one, in place, with their own colour', () => {
  const root = new THREE.Group(), many = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff }), 2); root.position.x = 100; many.position.y = 2;
  many.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0)); many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0)); many.setColorAt(0, new THREE.Color(1, 0, 0)); many.setColorAt(1, new THREE.Color(0, 0, 1)); root.add(many);
  const c = plainCopy(THREE, root).copy.children;
  assert.deepEqual(c.map(m => [m.matrix.elements[12], m.matrix.elements[13], m.material.color.getHex()]), [[1, 2, 0xff0000], [5, 2, 0x0000ff]]);
});
