// Sharing a model as one file, and opening one (share.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { filesOf, forget, itemsOf, look, pack, plan, put, saveTo, unpack } from '../share.mjs';

const write = (ws, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true }); fs.writeFileSync(path.join(ws, f), s); } };
const read = (ws, f) => fs.readFileSync(path.join(ws, f), 'utf8');
const using = async fn => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-share-')), a = path.join(dir, 'a'), b = path.join(dir, 'b'), out = path.join(b, '.viewer'); fs.mkdirSync(a); fs.mkdirSync(out, { recursive: true }); try { await fn(a, b, out); } finally { fs.rmSync(dir, { recursive: true, force: true }); } };
const ROOM = {
  'projects/room/model.js': "// place('ghost')\nawait place('desk', {}); await fetch(url('data/run.bin')); await underlay('imports/plan/underlay.json');", 'projects/room/project.json': '{"name":"My room / 1"}', 'projects/room/data/run.bin': 'numbers',
  'projects/room/analysis/solver.py': 'secret work', 'projects/room/LOG.md': 'log', 'projects/room/CLAUDE.md': 'orders', 'projects/room/.claude/settings.json': '{}', 'projects/room/imports/plan/underlay.json': '{}', 'projects/room/imports/plan/source.dwg': 'drawing',
  'library/items/desk/model.js': "place('lamp');", 'library/items/desk/item.json': '{"id":"desk","name":"Desk"}', 'library/items/lamp/model.js': 'lamp', 'library/items/ghost/model.js': 'ghost', 'library/items/other/model.js': 'other' };
const bad = files => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
const about = o => JSON.stringify({ format: 1, name: 'x', main: 'projects/x', items: [], ...o });

