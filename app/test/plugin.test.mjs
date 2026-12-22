// The Claude Code plugin: the script that connects Claude to the app, and what Anthropic's plugin directory refuses
// (https://claude.com/docs/plugins/pre-submission-checklist) that `claude plugin validate` does not report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mcpHandler } from '../mcp.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), plugin = path.join(root, 'claude-plugin');
const read = (...p) => fs.readFileSync(path.join(plugin, ...p), 'utf8');

// starts the bridge as Claude Code does and returns the lines it prints for these lines
const bridge = (port, lines) => new Promise((ok, no) => {
  const c = spawn('sh', [path.join(plugin, 'mcp', 'bridge.sh'), String(port)]); let out = '';
  c.stdout.on('data', d => out += d); c.on('error', no); c.on('close', () => ok(out.split('\n').filter(Boolean).map(l => JSON.parse(l))));
  c.stdin.end(lines.map(l => JSON.stringify(l)).join('\n') + '\n');
});
async function app(handler) {
  const s = http.createServer((req, res) => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => handler(req, res, Buffer.concat(b))); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); return s;
}

test('the bridge passes messages to the app and back, one line each', async () => {
  const s = await app(mcpHandler({ port: 1 }));
  try {
    const out = await bridge(s.address().port, [
      { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 'b', method: 'tools/list' }]);
    assert.deepEqual(out.map(m => m.id), [0, 'b'], 'the notification gets no answer');
    assert.equal(out[0].result.serverInfo.name, '3d-viewainius');
    for (const t of out[1].result.tools) { assert.ok(t.annotations.title, t.name); assert.equal(typeof t.annotations.readOnlyHint, 'boolean'); assert.equal(typeof t.annotations.destructiveHint, 'boolean'); }
  } finally { s.close(); }
});
test('the bridge changes nothing in a message: quotes, backslashes, percent signs, long answers', async () => {
  const s = await app((_, res, body) => { const m = JSON.parse(body); res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { echo: m.params, big: 'x'.repeat(2e6) } })); });
  try {
    const params = { file: '/a "b"/c\\d %s 100% ü\n$(whoami) `id`.dwg' }, [m] = await bridge(s.address().port, [{ jsonrpc: '2.0', id: 7, method: 'x', params }]);
    assert.deepEqual(m.result.echo, params); assert.equal(m.result.big.length, 2e6);
  } finally { s.close(); }
});
test('with the app closed, each request gets an error that says what to do', async () => {
  const s = await app(() => {}), port = s.address().port; await new Promise(r => s.close(r));   // a port where nothing answers
  const out = await bridge(port, [{ method: 'tools/call', params: { arguments: { key: '"id":99', id: 5 } }, jsonrpc: '2.0', id: 3 }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 'z"1', method: 'ping' }]);
  assert.deepEqual(out.map(m => m.id), [3, 'z"1']);
  for (const m of out) assert.match(m.error.message, /open it/);
});
test('the plugin folder meets the directory rules that block a submission', () => {
  const m = JSON.parse(read('.claude-plugin', 'plugin.json'));
  for (const s of Object.values(m.mcpServers)) assert.ok(s.command || /^https:/.test(s.url), 'a tool server is a file in the plugin or an https address');
  for (const a of m.mcpServers.viewainius.args) assert.ok(fs.existsSync(a.replace('${CLAUDE_PLUGIN_ROOT}', plugin)), a);
  assert.ok(read('README.md').split(/\s+/).length > 40);
  assert.equal(read('LICENSE'), fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'), 'the same licence as the app');
  const head = read('skills', '3d-viewainius', 'SKILL.md').match(/^---\n([\s\S]*?)\n---/)[1];
  for (const l of head.split('\n')) assert.ok(!/: /.test(l.replace(/^[\w-]+: /, '')), `a second ": " breaks the header for a strict YAML reader: ${l.slice(0, 60)}`);
});
