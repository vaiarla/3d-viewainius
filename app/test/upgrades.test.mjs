// What an update can replace in an older model: found in its code, told once, never in comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPGRADES, findUpgrades, upgradeNote } from '../upgrades.mjs';

const ids = code => findUpgrades(code).map(u => u.id), starter = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'starter');
const SECTION = "o.material.clippingPlanes = [cutZ]; slider('cutz', 'Section', { min: 0, max: 5 }, v => { cutZ.constant = v; });";

test('old section sliders and doors that stand still are found', () => {
  assert.deepEqual(ids(SECTION), ['section']);
  assert.deepEqual(ids("run([{ a: 1, kind: 'door' }]);"), ['moving-parts']);
  assert.deepEqual(ids(SECTION + 'const frontDoor = 1;'), ['section', 'moving-parts']);
});
test('a play toggle of its own is found, plain motion and a timeline are not', () => {
  const PLAY = "toggle('play', 'Play the flood', false, on => { play = on; }); onFrame(dt => { hour += dt; });";
  assert.deepEqual(ids(PLAY), ['timeline']);
  assert.deepEqual(ids("toggle('flow', 'Show the water moving', false, on => {}); onFrame(dt => {});"), []);
  assert.deepEqual(ids(PLAY + "timeline('storm', 'Flood', { end: 6 }, h => {});"), []);
});
test('no false alarm: other sliders, comments, addresses, doors that already open', () => {
  assert.deepEqual(ids("slider('height', 'Height', {}, v => {}); const indoor = 1, outdoor = 2;"), []);
  assert.deepEqual(ids("// the door is here\n/* clippingPlanes\n slider( */ box();"), []);
  assert.deepEqual(ids("hinge('door', 'Door', leaf, { open: 90 });"), []);
  assert.deepEqual(ids("url('https://x.example/a'); const door = 1;"), ['moving-parts']);
});
test('the models a new workspace starts with need no upgrade', () => {
  for (const dir of ['items', 'projects']) for (const id of fs.readdirSync(path.join(starter, dir))) { const f = path.join(starter, dir, id, 'model.js'); if (fs.existsSync(f)) assert.deepEqual(ids(fs.readFileSync(f, 'utf8')), [], id); }
});
test('told once per model, a later entry is still told, and a damaged memory does no harm', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-up-')), seenFile = path.join(ws, 'seen.json'), once = p => upgradeNote(ws, p, { once: true, seenFile });
  try {
    for (const p of ['a', 'b']) { fs.mkdirSync(path.join(ws, p)); fs.writeFileSync(path.join(ws, p, 'model.js'), SECTION); }
    assert.match(once('a'), /Section button[\s\S]*wait for their yes/); assert.equal(once('a'), ''); assert.match(once('b'), /Section button/, 'another model is told on its own');
    assert.match(upgradeNote(ws, 'a'), /Section button/, 'asked for, it is told again');
    fs.appendFileSync(path.join(ws, 'a', 'model.js'), "const door = 1;"); const later = once('a'); assert.match(later, /hinge\(/); assert.doesNotMatch(later, /Section button/);
    fs.writeFileSync(seenFile, '{ damaged'); assert.match(once('a'), /Section button/);
    assert.equal(once('missing'), ''); assert.equal(once(null), '');
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
test('ids are unique: the memory of what was told hangs on them', () => assert.equal(new Set(UPGRADES.map(u => u.id)).size, UPGRADES.length));
