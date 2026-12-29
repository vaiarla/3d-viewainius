// The local server, started on its own port with a throw-away workspace:
// it serves the workspace, refuses other websites, refuses unsafe paths, and answers Claude Code's tools.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 17733, B = `http://127.0.0.1:${PORT}`;
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-srv-'));
let srv;
// stands in for the releases feed, so the test never touches the internet
const feed = http.createServer((_, res) => res.end(JSON.stringify({ tag_name: 'v99.0.0', assets: ['3D-Viewainius.dmg', '3D-Viewainius-Setup.exe'].map(f => ({ browser_download_url: `https://github.com/vaiarla/3d-viewainius/releases/download/v99.0.0/${f}` })) }))).listen(17734, '127.0.0.1');
const mcp = (method, params) => fetch(`${B}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then(r => r.json());

before(async () => {
  srv = spawn(process.execPath, [path.join(app, 'server.mjs')], { env: { ...process.env, VIEWER_PORT: String(PORT), VIEWAINIUS_UNCONFIRMED_MS: '300', VIEWAINIUS_WORKSPACE: ws, VIEWAINIUS_RELEASES_API: 'http://127.0.0.1:17734/' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${B}/api/info`)).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('server did not start');
});
after(() => { srv?.kill(); feed.close(); fs.rmSync(ws, { recursive: true, force: true }); });

test('lists the starter library of a new workspace', async () => {
  const l = await fetch(`${B}/api/list`).then(r => r.json());
  assert.ok(l.items.length >= 1 && l.items[0].hasModel);
  assert.match((await fetch(`${B}/api/info`).then(r => r.json())).version, /^\d+\.\d+/, 'the app knows its version');
  assert.equal((await fetch(`${B}/api/setup`).then(r => r.json())).claudeInstall, process.platform === 'win32' ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash', 'the setup panel shows the installer command it would run');
});
test('refuses other websites and other local servers', async () => {
  const code = h => fetch(`${B}/api/list`, { headers: h }).then(r => r.status);
  assert.equal(await code({ origin: 'https://evil.example' }), 403);
  assert.equal(await code({ origin: 'http://localhost:5173' }), 403);
  assert.equal(await code({ 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await code({ 'sec-fetch-site': 'same-site' }), 403);
  assert.equal(await code({ origin: B, 'sec-fetch-site': 'same-origin' }), 200);
  assert.equal(await code({}), 200);
});
test('refuses unsafe paths', async () => {
  assert.equal((await fetch(`${B}/api/delete?path=library/items/..`)).status, 400);
  assert.ok(fs.existsSync(path.join(ws, 'library')), 'the library is still there');
  for (const p of ['/', os.homedir(), 'relative/folder'])
    assert.equal((await fetch(`${B}/api/setup/workspace?path=${encodeURIComponent(p)}`, { method: 'POST' })).status, 400, p);
});
test('Claude tools: initialize, list, workspace', async () => {
  assert.equal((await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })).result.serverInfo.name, '3d-viewainius');
  const names = (await mcp('tools/list')).result.tools.map(t => t.name);
  for (const n of ['workspace', 'open', 'status', 'screenshot', 'marks', 'import', 'export_glb']) assert.ok(names.includes(n), n);
  const w = JSON.parse((await mcp('tools/call', { name: 'workspace', arguments: {} })).result.content[0].text);
  assert.ok(w.items.length >= 1 && w.workspace);
  assert.equal((await mcp('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
});
test('prompt hook stays silent for sessions outside the workspace', async () => {   // not os.tmpdir(): the folder that holds the workspace counts as inside
  const r = await fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ cwd: '/somewhere/else' }) });
  assert.equal(await r.text(), '');
});
test('update check: reports a newer release', async () => {
  const u = await fetch(`${B}/api/update`).then(r => r.json());
  assert.equal(u.latest, '99.0.0'); assert.equal(u.available, true);
  assert.match(u.page, /^https:\/\/github\.com\//);
  assert.equal(u.result, null); assert.equal(u.updating, false);
});
test('napkin sketch: told to Claude once per change, gone after clear', async () => {
  const post = (route, body) => fetch(`${B}${route}`, { method: 'POST', body });
  const hook = () => fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ cwd: ws }) }).then(r => r.text());
  await post('/api/napkin.png', Buffer.from('not really a picture'));
  await post('/api/napkin', JSON.stringify({ path: 'projects/x', at: '2026-01-01T00:00:00Z', strokes: [{ points: [{ x: 1, y: 1 }] }] }));
  const first = await hook();
  assert.match(first, /napkin sketch/); assert.ok(first.includes(path.join(fs.realpathSync(ws), '.viewer', 'napkin.png')) || first.includes(path.join(ws, '.viewer', 'napkin.png')), 'names the picture with its full path');
  assert.equal(await hook(), '', 'the same sketch is not told twice');
  await post('/api/napkin', JSON.stringify({ at: '2026-01-01T00:00:05Z', strokes: [{ points: [{ x: 2, y: 2 }] }] }));
  assert.match(await hook(), /napkin sketch/, 'a changed sketch is told again');
  await post('/api/napkin/clear');
  assert.deepEqual(await fetch(`${B}/api/napkin`).then(r => r.json()), {});
});
test('a drawn arrow reaches Claude with both ends and its length', async () => {
  await fetch(`${B}/api/annotation`, { method: 'POST', body: JSON.stringify({ path: 'projects/x', at: '2026-01-01T00:00:00Z', camera: {}, selected: [],
    marks: [{ n: 1, type: 'arrow', hits: [], span: [[0, 0, 0], [3, 0, -4]] }, { n: 2, type: 'pen', hits: [], span: [[0, 0, 0], [0, 0, 2]] }] }) });
  const told = await fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ cwd: ws }) }).then(r => r.text());
  assert.match(told, /the arrow runs from \[0,0,0\] to \[3,0,-4\] m: 5\.000 m long/);
  assert.match(told, /the stroke runs from \[0,0,0\] to \[0,0,2\] m: 2\.000 m long/, 'a pen stroke traced along a wall measures too');
  await fetch(`${B}/api/annotation`, { method: 'DELETE' });
});

