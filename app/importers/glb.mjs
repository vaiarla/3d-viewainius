// Writes triangle meshes to a .glb using glTF-Transform (github.com/donmccurdy/glTF-Transform, MIT).
// meshes: [{ name, position: Float32Array, normal?: Float32Array, index: Uint32Array, color: [r,g,b] (sRGB 0..1) }]
import { Document, NodeIO } from '@gltf-transform/core';
import { dedup, weld, prune } from '@gltf-transform/functions';

const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);   // glTF colours are linear

export async function writeGLB(file, meshes) {
  const doc = new Document(); const buf = doc.createBuffer(); const scene = doc.createScene();
  const mats = new Map();
  for (const m of meshes) {
    const key = m.color.map(v => v.toFixed(3)).join(',');
    if (!mats.has(key)) mats.set(key, doc.createMaterial(key).setBaseColorFactor([...m.color.map(lin), 1]).setMetallicFactor(0.1).setRoughnessFactor(0.6).setDoubleSided(true));
    const prim = doc.createPrimitive().setMaterial(mats.get(key))
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(m.position).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(m.index).setBuffer(buf));
    if (m.normal) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(m.normal).setBuffer(buf));
    scene.addChild(doc.createNode(m.name).setMesh(doc.createMesh(m.name).addPrimitive(prim)));
  }
  await doc.transform(dedup(), weld(), prune());   // share repeated data, merge duplicate vertices, drop unused
  await new NodeIO().write(file, doc);
}
