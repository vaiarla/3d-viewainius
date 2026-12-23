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
  const lid = box(new THREE.MeshBasicMaterial({ colorWrite: false }), 9);   // unseen, only throws a shadow
  root.add(off, dims, plan, fill, own, line, lid, box(grey(), 7));
  const { copy, left } = plainCopy(THREE, root);
  assert.deepEqual(copy.children.map(c => c.matrix.elements[12]), [7]); assert.deepEqual(left, ['flow (it has a shader of its own)']);
});
test('colours are the ones the app draws with, whether written in model.js or read from a file; unused vertex colours stay out', () => {
  const root = new THREE.Group(), a = box(grey()), b = box(new THREE.MeshStandardMaterial({ vertexColors: true })); for (const m of [a, b]) m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3)); root.add(a, b);
  const [x, y] = plainCopy(THREE, root).copy.children;
  assert.equal(x.material.color.getHex(), 0x808080); assert.ok(!x.geometry.attributes.color); assert.ok(y.geometry.attributes.color); assert.ok(a.geometry.attributes.color, 'the open model keeps its own');
});
test('a box with one side left open keeps its other five', () => {
  const root = new THREE.Group(), open = grey(); open.visible = false; root.add(box([open, grey(), grey(), grey(), grey(), grey()]));
  const { copy, left } = plainCopy(THREE, root); assert.equal(copy.children[0].geometry.groups.length, 5); assert.deepEqual(left, []);
});
test('a missing picture or a special material does not stop the file: it is named', () => {
  const root = new THREE.Group(), wood = grey(); wood.name = 'wood'; wood.map = new THREE.Texture(); root.add(box(wood), box(new THREE.MeshNormalMaterial()));
  const { copy, left } = plainCopy(THREE, root); assert.equal(copy.children[0].material.map, null); assert.ok(copy.children[1].material.color); assert.ok(wood.map, 'the open model keeps its own');
  assert.equal(left.length, 2); assert.match(left[0], /wood/);
});
test('a figure is saved in its pose', () => {
  const root = new THREE.Group(), g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.position.count, bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, grey());
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  m.add(bone); m.bind(new THREE.Skeleton([bone])); bone.position.y = 3; root.add(m);
  const c = plainCopy(THREE, root).copy.children[0]; c.geometry.computeBoundingBox(); assert.equal(c.geometry.boundingBox.max.y, 3.5); assert.ok(!c.geometry.attributes.skinIndex);
});
test('repeated parts come out one by one, in place, with their own colour', () => {
  const root = new THREE.Group(), many = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff }), 2); root.position.x = 100; many.position.y = 2;
  many.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0)); many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0)); many.setColorAt(0, new THREE.Color(1, 0, 0)); many.setColorAt(1, new THREE.Color(0, 0, 1)); root.add(many);
  const c = plainCopy(THREE, root).copy.children;
  assert.deepEqual(c.map(m => [m.matrix.elements[12], m.matrix.elements[13], m.material.color.getHex()]), [[1, 2, 0xff0000], [5, 2, 0x0000ff]]);
});