test('Claude activity: working, waiting, finished, usage limit; other folders are ignored', async () => {
  const ev = (name, more = {}) => fetch(`${B}/api/claude/event`, { method: 'POST', body: JSON.stringify({ session_id: 's1', cwd: ws, hook_event_name: name, ...more }) });
  const now = () => fetch(`${B}/api/claude/state`).then(r => r.json());
  await ev('SessionEnd', { session_id: 'session' });   // the earlier tests sent prompts without a session id: close that one
  await ev('SessionStart', { model: 'claude-opus-5' });
  assert.deepEqual(await now(), { state: 'idle', model: 'claude-opus-5', error: null });
  await fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ session_id: 's1', cwd: ws }) });
  assert.equal((await now()).state, 'working', 'a sent message means working');
  await ev('PostToolUse'); assert.equal((await now()).state, 'working', 'a finished tool does not change working');
  await ev('PermissionRequest'); assert.equal((await now()).state, 'waiting');
  await ev('PostToolUse'); assert.equal((await now()).state, 'working', 'answered: back to work (an older plugin sends no tool name)');
  await ev('PermissionRequest', { tool_name: 'Bash' });
  await ev('PostToolUse', { tool_name: 'Read' }); assert.equal((await now()).state, 'waiting', 'another tool finishing does not end the wait (BUG-008)');
  await ev('PostToolUseFailure', { tool_name: 'Bash' }); assert.equal((await now()).state, 'working', 'the approved command failed: the wait is over (BUG-008)');
  await ev('Stop'); await ev('PostToolUse'); assert.equal((await now()).state, 'idle', 'a late tool report does not undo finished');
  await ev('StopFailure', { error: 'rate_limit' });
  assert.deepEqual(await now(), { state: 'error', model: 'claude-opus-5', error: 'rate_limit' });
  await fetch(`${B}/api/claude/event`, { method: 'POST', body: JSON.stringify({ session_id: 's2', cwd: '/somewhere/else', hook_event_name: 'PermissionRequest' }) });
  assert.equal((await now()).state, 'error', 'a session in another folder is not ours');
  await ev('SessionStart'); assert.equal((await now()).error, 'rate_limit', 'the reason for the stop survives later events');
  await ev('Stop', { cwd: '/somewhere/else' }); assert.equal((await now()).state, 'idle', 'a session we follow stays ours after Claude changed folder');
  await ev('SessionEnd'); assert.equal((await now()).state, 'none');
  await ev('PostToolUse'); assert.equal((await now()).state, 'none', 'a tool report after the session ended does not bring it back (BUG-009)');
  await ev('PostToolUse', { session_id: 'bg', model: 'haiku' });
  assert.deepEqual(await now(), { state: 'working', model: null, error: null }, 'a turn that started without a typed message; a tool setting is not the model');
  await ev('SessionEnd', { session_id: 'bg' });
  const gone = spawn(process.execPath, ['-e', '0']); await new Promise(r => gone.on('exit', r));
  await ev('UserPromptSubmit', { session_id: 'crashed', pid: String(gone.pid) });
  assert.equal((await now()).state, 'none', 'a session whose Claude Code process is gone is not shown (BUG-009)');
  await ev('UserPromptSubmit', { session_id: 'alive', pid: String(process.pid) });
  assert.equal((await now()).state, 'working', 'a session whose process runs is shown');
  await ev('Stop', { session_id: 'alive2', pid: String(process.pid) });
  assert.equal((await now()).state, 'idle', 'a new session in the same process replaces the old one');
  await ev('SessionEnd', { session_id: 'alive2' });
  await ev('SessionEnd', { session_id: 'alive' });
  // a session still on the older plugin says "message sent" and nothing after: its "working" must not stick
  // ...while a session on the current plugin keeps "working" for as long as it takes
  await fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ session_id: 'old', cwd: ws }) });
  await fetch(`${B}/api/hook?v=2`, { method: 'POST', body: JSON.stringify({ session_id: 'new', cwd: ws }) });   // the current plugin says so, also when the app was restarted under it
  assert.equal((await now()).state, 'working');
  await new Promise(r => setTimeout(r, 900));
  assert.deepEqual(await now(), { state: 'working', model: null, error: null }, 'the session on the current plugin is still working');
  await ev('SessionEnd', { session_id: 'new' });
  assert.equal((await now()).state, 'none', 'the unconfirmed one was dropped');
});