test('a project goes with the items it uses, and without logs, calculations and original drawings', () => using(async (a, b, out) => {
  write(a, ROOM); assert.deepEqual(itemsOf(a, 'projects/room'), ['desk', 'lamp']);
  const p = plan(a, 'projects/room'); assert.deepEqual([p.extra.names, p.notes.names, p.originals.names], [['analysis'], ['LOG.md'], ['source.dwg']]);
  const names = async o => [...(await unpack(await pack(a, 'projects/room', o))).files.values()].flatMap(f => Object.keys(f)).sort();
  assert.deepEqual(await names(), ['data/run.bin', 'imports/plan/underlay.json', 'item.json', 'model.js', 'model.js', 'model.js', 'project.json']);
  const all = await names({ extras: ['extra', 'notes', 'originals'] }); for (const f of ['analysis/solver.py', 'LOG.md', 'imports/plan/source.dwg']) assert.ok(all.includes(f), f);
  assert.ok(!all.some(f => /claude/i.test(f)), 'nothing that gives Claude orders by itself');
  const l = await look(b, await pack(a, 'projects/room')); assert.equal(l.kind, 'project'); assert.deepEqual(l.items.map(i => i.state), ['new', 'new']); assert.deepEqual(fs.readdirSync(b), ['.viewer'], 'nothing is written before the yes');
  assert.deepEqual(put(b, out, l.id), { path: 'projects/room', added: ['desk', 'lamp'], kept: [] }); assert.equal(read(b, 'projects/room/model.js'), ROOM['projects/room/model.js']); assert.deepEqual(fs.readdirSync(out), []);
  assert.throws(() => put(b, out, l.id), /drop the file again/);
}));
test("the user's own things stay: the same item is used, another one with that name is kept", () => using(async (a, b, out) => {
  write(a, ROOM); write(b, { 'projects/room/model.js': 'mine', 'library/items/desk/model.js': 'my own desk', 'library/items/lamp/model.js': 'lamp', 'library/items/lamp/thumb.png': 'my picture' });
  const l = await look(b, await pack(a, 'projects/room')); assert.deepEqual(l.items, [{ id: 'desk', state: 'other' }, { id: 'lamp', state: 'same' }]);
  assert.deepEqual(put(b, out, l.id), { path: 'projects/room-2', added: ['desk-2'], kept: ['lamp'] });
  assert.equal(read(b, 'projects/room/model.js'), 'mine'); assert.equal(read(b, 'library/items/desk/model.js'), 'my own desk'); assert.ok(read(b, 'projects/room-2/model.js').startsWith(ROOM['projects/room/model.js'])); assert.match(read(b, 'projects/room-2/model.js'), /sharedItems = \{"desk":"desk-2"\};/); assert.equal(JSON.parse(read(b, 'library/items/desk-2/item.json')).id, 'desk-2');
  const c = await look(b, await pack(a, 'library/items/lamp')); forget(c.id); assert.throws(() => put(b, out, c.id));
}));
test('a file that tries to get out of its folder, or is something else, does no harm', () => using(async (a, b, out) => {
  const l = await look(b, bad({ 'viewainius.json': about(), 'projects/x/model.js': 'x', 'projects/x/../../evil.txt': 'e', 'projects/x/CLAUDE.md': 'orders', 'projects/x/sub/.mcp.json': '{}', 'projects/x/a\\..\\..\\evil.txt': 'e', '/evil.txt': 'e', 'library/items/hidden/model.js': 'not in the list', 'projects/x/con.txt': 'e' }));
  put(b, out, l.id); assert.deepEqual(fs.readdirSync(b).sort(), ['.viewer', 'projects']); assert.deepEqual(fs.readdirSync(path.join(b, 'projects/x')), ['model.js']); assert.deepEqual(fs.readdirSync(path.dirname(b)).sort(), ['a', 'b']);
  for (const main of ['projects/..', '../x', 'projects/.hidden', 'projects/a/b', '/etc', 5]) await assert.rejects(unpack(bad({ 'viewainius.json': about({ main }) })), /damaged/, String(main));
  await assert.rejects(unpack(bad({ 'viewainius.json': about({ items: ['../../x'] }), 'projects/x/model.js': 'x' })), /damaged/); await assert.rejects(unpack(bad({ 'viewainius.json': about({ format: 2 }) })), /newer version/);
  await assert.rejects(unpack(bad({ 'a.txt': 'x' })), /not a shared model/); await assert.rejects(unpack(Buffer.from('hello')), /damaged/); await assert.rejects(unpack(bad({ 'viewainius.json': about() })), /no model/);
}));
test('a link inside a folder is not followed', { skip: process.platform === 'win32' && 'making links needs rights on Windows' }, () => using(async a => {
  write(a, { 'projects/x/model.js': "url('data/a')" }); write(path.dirname(a), { 'private.txt': 'p' }); fs.mkdirSync(path.join(a, 'projects/x/data')); fs.symlinkSync(path.join(path.dirname(a), 'private.txt'), path.join(a, 'projects/x/data/a'));
  assert.deepEqual(filesOf(a, 'projects/x').map(f => f.rel), ['projects/x/model.js']);
}));
test('a saved file never replaces another, and its name works on every system', () => using(async a => {
  assert.equal(path.basename(saveTo(a, 'My room / 1: "new"', '.vwns', 'x')), 'My room 1 new.vwns'); assert.equal(path.basename(saveTo(a, 'My room / 1: "new"', '.vwns', 'y')), 'My room 1 new 2.vwns');
  assert.equal(path.basename(saveTo(a, '../..', '.png', 'z')), 'model.png'); assert.equal(read(a, 'My room 1 new.vwns'), 'x');
}));

