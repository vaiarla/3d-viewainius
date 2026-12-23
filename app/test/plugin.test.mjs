// The Claude Code plugin: the script that connects Claude to the app, and what Anthropic's plugin directory refuses
// (https://claude.com/docs/plugins/pre-submission-checklist) that `claude plugin validate` does not report.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mcpHandler } from '../mcp.mjs';
import { connect, refresh, marketCopy } from '../claude-plugin.mjs';
import { windowsPlugin } from '../../windows/plugin/make.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), plugin = path.join(root, 'claude-plugin');
const read = (...p) => fs.readFileSync(path.join(plugin, ...p), 'utf8');

// starts the bridge as Claude Code does and returns the lines it prints for these lines
const talk = (cmd, args) => (port, lines) => new Promise((ok, no) => {
  const c = spawn(cmd, [...args, String(port)]); let out = '';
  c.stdout.on('data', d => out += d); c.on('error', no); c.on('close', () => ok(out.split('\n').filter(Boolean).map(l => JSON.parse(l))));
  c.stdin.end(lines.map(l => JSON.stringify(l)).join('\n') + '\n');
});
async function app(handler) {
  const s = http.createServer((req, res) => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => handler(req, res, Buffer.concat(b))); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); return s;
}

// the Mac's script, and on Windows also the one in the Windows copy of the plugin
const BRIDGES = [['bridge.sh', talk('sh', [path.join(plugin, 'mcp', 'bridge.sh')])]];
if (process.platform === 'win32') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-winplugin-')); windowsPlugin(plugin, dir); after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = JSON.parse(fs.readFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), 'utf8')).mcpServers.viewainius;
  BRIDGES.push(['bridge.ps1', talk(s.command, s.args.map(a => a.replace('${CLAUDE_PLUGIN_ROOT}', dir)))]);
}
for (const [name, bridge] of BRIDGES) {
test(name + ': the bridge passes messages to the app and back, one line each', async () => {
  const s = await app(mcpHandler({ port: 1 }));
  try {
    const out = await bridge(s.address().port, [
      { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 'b', method: 'tools/list' }]);
    out.sort((a, b) => String(a.id).localeCompare(String(b.id)));   // calls run side by side, so answers come in any order
    assert.deepEqual(out.map(m => m.id), [0, 'b'], 'the notification gets no answer');
    assert.equal(out[0].result.serverInfo.name, '3d-viewainius');
    for (const t of out[1].result.tools) { assert.ok(t.annotations.title, t.name); assert.equal(typeof t.annotations.readOnlyHint, 'boolean'); assert.equal(typeof t.annotations.destructiveHint, 'boolean'); }
  } finally { s.close(); }
});
test(name + ': the bridge changes nothing in a message: quotes, backslashes, percent signs, long answers', async () => {
  const s = await app((_, res, body) => { const m = JSON.parse(body); res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { echo: m.params, big: 'x'.repeat(2e6) } })); });
  try {
    const params = { file: '/a "b"/c\\d %s 100% ü\n$(whoami) `id`.dwg' }, [m] = await bridge(s.address().port, [{ jsonrpc: '2.0', id: 7, method: 'x', params }]);
    assert.deepEqual(m.result.echo, params); assert.equal(m.result.big.length, 2e6);
  } finally { s.close(); }
});
test(name + ': with the app closed, each request gets an error that says what to do', async () => {
  const s = await app(() => {}), port = s.address().port; await new Promise(r => s.close(r));   // a port where nothing answers
  const out = await bridge(port, [{ method: 'tools/call', params: { arguments: { key: '"id":99', id: 5 } }, jsonrpc: '2.0', id: 3 }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 'z"1', method: 'ping' }]);
  assert.deepEqual(out.map(m => m.id).sort(), [3, 'z"1']);
  for (const m of out) assert.match(m.error.message, /open it/);
});
test(name + ': with the app closed at the start, Claude still gets the tools, the same ones as from the app', async () => {
  const s = await app(() => {}), port = s.address().port; await new Promise(r => s.close(r));
  const ask = [{ method: 'initialize', params: { protocolVersion: '2025-06-18' }, jsonrpc: '2.0', id: 0 }, { method: 'tools/list', jsonrpc: '2.0', id: 1 }];
  const live = await app(mcpHandler({ port: 1 })), byId = l => l.sort((a, b) => a.id - b.id).map(m => m.result);
  let fromApp; try { fromApp = byId(await bridge(live.address().port, ask)); } finally { live.close(); }
  delete fromApp[0].serverInfo.version;
  const files = ['initialize.json', 'tools.json'];
  if (process.env.UPDATE_PLUGIN) { fromApp[0].serverInfo.version = '0'; files.forEach((f, i) => fs.writeFileSync(path.join(plugin, 'mcp', f), JSON.stringify(fromApp[i]) + '\n')); delete fromApp[0].serverInfo.version; }
  const offline = byId(await bridge(port, ask)); assert.ok(offline[0].serverInfo.version); delete offline[0].serverInfo.version;
  assert.deepEqual(offline, fromApp, 'after a change of the tools run: UPDATE_PLUGIN=1 node --test test/plugin.test.mjs');
});
test(name + ': a slow call does not hold up the others, and long answers do not mix', async () => {
  const s = await app((_, res, body) => { const m = JSON.parse(body); setTimeout(() => res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: String(m.id).repeat(5e5) })), m.id === 1 ? 1500 : 0); });
  try {
    const out = await bridge(s.address().port, [1, 2, 3, 4, 5].map(id => ({ jsonrpc: '2.0', id, method: 'x' })));
    assert.equal(out.length, 5); assert.equal(out.at(-1).id, 1, 'the slow one comes last');
    for (const m of out) assert.equal(m.result, String(m.id).repeat(5e5));
  } finally { s.close(); }
});
}
// Windows has no stop signal a script could catch: a program is ended at once. The app installs a copy of the plugin without this script there.
test('stopped in the middle of a slow call, the bridge ends the call and leaves no files', { skip: process.platform === 'win32' && 'Windows has no stop signals' }, async () => {
  let asked, ended, c; const got = new Promise(r => asked = r), gone = new Promise(r => ended = r);
  const s = await app((req, res) => { res.on('close', ended); asked(); }), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-test-'));
  try {
    c = spawn('sh', [path.join(plugin, 'mcp', 'bridge.sh'), String(s.address().port)], { env: { ...process.env, TMPDIR: tmp } }); const closed = new Promise(r => c.on('close', r));
    c.stdin.write('{"jsonrpc":"2.0","id":1,"method":"x"}\n'); await got;
    c.stdin.end(); c.kill('SIGTERM');   // as Claude Code does when it closes
    await Promise.race([Promise.all([gone, closed]), new Promise((_, no) => setTimeout(() => no(new Error('still running after 5 s')), 5000).unref())]);
    assert.deepEqual(fs.readdirSync(tmp), []);
  } finally { c?.kill('SIGKILL'); s.closeAllConnections(); s.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
test('the plugin folder meets the directory rules that block a submission', () => {
  const m = JSON.parse(read('.claude-plugin', 'plugin.json'));
  for (const s of Object.values(m.mcpServers)) assert.ok(s.command || /^https:/.test(s.url), 'a tool server is a file in the plugin or an https address');
  for (const a of m.mcpServers.viewainius.args) assert.ok(fs.existsSync(a.replace('${CLAUDE_PLUGIN_ROOT}', plugin)), a);
  assert.ok(read('README.md').split(/\s+/).length > 40);
  assert.equal(read('LICENSE'), fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'), 'the same licence as the app');
  const tools = read('skills', '3d-viewainius', 'tools.md'), rows = tools.split('\n').filter(l => /^\| (a|the|furniture)\b/.test(l));   // the list of outside tools: linked, and no row without a licence
  assert.match(read('skills', '3d-viewainius', 'SKILL.md'), /\]\(tools\.md\)/); assert.ok(rows.length > 10);
  for (const r of rows) { const c = r.split('|').map(x => x.trim()); assert.equal(c.length, 7, r.slice(0, 60)); assert.match(c[3], /https:\/\//); assert.ok(c[4] && c[5], r.slice(0, 60)); }
  const head = read('skills', '3d-viewainius', 'SKILL.md').match(/^---\n([\s\S]*?)\n---/)[1];
  for (const l of head.split('\n')) assert.ok(!/: /.test(l.replace(/^[\w-]+: /, '')), `a second ": " breaks the header for a strict YAML reader: ${l.slice(0, 60)}`);
});

test('after an update of the app, the plugin it installed follows; one the user removed stays away', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-refresh-')), asked = []; let installed = false, works = true;
  const run = async a => { const c = a.slice(1).join(' '); asked.push(c); if (/^install/.test(c)) installed = true;
    return { ok: works, out: c === 'list --json' ? JSON.stringify(installed ? [{ id: '3d-viewainius@viewainius' }] : []) : '' }; };
  const go = version => ({ run, from: root, support: dir, version, bundled: true }), old = path.join(marketCopy(dir), 'old-file');
  try {
    assert.equal(await refresh(go('1')), false); assert.deepEqual(asked, [], 'never connected: nothing to do');
    assert.equal((await connect(go('1'))).ok, true); asked.length = 0;
    assert.equal(await refresh(go('1')), false); assert.deepEqual(asked, [], 'same version: Claude Code is not even asked');
    fs.writeFileSync(old, ''); works = false; assert.equal(await refresh(go('2')), false);
    works = true; asked.length = 0; assert.equal(await refresh(go('2')), true, 'a failed refresh is done again at the next start');
    assert.deepEqual(asked, ['list --json', 'marketplace update viewainius', 'update 3d-viewainius@viewainius']); assert.ok(!fs.existsSync(old));
    assert.ok(fs.existsSync(path.join(marketCopy(dir), 'claude-plugin', '.claude-plugin', 'plugin.json')));
    fs.renameSync(marketCopy(dir), `${marketCopy(dir)}-old`); assert.equal(await refresh(go('2')), false); assert.ok(fs.existsSync(marketCopy(dir)), 'a swap that was cut short is put back');
    const real = works; works = false; assert.equal((await connect(go('3'))).ok, false); works = real; assert.equal(await refresh(go('3')), true, 'a failed Reinstall is not marked as done');
    installed = false; asked.length = 0; assert.equal(await refresh(go('4')), false); assert.deepEqual(asked, ['list --json']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