test('the plugin hook script passes on only what the app needs', async () => {
  const http = await import('node:http'), { execFile } = await import('node:child_process');
  let got = ''; const cap = http.createServer((req, res) => { req.on('data', d => got += d); req.on('end', () => res.end()); });
  await new Promise(r => cap.listen(0, '127.0.0.1', r));
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'claude-plugin', 'hooks', 'tell-app.sh');
  // fields in the order Claude Code sends them; a folder name with a quote in it; tool data that uses the same key names
  const input = JSON.stringify({ session_id: 'abc', transcript_path: '/t', cwd: '/some "3D" folder/x', model: 'claude-opus-5', hook_event_name: 'PostToolUse', tool_name: 'Read',
    tool_input: { file_path: '/secret/.env', model: 'nested' }, tool_response: { error: 'access denied for /secret.txt', text: 'PASSWORD=hunter2' }, tool_use_id: 't1', prompt: 'my private words' });
  await new Promise((ok, no) => { const c = execFile('sh', [script, 'event', String(cap.address().port)], e => e ? no(e) : ok()); c.stdin.end(input); });
  cap.close();
  const first = JSON.parse(got); if ('pid' in first) { assert.match(first.pid, /^\d+$/); delete first.pid; }   // present when the test runs under Claude Code
  assert.deepEqual(first, { session_id: 'abc', cwd: '/some "3D" folder/x', model: 'claude-opus-5', hook_event_name: 'PostToolUse', tool_name: 'Read' });
  got = ''; const toolFailed = JSON.stringify({ session_id: 'abc', cwd: '/w', hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'cat: /secret/.env: PASSWORD=hunter2', tool_input: { command: 'cat /secret/.env' } });
  await new Promise(r => cap.listen(0, '127.0.0.1', r));
  await new Promise((ok, no) => { const c = execFile('sh', [script, 'event', String(cap.address().port)], e => e ? no(e) : ok()); c.stdin.end(toolFailed); });
  cap.close();
  const second = JSON.parse(got); delete second.pid;
  assert.deepEqual(second, { session_id: 'abc', cwd: '/w', hook_event_name: 'PostToolUseFailure', tool_name: 'Bash' }, 'the error text of a failed tool does not travel');
  got = ''; const failed = JSON.stringify({ session_id: 'abc', cwd: '/w', hook_event_name: 'StopFailure', error: 'rate_limit', error_details: '429 secret detail', last_assistant_message: 'API Error' });
  await new Promise(r => cap.listen(0, '127.0.0.1', r));
  await new Promise((ok, no) => { const c = execFile('sh', [script, 'event', String(cap.address().port)], e => e ? no(e) : ok()); c.stdin.end(failed); });
  cap.close();
  const third = JSON.parse(got); delete third.pid;
  assert.deepEqual(third, { session_id: 'abc', cwd: '/w', hook_event_name: 'StopFailure', error: 'rate_limit' }, 'the reason for a stop still arrives');
});