test('only what the model loads goes along unticked', () => using(async a => {
  const sorts = (files, js) => { fs.rmSync(path.join(a, 'projects'), { recursive: true, force: true }); write(a, { 'projects/x/model.js': js, ...Object.fromEntries(files.map(f => [`projects/x/${f}`, 'x'])) }); return Object.fromEntries(filesOf(a, 'projects/x').map(f => [f.rel.slice(11), f.sort])); };
  let r = sorts(['analysis/result.json', 'analysis/solver.py', 'analysis/other.json', 'analysis/run.log'], "fetch(url('analysis/result.json')); layer('analysis')");
  assert.deepEqual(r, { 'model.js': 'model', 'analysis/result.json': 'model', 'analysis/solver.py': 'extra', 'analysis/other.json': 'extra', 'analysis/run.log': 'notes' });
  r = sorts(['data/a.txt', 'data/gen.py', 'data/notes.pdf', 'air/run-1.json', 'air/draft.json', 'flat/b.bin'], "label(\"the owner's\"); url('data/' + name + '.txt'); url(`air/run-${k}.json`); const D = 'flat'; url(`${D}/b.bin`)");
  assert.deepEqual(r, { 'model.js': 'model', 'data/a.txt': 'model', 'data/gen.py': 'extra', 'data/notes.pdf': 'extra', 'air/run-1.json': 'model', 'air/draft.json': 'extra', 'flat/b.bin': 'model' });
  r = sorts(['imports/p/model.glb', 'imports/p/source.stp', 'imports/p/import-report.json', 'imports/q/underlay.json', 'imports/q/underlay.bin', 'imports/q/source.png', 'imports/q/source.pdf'], "loadGLB('imports/p/model.glb'); underlay('imports/q/underlay.json')");
  assert.deepEqual(r, { 'model.js': 'model', 'imports/p/model.glb': 'model', 'imports/p/source.stp': 'originals', 'imports/q/underlay.json': 'model', 'imports/q/underlay.bin': 'model', 'imports/q/source.png': 'model', 'imports/q/source.pdf': 'originals' }, 'no import report: it names folders of this computer');
}));
test('items: ids put together in code, parts inside parts, and two names that would become one', () => using(async (a, b, out) => {
  write(a, { 'projects/x/model.js': "place('chair-' + k); place('desk'); place('desk-2'); getObjectByName('desk')", 'library/items/chair-oak/model.js': 'o', 'library/items/desk/model.js': "place('lamp')", 'library/items/desk-2/model.js': 'two', 'library/items/lamp/model.js': 'their lamp' });
  assert.deepEqual(itemsOf(a, 'projects/x'), ['chair-oak', 'desk', 'desk-2', 'lamp']);
  write(b, { 'library/items/desk/model.js': "place('lamp')", 'library/items/lamp/model.js': 'my lamp', 'library/items/chair-oak/item.json': '{}' });
  const l = await look(b, await pack(a, 'projects/x')); assert.deepEqual(Object.fromEntries(l.items.map(i => [i.id, i.state])), { 'chair-oak': 'other', desk: 'other', 'desk-2': 'new', lamp: 'other' });
  put(b, out, l.id); const js = read(b, 'projects/x/model.js'), map = JSON.parse(/sharedItems = (.*);/.exec(js)[1]);
  assert.ok(js.includes("getObjectByName('desk')")); assert.equal(read(b, `library/items/${map.desk}/model.js`).split('\n')[0], "place('lamp')"); assert.equal(read(b, `library/items/${map['desk-2'] || 'desk-2'}/model.js`), 'two'); assert.notEqual(map.desk, map['desk-2'] || 'desk-2');
  assert.match(read(b, `library/items/${map.desk}/model.js`), /"lamp":"lamp-2"/);
  assert.deepEqual(itemsOf(b, 'projects/x'), ['chair-oak-2', map.desk, map['desk-2'] || 'desk-2', 'lamp-2'].sort(), 'sharing it on takes these, not the ones it no longer uses');
}));
test('a name that would not open elsewhere is refused when sharing, not dropped in silence', { skip: process.platform === 'win32' && 'Windows cannot hold such a name' }, () => using(async a => {
  write(a, { 'projects/x/model.js': "url('data/run 12:30.bin')", 'projects/x/data/run 12:30.bin': 'x' }); await assert.rejects(pack(a, 'projects/x'), /run 12:30\.bin.*rename/);
}));
