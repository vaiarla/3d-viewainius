// The plan importer: a tiny DXF with one LINE and one 3DFACE must come out as line segments in metres.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPlan } from '../importers/dxf.mjs';

const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/line-and-face.dxf');

test('DXF: LINE and 3DFACE become segments, sized in metres', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-dxf-'));
  await importPlan(fixture, out, { log: () => {} });
  const m = JSON.parse(fs.readFileSync(path.join(out, 'underlay.json'), 'utf8'));
  assert.deepEqual(m.layers.map(l => l.name).sort(), ['SLAB', 'WALLS']);
  assert.equal(m.layers.find(l => l.name === 'WALLS').segments, 1);
  assert.ok(m.layers.find(l => l.name === 'SLAB').segments >= 4, '3DFACE must be drawn (dxf-parser keeps its corners in vertices)');
  assert.deepEqual(m.skipped, {});
  assert.equal(fs.statSync(path.join(out, 'underlay.bin')).size, m.segments * 4 * 4, 'bin holds x,y pairs for both ends of every segment');
  fs.rmSync(out, { recursive: true, force: true });
});