test('new empty project, then a dropped picture becomes its plan', async () => {
  const { path: dir } = await fetch(`${B}/api/project/new`, { method: 'POST' }).then(r => r.json());
  assert.match(dir, /^projects\/new-project/);
  const model = path.join(ws, dir, 'model.js'), empty = fs.readFileSync(model, 'utf8');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAC0lEQVR4nGNgQAcAABIAAUqLuQwAAAAASUVORK5CYII=', 'base64');   // 2 x 1 px
  const r = await fetch(`${B}/api/import?name=Sketch.png&target=${dir}`, { method: 'POST', body: png }).then(r => r.json());
  assert.equal(r.path, dir); assert.equal(r.shown, true);
  const meta = JSON.parse(fs.readFileSync(path.join(ws, dir, 'imports/sketch/underlay.json'), 'utf8'));
  assert.deepEqual(meta.px, [2, 1]); assert.deepEqual(meta.size_m, [10, 5]); assert.equal(meta.scale, 'assumed');
  assert.notEqual(fs.readFileSync(model, 'utf8'), empty, 'the empty model was replaced by one that shows the picture');
  assert.match(fs.readFileSync(model, 'utf8'), /underlay\('imports\/sketch\/underlay\.json'\)/);
  // a second drop must not overwrite a model that is no longer the empty starter
  const now = fs.readFileSync(model, 'utf8');
  const r2 = await fetch(`${B}/api/import?name=Other.png&target=${dir}`, { method: 'POST', body: png }).then(r => r.json());
  assert.equal(r2.shown, false); assert.equal(fs.readFileSync(model, 'utf8'), now);
  const bad = await fetch(`${B}/api/import?name=Broken.png&target=${dir}`, { method: 'POST', body: Buffer.from('nope') });
  assert.equal(bad.status, 422);
});
// ---------- the tab a file is dropped on decides where it goes; items and projects can swap places ----------
const drop = (name, body, q) => fetch(`${B}/api/import?name=${encodeURIComponent(name)}&${new URLSearchParams(q)}`, { method: 'POST', body }).then(async r => ({ code: r.status, ...await r.json() }));
const readWs = (...p) => fs.readFileSync(path.join(ws, ...p), 'utf8');
async function boxGlb() {   // 2 x 1 x 1 m, its origin deliberately away from the front bottom centre
  const { writeGLB } = await import('../importers/glb.mjs'), f = path.join(ws, 'box.glb');
  const position = new Float32Array([5, 3, 1, 7, 3, 1, 7, 4, 1, 5, 4, 0]);
  await writeGLB(f, [{ name: 'box', position, index: new Uint32Array([0, 1, 2, 0, 2, 3]), color: [1, 0, 0] }]);
  const b = fs.readFileSync(f); fs.rmSync(f); return b;
}
const STEP = fs.readFileSync(path.join(app, 'node_modules/occt-import-js/test/testfiles/cube-10x10mm/Cube 10x10.stp'));
const dirs = d => fs.existsSync(path.join(ws, d)) ? fs.readdirSync(path.join(ws, d)).sort() : [];

