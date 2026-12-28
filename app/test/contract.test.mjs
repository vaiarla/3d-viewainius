// The model contract is written down three times: the code (stage.js ctx, kit.js), the types (model.d.ts)
// and Claude's skill (SKILL.md). This fails when one of them falls behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = f => fs.readFileSync(path.join(app, f), 'utf8');
const stage = read('viewer/stage.js'), kit = read('viewer/kit.js'), types = read('viewer/model.d.ts');
const skill = read('../claude-plugin/skills/3d-viewainius/SKILL.md');

const ctxBlock = stage.slice(stage.indexOf('const ctx = {'), stage.indexOf('\n    };', stage.indexOf('const ctx = {')));
const ctxNames = [...new Set([
  ...ctxBlock.split('\n')[1].split(',').map(s => s.trim()).filter(Boolean),            // THREE, kit, params, layer, ...
  ...[...ctxBlock.matchAll(/^ {6}(?:get )?([a-zA-Z]+)(?=[:(,])/gm)].map(m => m[1]),   // root, url, view, ...
])];
const kitNames = kit.match(/return \{ ([^}]+) \};/)[1].split(',').map(s => s.trim());
const iface = name => types.slice(types.indexOf(`export interface ${name} {`), types.indexOf('\n}', types.indexOf(`export interface ${name} {`)));

test('model.d.ts lists everything ctx offers', () => {
  assert.ok(ctxNames.length > 20, `found only ${ctxNames.length} ctx names: the parser no longer matches stage.js`);
  const missing = ctxNames.filter(n => !new RegExp(`^  (?:readonly )?${n}[(:<]`, 'm').test(iface('Ctx')));
  assert.deepEqual(missing, []);
});
test('model.d.ts lists every kit helper', () => {
  const missing = kitNames.filter(n => !new RegExp(`^  ${n}\\(`, 'm').test(iface('Kit')));
  assert.deepEqual(missing, []);
});
test('SKILL.md mentions every kit helper and the main ctx functions', () => {
  const main = ['layer', 'label', 'dim', 'view', 'info', 'place', 'loadGLB', 'underlay', 'hinge', 'slide', 'onFrame', 'toggle', 'choice', 'slider', 'timeline', 'clipping'];
  assert.deepEqual([...kitNames, ...main].filter(n => !new RegExp(`\\b${n}\\b`).test(skill)), []);
});
test('the layer group option is in the code, the types and the skill', () => {
  assert.match(stage, /const layer = \(key, name, \{[^}]*\bgroup\b/);
  assert.match(iface('Ctx'), /layer\(key: string, name\?: Text, options\?: \{[^}]*\bgroup\?/);
  assert.match(skill, /\{ group: 'plans'/);
});
test("a model's setLayer() changes the model being built, not the one on screen (BUG-011)", () => {
  assert.match(ctxBlock, /setLayer: \(key, on\) => \{ setLayer\(key, on, m\)/);
  assert.match(stage, /function setLayer\(key, on, mdl = model\) \{ const L = mdl\?\.layers\.get\(key\)/);
  assert.match(stage, /if \(o && !L\.setByModel\)/, 'on a reload, the model\'s own setLayer() wins over the carried state');
});
test('large meshes get a BVH after loading, from a pinned three-mesh-bvh in the importmap (BUG-012)', () => {
  const html = read('viewer/index.html'), pkg = JSON.parse(read('package.json'));
  assert.match(pkg.dependencies['three-mesh-bvh'], /^\d+\.\d+\.\d+$/);
  assert.match(html, /"three-mesh-bvh": "\/app\/node_modules\/three-mesh-bvh\/build\/index\.module\.js"/);
  assert.match(stage, /scene\.add\(model\.root\); setTimeout\(\(\) => speedUpPicking\(next\.root\)\)/);
});
test('the pictures of an old model are closed when it is replaced (BUG-028)', () => {
  const free = stage.slice(stage.indexOf('function dispose(root)'), stage.indexOf('// ---------- fitting the shared look'));
  assert.match(free, /isTexture\) \{ v\.dispose\(\); v\.image\?\.close\?\.\(\); \}/); assert.match(stage, /scene\.remove\(old\.root\); dispose\(old\.root\)/);
});
