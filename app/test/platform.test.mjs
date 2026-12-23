// One file per system with what differs between them, and the Windows copy of the Claude Code plugin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageSize } from 'image-size';
import * as mac from '../platform-mac.mjs';
import * as win from '../platform-win.mjs';
import * as picked from '../platform.mjs';
import { windowsPlugin } from '../../windows/plugin/make.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), onWindows = process.platform === 'win32';
const only = { skip: !onWindows && 'needs Windows (runs on GitHub, .github/workflows/windows.yml)' };
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-platform-'));

test('both systems offer the same functions, and the server gets all of them', () => {
  assert.deepEqual(Object.keys(win).sort(), Object.keys(mac).sort());   // claudeCodeIn: a step inside claudeSessions(), apart for the test below
  assert.deepEqual(Object.keys(picked).sort(), Object.keys(mac).filter(k => k !== 'claudeCodeIn').sort());
  assert.equal(picked.INSTALLER_EXT, onWindows ? '.exe' : '.dmg');
});

test('the Windows plugin needs no sh: every hook and the connection have a PowerShell version', () => {
  const dir = temp();
  try {
    windowsPlugin(path.join(root, 'claude-plugin'), dir);
    const read = f => fs.readFileSync(path.join(dir, f), 'utf8'), hooks = Object.values(JSON.parse(read('hooks/hooks.json')).hooks).flat().flatMap(g => g.hooks);
    assert.ok(hooks.length > 8);
    for (const h of hooks) { assert.equal(h.command, 'powershell.exe'); assert.match(h.args.at(-1), /^(hook|event)$/); assert.ok(fs.existsSync(h.args.at(-2).replace('${CLAUDE_PLUGIN_ROOT}', dir))); }
    assert.equal(hooks.filter(h => h.args.at(-1) === 'hook').length, 1);
    const tools = JSON.parse(read('.claude-plugin/plugin.json')).mcpServers.viewainius; assert.equal(tools.command, 'powershell.exe');
    assert.ok(fs.existsSync(tools.args.at(-1).replace('${CLAUDE_PLUGIN_ROOT}', dir))); for (const f of ['initialize.json', 'tools.json']) assert.ok(fs.existsSync(path.join(dir, 'mcp', f)));
    for (const f of ['SKILL.md', 'tools.md']) assert.ok(fs.existsSync(path.join(dir, 'skills/3d-viewainius', f))); assert.ok(!fs.existsSync(path.join(dir, 'mcp', 'bridge.sh')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Windows: the hook script passes on only what the app needs, and prints the answer', only, async () => {
  let got = '', url = ''; const s = http.createServer((q, r) => { got = ''; url = q.url; q.on('data', d => got += d); q.on('end', () => r.end('noted: ąž')); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const run = (route, input) => new Promise((ok, no) => { const c = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'windows/plugin/tell-app.ps1'), route, String(s.address().port)],
    (e, out) => e ? no(e) : ok(out)); c.stdin.end(JSON.stringify(input)); });
  try {
    const base = { session_id: 'abc', cwd: 'C:\\some folder\\ąž', model: 'claude-opus-5', hook_event_name: 'PostToolUse', tool_name: 'Read' };
    const sent = () => { const o = JSON.parse(got); delete o.pid; return o; };
    assert.equal(await run('event', { ...base, prompt: 'my private words', tool_input: { model: 'nested' }, tool_response: { text: 'PASSWORD=hunter2' }, error: 'cat: PASSWORD=hunter2' }), '');
    assert.deepEqual(sent(), base); assert.equal(url, '/api/claude/event');
    assert.equal(await run('hook', { ...base, hook_event_name: 'UserPromptSubmit' }), 'noted: ąž'); assert.equal(url, '/api/hook?v=2');
    await run('event', { session_id: 'abc', hook_event_name: 'StopFailure', error: 'rate_limit' }); assert.equal(sent().error, 'rate_limit');
  } finally { s.close(); }
});

const PDF = (() => {   // one page of 200 x 100 points with a square on it, with a correct index table
  const draw = '10 10 50 50 re f', objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Resources<<>>/Contents 4 0 R>>', `<</Length ${draw.length}>>stream\n${draw}\nendstream`];
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), xref = out.length;
  return `${out}xref\n0 5\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
})();
test('Windows: a PDF and a picture become a PNG of the asked size; a damaged file is refused', only, async () => {
  const dir = temp(), f = n => path.join(dir, n), size = n => { const { width, height, type } = imageSize(fs.readFileSync(f(n))); return [width, height, type]; };
  try {
    fs.writeFileSync(f("it's a plan ąž $(1).pdf"), PDF); await win.rasterize(f("it's a plan ąž $(1).pdf"), f('a.png'), 1000);
    assert.deepEqual(size('a.png'), [1000, 500, 'png']);
    await win.rasterize(f('a.png'), f('b.png'), 300); assert.deepEqual(size('b.png'), [300, 150, 'png']);
    fs.writeFileSync(f('bad.pdf'), 'no pdf'); await assert.rejects(win.rasterize(f('bad.pdf'), f('c.png'), 300), /could not read/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('Windows: finds programs, sees what runs, keeps system folders safe', only, async () => {
  assert.match(win.findTool('node'), /node\.exe$/i); assert.equal(win.findTool('no-such-tool'), null);
  assert.equal(await win.isRunning('node'), true); assert.equal(await win.isRunning('no-such-program'), false);
  assert.ok(Array.isArray(await win.claudeSessions()));
  for (const d of ['C:\\', os.homedir(), path.dirname(os.homedir()), 'C:\\Windows\\Temp', 'D:\\']) assert.equal(win.isSystemFolder(d), true, d);
  for (const d of [path.join(os.homedir(), 'Documents', '3D Viewainius'), 'D:\\models']) assert.equal(win.isSystemFolder(d), false, d);
});
test('Mac: Claude Code is found by its file name, by its command, and by what the hooks said (BUG-019)', () => {
  // as seen on 2026-12-23: 2.1.355 (file "claude"), 2.1.357 (file named after the version), the desktop app, an editor
  const names = '  750 claude\n  251 2.1.357\n  300 Claude\n  400 node\n  500 3D Viewainius\n';
  const commands = '  750 01-02:43:17 claude\n  251    04:10 /Users/me/.local/bin/claude\n  300    10:00 /Applications/Claude.app/Contents/MacOS/Claude\n  400 01:00:00 /opt/some thing/renamed\n  500 00:05 /Applications/3D Viewainius.app/Contents/MacOS/3D Viewainius\n';
  const now = Date.now(), found = known => mac.claudeCodeIn(names, commands, known, now).sort();
  assert.deepEqual(found([]), ['251', '750']);
  assert.deepEqual(found([{ pid: 400, at: now - 60000 }]), ['251', '400', '750'], 'a name nobody expected: the hooks named this process while it ran');
  assert.deepEqual(found([{ pid: 500, at: now - 60000 }]), ['251', '750'], 'started after the hook spoke: another program with the same id');
  assert.deepEqual(found([{ pid: 999, at: now }]), ['251', '750'], 'gone');
});
test('Mac: a running Claude Code whose file is named after its version is found, with its folder', { skip: process.platform !== 'darwin' && 'needs macOS' }, async () => {
  const dir = fs.realpathSync(temp()), file = path.join(dir, '9.9.9'), link = path.join(dir, 'claude'); let c;
  try {
    fs.writeFileSync(path.join(dir, 'p.c'), '#include <unistd.h>\nint main(){sleep(30);return 0;}');
    await new Promise((ok, no) => execFile('/usr/bin/cc', ['-o', file, path.join(dir, 'p.c')], e => e ? no(e) : ok()));
    fs.symlinkSync(file, link); c = spawn(link, [], { cwd: dir, stdio: 'ignore' }); await new Promise((ok, no) => { c.on('spawn', ok); c.on('error', no); });
    const s = (await mac.claudeSessions()).find(x => x.pid === String(c.pid)); assert.ok(s, 'found'); assert.equal(s.cwd, dir);
  } finally { c?.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});
test('Windows: the Claude desktop app and its helpers are not taken for Claude Code', () => {
  const desk = 'C:\\App\\claude.exe', code = 'C:\\Users\\me\\.local\\bin\\claude.exe', term = 'C:\\WindowsTerminal.exe';
  const list = [[1, 0, 'explorer.exe', 'C:\\Windows\\explorer.exe', true, false], [10, 1, 'claude.exe', desk, false, false], [11, 10, 'claude.exe', desk, false, true],
    [20, 1, 'WindowsTerminal.exe', term, true, false], [21, 20, 'powershell.exe', 'p', false, false], [22, 21, 'claude.exe', code, false, false], [23, 22, 'claude.exe', code, false, false]];
  assert.deepEqual(win.claudeCodeIn(list).map(s => [s.pid, s.app, s.window]), [['22', term, 20], ['23', term, 20]]);
});
test('Windows: a minimized window comes back when it is brought to the front', only, async () => {
  const c = spawn('powershell.exe', ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.Form; $f.WindowState='Minimized'; $f.add_Shown({[Console]::WriteLine('up')}); $f.add_Resize({[Console]::WriteLine($f.WindowState)}); [Windows.Forms.Application]::Run($f)"]);
  let said = ''; c.stdout.on('data', d => said += d); const until = async re => { for (let i = 0; i < 150 && !re.test(said); i++) await new Promise(r => setTimeout(r, 100)); assert.match(said, re); };
  try { await until(/up/); await win.activateApp(null, c.pid); await until(/Normal/); } finally { c.kill(); }
});
test('a workspace folder that disappears does not end the server, and it is followed again when it is back', async () => {
  // this release has an installer for the other system only
  const feed = http.createServer((_, r) => r.end(JSON.stringify({ tag_name: 'v99.0.0', assets: [{ browser_download_url: `https://github.com/vaiarla/3d-viewainius/releases/download/v99.0.0/x${onWindows ? '.dmg' : '.exe'}` }] }))); await new Promise(r => feed.listen(0, '127.0.0.1', r));
  const dir = temp(), ws = path.join(dir, 'ws'), port = 17741, info = () => fetch(`http://127.0.0.1:${port}/api/list`).then(r => r.json());
  const srv = spawn(process.execPath, [path.join(root, 'app/server.mjs')], { env: { ...process.env, VIEWER_PORT: String(port), VIEWAINIUS_WORKSPACE: ws, VIEWAINIUS_RELEASES_API: `http://127.0.0.1:${feed.address().port}/` }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) { try { await info(); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    assert.ok((await info()).items.length);
    const u = await fetch(`http://127.0.0.1:${port}/api/update`).then(r => r.json()); assert.equal(u.latest, '99.0.0'); assert.equal(u.available, false, 'no update without an installer for this system');
    fs.rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); await new Promise(r => setTimeout(r, 3500));   // the server looks every 3 s
    assert.equal((await info()).items.length, 0); assert.equal(srv.exitCode, null);
    fs.mkdirSync(ws, { recursive: true });
    for (let i = 0; i < 80 && !(await info()).items.length; i++) await new Promise(r => setTimeout(r, 100));
    assert.ok((await info()).items.length, 'the starter library is there again: the folder is in use');
  } finally { feed.close(); const gone = new Promise(r => srv.on('exit', r)); srv.kill(); await gone; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