test('a GLB goes where it is dropped: library item, new project, or the open project', async () => {
  const glb = await boxGlb();
  const lib = await drop('Tür 1.glb', glb, { to: 'library', target: 'projects/sample-apartment' });
  assert.equal(lib.path, 'library/items/tur-1'); assert.equal(lib.created, true);
  const item = JSON.parse(readWs(lib.path, 'item.json'));
  assert.equal(item.name, 'Tür 1'); assert.deepEqual(item.dimensions_mm, { l: 1000, w: 2000, h: 1000 });
  assert.match(readWs(lib.path, 'model.js'), /g\.position\.set\(-6, -3, -1\)/, 'the origin is the centre of the front bottom edge');
  const p1 = await drop('house.glb', glb, { to: 'projects', target: '' }), p2 = await drop('house.glb', glb, { to: 'projects', target: p1.path });
  assert.equal(p1.path, 'projects/house'); assert.equal(p2.path, 'projects/house-2', 'Projects always starts a new one');
  const before = readWs(p1.path, 'model.js'), into = await drop('door.glb', glb, { to: 'preview', target: p1.path });
  assert.equal(into.path, p1.path); assert.equal(into.shown, false); assert.equal(readWs(p1.path, 'model.js'), before, 'the model of the user is not touched');
  assert.ok(fs.existsSync(path.join(ws, p1.path, 'imports/door/source.glb')));
  assert.equal((await drop('chair.glb', glb, { to: 'preview', target: 'library/items/tur-1' })).path, 'projects/chair', 'no project open: a new one');
});
test('a STEP file goes where it is dropped too', async () => {
  const lib = await drop('cube.stp', STEP, { to: 'library' }), neu = await drop('cube.stp', STEP, { to: 'projects' });
  assert.equal(lib.path, 'library/items/cube'); assert.equal(neu.path, 'projects/cube');
  assert.deepEqual(JSON.parse(readWs(lib.path, 'item.json')).dimensions_mm, { l: 10, w: 10, h: 10 });
  assert.match(readWs(neu.path, 'model.js'), /loadGLB\('imports\/cube\/model\.glb'\)/); assert.ok(fs.existsSync(path.join(ws, neu.path, 'imports/cube/model.glb')));
  assert.ok(!fs.existsSync(path.join(ws, neu.path, 'item.json')));
  const items = dirs('library/items'), into = await drop('part.stp', STEP, { to: 'preview', target: neu.path });
  assert.equal(into.path, neu.path); assert.deepEqual(dirs('library/items'), items, 'nothing is added to the library');
  assert.equal((await drop('cube.stp', STEP, {})).path, 'library/items/cube-2', 'without a tab (Claude) STEP stays a library item');
});
test('refused drops leave nothing behind', async () => {
  const items = dirs('library/items'), projects = dirs('projects');
  const plan = await drop('ground.dwg', 'x', { to: 'library' }); assert.equal(plan.code, 422); assert.match(plan.error, /^ground\.dwg is a plan, not a library item/);
  assert.match((await drop('web.glb', '<html>', { to: 'projects' })).error, /not a GLB/);
  assert.equal((await drop('bad.stp', 'nope', { to: 'projects' })).code, 422);
  assert.equal((await drop('a.glb', 'glTF', { to: '../x' })).code, 422);
  assert.deepEqual(dirs('library/items'), items); assert.deepEqual(dirs('projects'), projects);
});
test('move between Library and Projects: never overwrites, never breaks a project', async () => {
  const move = p => fetch(`${B}/api/move?path=${encodeURIComponent(p)}`, { method: 'POST' }).then(async r => ({ code: r.status, ...await r.json() }));
  const a = await drop('villa.glb', await boxGlb(), { to: 'projects' }), other = await drop('villa.glb', await boxGlb(), { to: 'library' });
  await fetch(`${B}/api/open?path=${a.path}`);
  const model = readWs(a.path, 'model.js'), taken = readWs(other.path, 'model.js');
  const m = await move(a.path);
  assert.equal(m.path, 'library/items/villa-2', 'the name is taken: the other item stays as it is'); assert.equal(readWs(other.path, 'model.js'), taken);
  assert.equal(readWs(m.path, 'model.js'), model); assert.ok(!fs.existsSync(path.join(ws, a.path)));
  const meta = JSON.parse(readWs(m.path, 'item.json')); assert.equal(meta.id, 'villa-2'); assert.equal(meta.name, 'villa'); assert.equal(meta.category, undefined);
  assert.equal((await fetch(`${B}/api/list`).then(r => r.json())).open, m.path, 'the open model stays open');
  assert.match(await fetch(`${B}/api/context`).then(r => r.text()), /library\/items\/villa-2 shows it/, 'Claude is told the new folder');
  // placed by a project: blocked
  const user = await fetch(`${B}/api/project/new`, { method: 'POST' }).then(r => r.json());
  fs.writeFileSync(path.join(ws, user.path, 'model.js'), "export default async ({ place }) => { await place('villa-2'); }");
  const no = await move(m.path); assert.equal(no.code, 409); assert.match(no.error, /used by/); assert.ok(fs.existsSync(path.join(ws, m.path, 'model.js')));
  fs.writeFileSync(path.join(ws, user.path, 'model.js'), 'export default () => {}');
  assert.equal((await move(m.path)).path, 'projects/villa-2'); assert.ok(fs.existsSync(path.join(ws, 'projects/villa-2/project.json'))); assert.ok(!fs.existsSync(path.join(ws, 'projects/villa-2/item.json')));
  for (const p of ['projects/..', 'library', '../x', 'projects/none']) assert.equal((await move(p)).code, 400);
});
test('importing never loses work: assemblies, same names, a model written meanwhile', async () => {
  const asm = fs.readFileSync(path.join(app, 'node_modules/occt-import-js/test/testfiles/cax-if/s1-c5-214/s1-c5-214.stp'));   // glTF-Transform prints while it converts this one
  const [a, neu] = await Promise.all([drop('asm.stp', asm, { to: 'library' }), fetch(`${B}/api/project/new`, { method: 'POST' }).then(r => r.json())]);
  assert.equal(a.path, 'library/items/asm', a.error);
  const glb = await boxGlb(), one = await drop('part.glb', glb, { to: 'projects' }), two = await drop('part.glb', glb, { to: 'preview', target: one.path });
  assert.equal(one.file, 'projects/part/imports/part/source.glb'); assert.equal(two.file, 'projects/part/imports/part-2/source.glb');
  const wait = drop('late.stp', asm, { to: 'preview', target: neu.path }), mine = 'export default () => {}   // written by Claude while the file was converting';
  while (!fs.existsSync(path.join(ws, neu.path, 'imports/late'))) await new Promise(r => setTimeout(r, 5));
  fs.writeFileSync(path.join(ws, neu.path, 'model.js'), mine);
  const busy = await fetch(`${B}/api/move?path=${neu.path}`, { method: 'POST' }); assert.equal(busy.status, 409); assert.match((await busy.json()).error, /still importing/);
  assert.equal((await wait).shown, false); assert.equal(readWs(neu.path, 'model.js'), mine);
});
test('move stops for an item used by a project of the same name or in a loop, and for a damaged json', async () => {
  const move = p => fetch(`${B}/api/move?path=${p}`, { method: 'POST' }).then(r => r.status), glb = await boxGlb();
  const item = await drop('barn.glb', glb, { to: 'library' }), proj = await drop('barn.glb', glb, { to: 'projects' });
  assert.equal(path.basename(item.path), path.basename(proj.path));
  fs.writeFileSync(path.join(ws, proj.path, 'model.js'), "export default async ({ place }) => { for (const id of ['barn']) await place(id); }");
  assert.equal(await move(item.path), 409);
  fs.writeFileSync(path.join(ws, proj.path, 'project.json'), '{ "name": "Barn", "notes": ["keep"], }');
  assert.equal(await move(proj.path), 409); assert.match(readWs(proj.path, 'project.json'), /keep/);
});
test('a project is named first, and renaming it renames the folder', async () => {
  const post = u => fetch(`${B}${u}`, { method: 'POST' }).then(async r => ({ code: r.status, ...await r.json() })), rename = (p, n) => post(`/api/rename?path=${encodeURIComponent(p)}&name=${encodeURIComponent(n)}`);
  const say = e => fetch(`${B}/api/claude/event`, { method: 'POST', body: JSON.stringify({ session_id: 'rn', cwd: ws, hook_event_name: e }) });
  for (const id of ['session', 'rn']) await fetch(`${B}/api/claude/event`, { method: 'POST', body: JSON.stringify({ session_id: id, cwd: ws, hook_event_name: 'SessionEnd' }) });   // left by other tests
  const hook = async () => { const t = await fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ session_id: 'rn', cwd: ws, hook_event_name: 'UserPromptSubmit' }) }).then(r => r.text()); await say('Stop'); return t; }, listed = async p => (await fetch(`${B}/api/list`).then(r => r.json())).projects.find(x => x.path === p);
  const a = await post(`/api/project/new?name=${encodeURIComponent('Žalia gatvė 11, "Šiaurė"')}`); assert.equal(a.path, 'projects/zalia-gatve-11-siaure');
  assert.equal((await listed(a.path)).name, 'Žalia gatvė 11, "Šiaurė"'); assert.match(readWs(a.path, 'model.js'), /title: "Žalia gatvė 11, \\"Šiaurė\\""/);
  await hook(); fs.writeFileSync(path.join(ws, a.path, 'notes.txt'), 'mine'); const { added, changed } = await listed(a.path); assert.ok(added > 0 && changed > 0);
  const b = await rename(a.path, 'Rose street'); assert.equal(b.path, 'projects/rose-street'); assert.equal(readWs(b.path, 'notes.txt'), 'mine'); assert.ok(!fs.existsSync(path.join(ws, a.path)));
  assert.equal((await fetch(`${B}/api/list`).then(r => r.json())).open, b.path, 'the open project stays open'); assert.equal((await listed(b.path)).changed, changed, 'renaming is not a change of the model');
  assert.match(await hook(), /projects\/zalia-gatve-11-siaure is now projects\/rose-street/); assert.doesNotMatch(await hook(), /is now/, 'told once');
  const c = await post('/api/project/new?name=Rose%20street'); assert.equal(c.path, 'projects/rose-street-2'); assert.equal((await rename(c.path, 'Rose Street')).path, c.path, 'its number stays');
  assert.equal((await rename(c.path, 'Дом')).path, c.path, 'no letters for a folder: only the name changes'); assert.equal((await listed(c.path)).name, 'Дом');
  const d = await post('/api/project/new?name=Shed'); await rename(d.path, 'Shed one'); const e = await post('/api/project/new?name=Shed'); await rename(e.path, 'Shed two');
  const told = await hook(); assert.match(told, /projects\/shed is now projects\/shed-two/); assert.doesNotMatch(told, /shed-one/, 'one folder name has one answer');
  fs.writeFileSync(path.join(ws, e.path.replace('shed', 'shed-two'), 'project.json'), '{ "name": 2024 }'); assert.equal((await listed('projects/shed-two')).name, '2024', 'a number for a name does not stop the lists');
  // Claude is working: the folder stays where Claude saves
  await say('UserPromptSubmit'); const no = await rename(b.path, 'Other'); assert.equal(no.code, 409); assert.match(no.error, /Claude is working/); assert.equal((await rename(b.path, 'Rose, street')).code, 200, 'only the name'); await say('SessionEnd');
  // a library item that a project places keeps its folder; a free one follows its name
  const item = await drop('kettle.glb', await boxGlb(), { to: 'library' }); fs.writeFileSync(path.join(ws, b.path, 'model.js'), "export default async ({ place }) => { await place('kettle'); }");
  assert.equal((await rename(item.path, 'Teapot')).path, item.path); fs.writeFileSync(path.join(ws, b.path, 'model.js'), 'export default () => {}');
  const t = await rename(item.path, 'Teapot'); assert.equal(t.path, 'library/items/teapot'); assert.equal(JSON.parse(readWs(t.path, 'item.json')).id, 'teapot');
  fs.writeFileSync(path.join(ws, c.path, 'project.json'), '{ "name": "x", "notes": ["keep"], }'); assert.equal((await rename(c.path, 'New')).code, 409); assert.match(readWs(c.path, 'project.json'), /keep/);
  for (const bad of ['projects/..', '../x', 'projects', 'projects/none', `${b.path}/imports`]) assert.equal((await rename(bad, 'x')).code, 400, bad);
  assert.equal((await fetch(`${B}/api/rename?path=${b.path}&name=x`)).status, 404, 'a link cannot rename');
});
test('saved views: one at a time, kept beside the model, moved with it, never written over a damaged file', async () => {
  const p = (await drop('viewed.glb', await boxGlb(), { to: 'projects' })).path, url = q => `${B}/api/views?path=${encodeURIComponent(q)}`, post = (q, v) => fetch(url(q), { method: 'POST', body: JSON.stringify(v) }), get = q => fetch(url(q)).then(r => r.json());
  const v = { name: 'Door', pos: [1, 2, 3], target: [0, 0, 0] }, w = { ...v, name: 'Roof' }; assert.deepEqual(await get(p), []);
  await Promise.all([post(p, { add: { ...v, extra: 1 } }), post(p, { add: w })]);   // two windows
  assert.deepEqual((await get(p)).map(x => x.name).sort(), ['Door', 'Roof']); assert.deepEqual(await (await post(p, { remove: w })).json(), [v]);
  for (const bad of [{}, null, [v], { add: { name: 'x' } }, { add: { ...v, pos: [1, 2] } }, { add: { ...v, target: [1, 2, 'a'] } }]) assert.equal((await post(p, bad)).status, 400);
  for (const bad of ['../out', 'projects', 'projects/none', p + '/imports']) assert.equal((await post(bad, { add: v })).status, 400);
  const moved = (await fetch(`${B}/api/move?path=${encodeURIComponent(p)}`, { method: 'POST' }).then(r => r.json())).path; assert.deepEqual(await get(moved), [v]);
  const file = path.join(ws, moved, 'views.json'); fs.writeFileSync(file, '[{"name": "Door",}]'); assert.match((await get(moved)).error, /damaged/);
  assert.equal((await post(moved, { add: w })).status, 409); assert.equal(fs.readFileSync(file, 'utf8'), '[{"name": "Door",}]');
});

