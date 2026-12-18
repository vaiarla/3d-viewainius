// STEP (.stp/.step) -> library item. Uses occt-import-js (OpenCascade compiled to WebAssembly).
//   node app/importers/step.mjs <file.stp> <item-id> [--up z|y] [--name "..."] [--category ...] [--force]
// Writes workspace/library/items/<item-id>/{model.glb, model.js, item.json, import-report.json}.
// Never overwrites an existing model.js or item.json (only model.glb and the report).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { workspace } from '../paths.mjs';
import { writeGLB } from './glb.mjs';

const require = createRequire(import.meta.url);
const [file, id, ...rest] = process.argv.slice(2);
const opt = k => { const i = rest.indexOf('--' + k); return i < 0 ? null : (rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : true); };
if (!file || !id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) { console.error('usage: step.mjs <file.stp> <item-id (lowercase-with-dashes)> [--up z|y] [--name ..] [--category ..] [--force]'); process.exit(1); }

const BUDGET = 500_000, HARD = 5_000_000;   // triangles
const up = opt('up') || 'z';
const t0 = Date.now();
const occt = await require('occt-import-js')();
const r = occt.ReadStepFile(new Uint8Array(fs.readFileSync(file)), { linearUnit: 'meter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.5 });
if (!r.success) { console.error('could not read the STEP file'); process.exit(2); }

// collect meshes, convert to y-up, compute bounds
let tris = 0; const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
const meshes = r.meshes.map(m => {
  const p = Float32Array.from(m.attributes.position.array), n = m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : null;
  if (up === 'z') for (const a of [p, n]) if (a) for (let i = 0; i < a.length; i += 3) { const y = a[i + 1], z = a[i + 2]; a[i + 1] = z; a[i + 2] = -y; }   // z-up CAD -> y-up
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[i + k]); mx[k] = Math.max(mx[k], p[i + k]); }
  tris += m.index.array.length / 3;
  return { name: m.name, position: p, normal: n, index: Uint32Array.from(m.index.array), color: m.color || [0.75, 0.75, 0.75] };
});
if (tris > HARD && !opt('force')) { console.error(`${tris.toLocaleString()} triangles is over the ${HARD.toLocaleString()} limit. Use a simplified export, or --force.`); process.exit(3); }

// origin: centre of the front bottom edge (x centred, y = 0 at the bottom, front face at z = 0)
const off = [-(mn[0] + mx[0]) / 2, -mn[1], -mx[2]];
for (const m of meshes) for (let i = 0; i < m.position.length; i += 3) for (let k = 0; k < 3; k++) m.position[i + k] += off[k];
const size = [0, 1, 2].map(k => mx[k] - mn[k]);
const mm = v => Math.round(v * 10000) / 10;

const dir = path.join(workspace(), 'library/items', id); fs.mkdirSync(dir, { recursive: true });
await writeGLB(path.join(dir, 'model.glb'), meshes);
const report = {
  source: path.resolve(file), imported: new Date().toISOString(), importer: 'occt-import-js (OpenCascade)', up_axis_in_file: up,
  meshes: meshes.length, triangles: tris, size_mm: { x_width: mm(size[0]), y_height: mm(size[1]), z_depth: mm(size[2]) },
  over_budget: tris > BUDGET, ms: Date.now() - t0,
  checks: ['Compare size_mm with the datasheet: if height and depth look swapped, re-import with --up y.',
           'Which side is the front is not known from a STEP file: rotate in model.js if needed.'],
};
fs.writeFileSync(path.join(dir, 'import-report.json'), JSON.stringify(report, null, 2));
if (!fs.existsSync(path.join(dir, 'model.js'))) fs.writeFileSync(path.join(dir, 'model.js'),
`// Imported from ${path.basename(file)} (STEP). Geometry is in model.glb; see import-report.json.
// Origin: centre of the front bottom edge, y up, front face at z = 0.
export default async function build({ loadGLB, view, dim, label }) {
  await loadGLB('model.glb');
  const W = ${size[0].toFixed(4)}, H = ${size[1].toFixed(4)}, D = ${size[2].toFixed(4)};
  dim([-W / 2, 0, D * 0.1 + 0.01], [W / 2, 0, D * 0.1 + 0.01], '${mm(size[0])}');
  dim([W / 2 + 0.01, 0, 0], [W / 2 + 0.01, H, 0], '${mm(size[1])}');
  dim([W / 2 + 0.01, 0, 0], [W / 2 + 0.01, 0, -D], '${mm(size[2])}');
}
`);
if (!fs.existsSync(path.join(dir, 'item.json'))) fs.writeFileSync(path.join(dir, 'item.json'), JSON.stringify({
  id, name: opt('name') || id, category: opt('category') || 'imported', manufacturer: '', model: '', tags: ['imported', 'step'],
  dimensions_mm: { l: mm(size[2]), w: mm(size[0]), h: mm(size[1]) },
  origin: 'centre of the front bottom edge; front face at z = 0, body towards -z', ports: [],
  source: `STEP import of ${path.basename(file)}`, notes: ['Imported geometry: check dimensions against the datasheet.'],
}, null, 2));
console.log(JSON.stringify(report, null, 2));