test('elements: imported files are listed, a clicked one is told to Claude once, only a real one can be chosen', async () => {
  const post = (route, body) => fetch(`${B}${route}`, { method: 'POST', body }), hook = () => post('/api/hook', JSON.stringify({ cwd: ws })).then(r => r.text());
  const list = p => fetch(`${B}/api/elements?path=${encodeURIComponent(p)}`).then(r => r.json()), glb = await boxGlb();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAC0lEQVR4nGNgQAcAABIAAUqLuQwAAAAASUVORK5CYII=', 'base64');
  const p = (await drop('flat.glb', glb, { to: 'projects' })).path; await drop('lamp.glb', glb, { to: 'preview', target: p }); await drop('lamp.glb', glb, { to: 'preview', target: p });
  const plan = await drop('lamp.png', png, { to: 'preview', target: p }); assert.equal(plan.placed, false);   // a plan and a model of one name are two elements
  assert.deepEqual((await list(p)).files.map(f => `${f.name} ${f.kind} ${f.file}`), ['flat model imports/flat/source.glb', 'lamp model imports/lamp/source.glb', 'lamp plan imports/lamp/underlay.json', 'lamp-2 model imports/lamp-2/source.glb']);
  fs.appendFileSync(path.join(ws, p, 'model.js'), "\n// underlay('imports/lamp/underlay.json')");
  assert.equal((await drop('lamp.png', png, { to: 'preview', target: p })).placed, false, 'a commented line does not load it');
  fs.appendFileSync(path.join(ws, p, 'model.js'), "\nexport const x = c => c.underlay('imports/lamp/underlay.json');"); const again = await drop('lamp.png', png, { to: 'preview', target: p });
  assert.equal(again.placed, true); assert.match(again.summary, /replaced the earlier version/);
  await hook(); assert.equal((await post('/api/element', JSON.stringify({ path: p, file: 'imports/lamp-2/source.glb', name: 'lamp-2' }))).status, 200);
  const told = await hook(); assert.match(told, /selected the element "lamp-2"/); assert.match(told, /loadGLB\('imports\/lamp-2\/source\.glb'\)/); assert.match(told, / Size \[/);
  assert.equal(await hook(), '', 'not told twice'); assert.equal((await list(p)).selected, 'imports/lamp-2/source.glb'); assert.equal((await list(p)).told, true);
  for (const bad of [{ path: p, file: '../../x' }, { path: '../x', file: 'imports/lamp/source.glb' }, { path: p, item: 'no-such-item' }, { path: null, item: 'toy-dinosaur' }]) assert.equal((await post('/api/element', JSON.stringify(bad))).status, 400);
  assert.equal((await post(`/api/thumb?path=${p}&file=imports/lamp/source.glb`, png)).status, 200); assert.equal((await post(`/api/thumb?path=${p}&file=imports/none/source.glb`, png)).status, 400);
  assert.match((await list(p)).files[1].thumb, /^imports\/lamp\/thumb\.png/);
  await fetch(`${B}/api/element`, { method: 'DELETE' }); assert.equal((await list(p)).selected, null);
});
test('an older model: the open one is told once to a session in the workspace, not to others', async () => {
  const p = 'projects/old-door', dir = path.join(ws, p), hook = cwd => fetch(`${B}/api/hook`, { method: 'POST', body: JSON.stringify({ cwd }) }).then(r => r.text());
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'model.js'), 'export default () => { const door = 1; }');
  await fetch(`${B}/api/open?path=${p}`); assert.equal(await hook('/somewhere/else'), '');
  assert.match(await hook(ws), /hinge\(/); assert.doesNotMatch(await hook(ws), /hinge\(/);
  assert.match((await mcp('tools/call', { name: 'upgrades', arguments: {} })).result.content[0].text, /hinge\(/);
});
test('the line on an older model: its request reaches a session in the workspace, "Not now" is remembered', async () => {
  const p = 'projects/old-section', dir = path.join(ws, p), line = () => fetch(`${B}/api/upgrade?path=${p}`).then(r => r.json()), press = o => fetch(`${B}/api/upgrade`, { method: 'POST', body: JSON.stringify({ path: p, ...o }) });
  const next = (id, cwd) => fetch(`${B}/api/claude/next?id=${id}&cwd=${encodeURIComponent(cwd)}`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'model.js'), "export default ({ slider }) => { const m = {}; m.clippingPlanes = []; slider('c', 'Cut', {}, () => {}); }");
  const o = await line(); assert.equal(o.id, 'section');
  assert.equal((await next('here', ws)).status, 204); await next('elsewhere', '/somewhere/else');   // both ask; nothing to do yet
  const sent = press({ id: o.id, act: 'go', request: 'words from a page' }); let got = ''; for (let i = 0; i < 40 && !got; i++) { assert.equal((await next('elsewhere', '/somewhere/else')).status, 204); got = await (await next('here', ws)).text(); }
  assert.equal(got, o.request, 'the text is the app\'s own'); assert.deepEqual(await (await sent).json(), { how: 'sent' }); assert.equal((await next('here', ws)).status, 204, 'once');
  assert.equal((await press({ id: 'timeline', act: 'go' })).status, 409, 'not what this model needs');
  for (const bad of ['projects/..', '../x', 'projects/a/b', '']) assert.equal((await fetch(`${B}/api/upgrade?path=${encodeURIComponent(bad)}`)).status, 400, bad);
  assert.equal((await press({ id: o.id, act: 'no' })).status, 200); assert.deepEqual(await line(), {});
  const at = q => fetch(`${B}/api/upgrade?path=${q}`).then(r => r.json()), put = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'model.js'), "m.clippingPlanes = []; slider('c');"); };
  const to = (await (await fetch(`${B}/api/move?path=${p}`, { method: 'POST' })).json()).path; assert.deepEqual(await at(to), {}, 'the answer moves with the model');
  put(); assert.equal((await line()).id, 'section', 'another model with the old name is asked'); await press({ id: 'section', act: 'no' });
  await fetch(`${B}/api/delete?path=${p}`); put(); assert.equal((await line()).id, 'section', 'and so is one after the trash');
});
