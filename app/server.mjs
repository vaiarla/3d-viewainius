// Local server for the 3D viewer. No dependencies: run with `node app/server.mjs`.
// - serves the viewer (app/) and the user's workspace (see paths.mjs) on 127.0.0.1 only
// - watches the workspace and pushes changes to the viewer (Server-Sent Events)
// - gives Claude Code a way to see what the viewer sees: status.json and screenshots
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { pluginList, installPlugin, importFile, importNotes, newProject, freeId, importing, elements, measure } from './imports.mjs';
import { slug } from './viewer/slug.js';
import { connect, refresh } from './claude-plugin.mjs';
import { randomUUID } from 'node:crypto';
import { upgradeNote, upgradeLine } from './upgrades.mjs';
import { createRequests } from './requests.mjs';
import { APP, ASSETS, SUPPORT, PORT, DEFAULT_WS, DONATE_URL, VERSION, RELEASES_PAGE, RELEASES_API, CASK, workspace, scaffold, readConfig, writeConfig } from './paths.mjs';
import { mcpHandler } from './mcp.mjs';
import { findTool, openUrl, claudeSessions, activateApp, reveal, openTerminal, openClaudeInstaller, isSystemFolder, insideAppBundle, INSTALLED_APP, INSTALLER_EXT, CLAUDE_INSTALL } from './platform.mjs';
import { brewUpdate } from './updates.mjs';
import { EXT as SHARED, plan as sharePlan, pack, saveTo, look as lookShared, put as putShared, forget } from './share.mjs';

let WS, OUT, wsWatch = null;   // set by useWorkspace(); the wizard can switch it
let lastClaude = null;          // when Claude Code last used the tools (shown in the setup panel)
const MARKET = path.dirname(APP);   // holds .claude-plugin/marketplace.json (the repo, or Contents/Resources in the app)
const claudeBin = () => findTool('claude');
const RUN_MS = 10 * 60e3;   // long enough for Homebrew to download an update
const runOut = (cmd, args) => new Promise(ok => execFile(cmd, args, { windowsHide: true, timeout: RUN_MS, maxBuffer: 1 << 22 }, (e, so, se) => ok({ ok: !e, out: (so + se).trim() })));
let pluginCache = { at: 0, on: false };
async function pluginInstalled() {
  if (Date.now() - pluginCache.at < 20000) return pluginCache.on;
  const c = claudeBin(); if (!c) return false;
  const r = await runOut(c, ['plugin', 'list', '--json']); pluginCache = { at: Date.now(), on: r.ok && /"3d-viewainius@/.test(r.out) }; return pluginCache.on;
}
const pluginSetup = c => ({ run: a => runOut(c, a), from: MARKET, support: SUPPORT, version: VERSION, bundled: insideAppBundle(MARKET) });
// after an update of the app: its Claude plugin too, in the background. One at a time with a click on Connect.
let pluginJob = !insideAppBundle(MARKET) || !claudeBin() ? Promise.resolve() : refresh(pluginSetup(claudeBin())).catch(e => console.error(`plugin refresh: ${e.message}`));
const inDir = (a, b) => { const r = path.relative(b, a); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const mcp = mcpHandler({ port: PORT, onContact: () => { lastClaude = Date.now(); } });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.txt': 'text/plain', '.md': 'text/plain', '.woff2': 'font/woff2' };

const clients = new Set();
let current = null;   // what the preview shows: a workspace folder such as library/items/x
const pendingShots = new Map();

function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function send(msg) { const s = `data: ${JSON.stringify(msg)}\n\n`; for (const c of clients) c.write(s); }
function inside(base, rel) { rel = decodeURIComponent(rel); if (rel.split(/[\\/]/).includes('..')) return null; const p = path.resolve(base, '.' + path.sep + rel); return inDir(p, base) ? p : null; }
function body(req, max = Infinity) { return new Promise((ok, no) => { const b = []; let n = 0; req.on('data', d => { if ((n += d.length) <= max) b.push(d); }); req.on('end', () => n > max ? no(new Error('too large')) : ok(Buffer.concat(b))); req.on('error', no); }); }
function json(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj, null, 2)); }
// ---------- updates: ask once in a while what the newest release is; never downloads anything by itself ----------
const UPDATE_CHECK_MS = 12 * 3600e3;
const UPDATE_RETRY_MS = 600e3;   // after a failed check (offline, GitHub busy)
let updateCache = { until: 0, latest: null, dmg: null };   // dmg: the installer for this system (.exe on Windows)
let updating = false, updateResult = null;   // updateResult: how the last click ended; { how: 'brew', version } = that version is on disk and waits for a restart
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function updateState() {
  if (Date.now() > updateCache.until) {
    try {
      const r = await fetch(RELEASES_API, { headers: { 'user-agent': '3d-viewainius', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rel = await r.json(), latest = String(rel.tag_name || '').replace(/^v/, '');
      const dmg = (rel.assets || []).map(a => String(a.browser_download_url)).find(u => u.startsWith(`${RELEASES_PAGE}/download/`) && u.endsWith(INSTALLER_EXT)) || null;
      updateCache = { until: Date.now() + UPDATE_CHECK_MS, latest: /^\d+(\.\d+)*$/.test(latest) ? latest : null, dmg };
    } catch { updateCache.until = Date.now() + UPDATE_RETRY_MS; }   // keep what was known
  }
  const { latest, dmg } = updateCache;
  return { current: VERSION, latest, available: !!latest && !!dmg && newer(latest, VERSION),   // a release may have no installer for this system
    page: RELEASES_PAGE, updating, result: updateResult };
}
// Starts the update and returns at once: it can take minutes, and the page asks /api/update how it goes.
function startUpdate() {
  if (updating || updateResult?.how === 'brew') return;
  updating = true; updateResult = null;
  doUpdate().catch(() => ({ how: 'failed' })).then(r => { updateResult = r; updating = false; });
}
// installed with Homebrew: let Homebrew replace the app. Otherwise, or when Homebrew has no newer one yet, download the .dmg in the browser.
async function doUpdate() {
  const brew = INSTALLED_APP && insideAppBundle(APP) && findTool('brew');   // not from a source copy: that would replace the installed app beside it
  if (brew) {   // the version is read in the copy Homebrew replaces (this one may run from another place, or from a temporary translocated copy)
    const diskVersion = () => { try { return fs.readFileSync(path.join(INSTALLED_APP, 'Contents/Resources/VERSION'), 'utf8').trim(); } catch { return ''; } };
    const r = await brewUpdate({ run: a => runOut(brew, a), cask: CASK, current: VERSION, newer, diskVersion, log: m => console.error(`${new Date().toISOString()} ${m}`) });
    if (r) return r.how === 'brew' ? { ...r, app: INSTALLED_APP } : r;   // failed: say why, and do not start a download nobody asked for
  }
  await updateState(); openUrl(updateCache.dmg || RELEASES_PAGE); return { how: updateCache.dmg ? INSTALLER_EXT.slice(1) : 'page' };
}

// a Claude session belongs to this workspace when it runs inside it, or in the folder that holds it
const forThisWorkspace = cwd => !!cwd && (inDir(cwd, WS) || path.relative(path.dirname(WS), cwd) === '');

// ---------- what Claude Code is doing: told by the plugin's hooks, for sessions in this workspace only ----------
const claudeBySession = new Map();   // session id -> { state: idle | working | waiting | error, model, error, at, full }
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };   // signal 0: only asks whether it runs
const claudeEnded = new Map();       // session id -> when it ended: a tool report that arrives later must not bring it back (BUG-009)
// full: this session runs the current plugin (its prompt hook says v=2, or it sent one of the newer events). A session that still runs an
// older plugin (Claude Code was not restarted after the update) only ever says "a message was sent", never "finished": its "working" is
// dropped after UNCONFIRMED_MS so the button cannot stick.
const UNCONFIRMED_MS = Number(process.env.VIEWAINIUS_UNCONFIRMED_MS || 90000);
const LATE_MS = 3000;   // tool reports are sent in the background: one that lands this soon after "finished" belongs to the turn that ended
const URGENT = { waiting: 3, working: 2, error: 1, idle: 0 };
const HOOK_STATE = { UserPromptSubmit: 'working', PermissionRequest: 'waiting', Notification: 'waiting', Stop: 'idle', Interrupt: 'idle', StopFailure: 'error' };   // PostToolUse(Failure): see claudeEvent
function claudeNow() {   // one answer for the top bar: the session that most needs a look
  for (const [id, s] of claudeBySession) if (s.pid && !alive(s.pid)) claudeBySession.delete(id);   // its Claude Code process is gone (BUG-009)
  for (const [id, s] of claudeBySession) if (!s.full && s.state === 'working' && Date.now() - s.at > UNCONFIRMED_MS) claudeBySession.delete(id);
  let best = null; for (const s of claudeBySession.values()) if (!best || URGENT[s.state] > URGENT[best.state] || (URGENT[s.state] === URGENT[best.state] && s.at > best.at)) best = s;
  return best ? { state: best.state, model: best.model || null, error: best.error || null } : { state: 'none', model: null, error: null };
}
function claudeEvent(e, full = true) {
  if (!e) return;
  const id = e.session_id || 'session', ev = e.hook_event_name, prev = claudeBySession.get(id), now = Date.now();
  if (!prev && !forThisWorkspace(e.cwd)) return;   // a session we already follow stays ours when Claude changes folder during a turn
  for (const [k, t] of claudeEnded) if (now - t > 600000) claudeEnded.delete(k);
  if (claudeEnded.has(id) && ev !== 'SessionStart' && ev !== 'UserPromptSubmit') return;   // a resumed session starts again with one of these
  claudeEnded.delete(id);
  if (ev !== 'SessionEnd' && /^\d+$/.test(e.pid || '')) for (const [k, o] of claudeBySession) if (k !== id && o.pid === Number(e.pid)) claudeBySession.delete(k);   // one process runs one session (/resume, /clear)
  if (ev === 'SessionEnd') { claudeBySession.delete(id); claudeEnded.set(id, now); }
  else {
    let state = HOOK_STATE[ev];
    if (ev === 'SessionStart') state = prev?.state || 'idle';   // also sent after a compaction, in the middle of work
    if (ev === 'PostToolUse' || ev === 'PostToolUseFailure') {   // a tool finished, or failed (an approved command that failed)
      // a wait ends when the tool that asked finishes. Claude Code gives the question no call id, only the tool's name, so
      // another tool of the same name can end it too; and no hook reports the answer itself (BUG-008)
      if (prev?.state === 'waiting') state = !prev.ask || !e.tool_name || prev.ask === e.tool_name ? 'working' : 'waiting';
      else if (prev && prev.state !== 'working' && now - prev.stopped < LATE_MS) state = prev.state;
      else state = 'working';   // also a turn that started without a typed message (a background task finished)
    }
    if (!state) return;
    claudeBySession.set(id, { state, model: (/^claude-/.test(e.model) && e.model) || prev?.model || null,   // a tool's own "model" setting is not the session's
      at: now, full: full || !!prev?.full,
      error: ev === 'StopFailure' ? String(e.error || 'error') : state === 'error' ? prev?.error || null : null,
      ask: ev === 'PermissionRequest' ? e.tool_name || null : state === 'waiting' ? prev?.ask || null : null,
      pid: /^\d+$/.test(e.pid || '') ? Number(e.pid) : prev?.pid || null,   // the Claude Code process, from the plugin's hook script
      stopped: ['Stop', 'StopFailure', 'Interrupt'].includes(ev) ? now : prev?.stopped || 0 });
  }
  tellClaude();
}
const namedByHooks = () => [...claudeBySession.values()].filter(s => s.pid);   // { pid, at } of the sessions that told us their process: found even when Claude Code's program gets another name
let claudeTold = '';
function tellClaude() { const now = claudeNow(), s = JSON.stringify(now); if (s !== claudeTold) { claudeTold = s; send({ type: 'claude', ...now }); } }
setInterval(async () => {   // sessions that were closed without saying so (BUG-009)
  if (!claudeBySession.size) return;
  const known = [...claudeBySession.keys()];   // a session that starts during the check below is not judged by it
  const procs = await claudeSessions(namedByHooks()), claudePids = new Set(procs.map(p => Number(p.pid)));
  // a session whose Claude Code process is known: gone when no claude process has that id any more (also when macOS gave the id to another program)
  for (const id of known) { const s = claudeBySession.get(id); if (s?.pid && !claudePids.has(s.pid)) claudeBySession.delete(id); }
  // sessions from an older plugin (no process id): when more are followed than Claude Code runs here, forget the ones silent longest.
  // Processes that a followed session already names are not counted for them.
  const named = new Set(known.map(id => claudeBySession.get(id)?.pid).filter(Boolean));
  const live = procs.filter(p => (p.cwd === null || forThisWorkspace(p.cwd)) && !named.has(Number(p.pid))).length;
  const old = known.filter(id => claudeBySession.has(id) && !claudeBySession.get(id).pid).sort((x, y) => claudeBySession.get(x).at - claudeBySession.get(y).at);
  for (const id of old.slice(0, Math.max(0, old.length - live))) claudeBySession.delete(id);
  tellClaude();
}, 20000).unref();
const VIEWER_ANSWER_MS = 10000, EXPORT_MS = 90000;   // a large house takes a while to write
// ask the open viewer for a picture and wait for the file it posts back (null if it does not answer)
async function askViewer(msg, ms = VIEWER_ANSWER_MS) {
  const id = randomUUID(), done = new Promise(ok => { pendingShots.set(id, ok); setTimeout(() => ok(null), ms); });
  send({ ...msg, id }); const file = await done; pendingShots.delete(id); return file;
}
function setOpen(p, quiet = false) { current = p; fs.writeFileSync(path.join(OUT, 'state.json'), JSON.stringify({ open: p }, null, 2)); send({ type: 'open', path: p, quiet }); }

const DOWNLOADS = process.env.VIEWAINIUS_DOWNLOADS || path.join(os.homedir(), 'Downloads');
function list() {
  const time = (f, k) => { try { return fs.statSync(f)[k]; } catch { return 0; } };
  const scan = (dir, kind) => {
    const abs = path.join(WS, dir); if (!fs.existsSync(abs)) return [];
    return fs.readdirSync(abs, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(d => { const rel = `${dir}/${d.name}`, f = path.join(WS, rel);
        const meta = readJSON(path.join(f, kind === 'project' ? 'project.json' : kind === 'skin' ? 'skin.json' : 'item.json')) || {};
        return { path: rel, id: d.name, name: String(meta.name || d.name), category: meta.category || '', meta,
          thumb: fs.existsSync(path.join(f, 'thumb.png')) ? `/ws/${rel}/thumb.png?t=${fs.statSync(path.join(f, 'thumb.png')).mtimeMs | 0}` : null,
          hasModel: fs.existsSync(path.join(f, 'model.js')), changed: time(path.join(f, 'model.js'), 'mtimeMs'), added: time(f, 'birthtimeMs') }; });
  };
  const items = scan('library/items', 'item'), projects = scan('projects', 'project');
  // which models use each item, so deleting one can warn and moving one can stop: its quoted id in a model.js that places items
  // (a text match, so place(id) in a loop counts too; it can name a model that uses the word for something else)
  const users = [...projects, ...items].map(x => { try { return [x, fs.readFileSync(path.join(WS, x.path, 'model.js'), 'utf8')]; } catch { return [x, '']; } });
  for (const it of items) it.usedBy = users.filter(([x, src]) => x.path !== it.path && /\bplace\b/.test(src) && new RegExp(`['"\`]${it.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`).test(src)).map(([x]) => x.id);
  return { items, projects, skins: scan('library/skins', 'skin'), open: current };
}

// ---- watch the workspace; one message per burst of saves ----
let timer = null, changed = new Set();
function useWorkspace(ws) {
  WS = scaffold(ws); OUT = path.join(WS, '.viewer'); fs.mkdirSync(OUT, { recursive: true });
  current = readJSON(path.join(OUT, 'state.json'))?.open || null;
  wsWatch?.close();
  wsWatch = fs.watch(WS, { recursive: true }, (_e, name) => {
    const f = name?.split(path.sep).join('/');   // Windows gives backslashes
    if (!f || f.startsWith('.viewer') || f.includes('.DS_Store') || /(^|\/)((plan-)?thumb\.png|views\.json(\.tmp)?)$/.test(f)) return;
    changed.add(f);
    clearTimeout(timer); timer = setTimeout(() => { send({ type: 'change', paths: [...changed] }); changed = new Set(); }, 120);
  });
  wsWatch.on('error', e => console.error(`workspace ${ws}: ${e.message}`));   // without this, an error of the watcher would end the server
  send({ type: 'workspace', path: WS });
}
// a deleted folder or an unplugged disk ends the watching without a word: when the folder is back, start again
let wsGone = false;
setInterval(() => {
  if (!fs.existsSync(WS)) { wsGone = true; return; }
  if (wsGone) { wsGone = false; try { useWorkspace(WS); } catch (e) { wsGone = true; console.error(e.message); } }
}, 3000).unref();
try { useWorkspace(workspace()); }   // an unplugged disk or unreadable folder must not stop the app: fall back, the setup panel can fix it
catch (e) { console.error(`workspace ${workspace()} unusable (${e.message}); using ${DEFAULT_WS}`); useWorkspace(DEFAULT_WS); }

// the viewer's own code changed: reload the page (the page keeps the open model and camera across it)
let appTimer = null;
if (!insideAppBundle(APP)) fs.watch(path.join(APP, 'viewer'), () => { clearTimeout(appTimer); appTimer = setTimeout(() => send({ type: 'reload-app' }), 150); });   // development only: in the installed app the files change only during an update, when half of them are missing

// ---- the annotation as text for Claude Code, with the model.js line each thing was made on ----
function codeLine(src) {
  const m = /^(.+?\.js):(\d+)/.exec(src || ''); if (!m) return '';
  try { const l = fs.readFileSync(path.join(WS, m[1]), 'utf8').split('\n')[+m[2] - 1] || ''; const t = l.trim(); return t.length > 160 ? t.slice(0, 157) + '…' : t; } catch { return ''; }
}
// ---- what an update of the app can replace in the open model (upgrades.mjs) ----
const requests = createRequests();   // from the line on an older model to the Claude Code session
const offFile = () => path.join(OUT, 'upgrades-off.json'), offFor = rel => { const l = readJSON(offFile())?.[rel]; return Array.isArray(l) ? l : []; };   // "Not now", per model
function keepOff(rel, to) {   // the model moved (to) or went to the trash (null): its answers go along, and do not wait for another model with that name
  const { [rel]: off, ...rest } = readJSON(offFile()) || {}; if (off) fs.writeFileSync(offFile(), JSON.stringify(to ? { ...rest, [to]: off } : rest, null, 2));
}
const damaged = abs => ['project.json', 'item.json'].find(n => fs.existsSync(path.join(abs, n)) && !readJSON(path.join(abs, n)));   // a json that must not be written over
// a model got another folder: everything that names the old one follows. quiet: the user stays on the tab they are on
function relocated(rel, to, quiet = false) {
  const old = new RegExp(`${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g');   // what Claude has not read yet (drops, marks, napkin)
  for (const f of ['imports.json', 'annotation.json', 'napkin.json', 'element.json'].map(n => path.join(OUT, n)).filter(fs.existsSync)) { const s = fs.readFileSync(f, 'utf8'), n = s.replace(old, () => to); if (n !== s) fs.writeFileSync(f, n); }
  keepOff(rel, to);
  const said = readJSON(movedFile()) || []; fs.writeFileSync(movedFile(), JSON.stringify([...said.filter(m => m.from !== rel).map(m => m.to === rel ? { ...m, to } : m), { from: rel, to }].filter(m => m.from !== m.to)));
  if (current === rel) { send({ type: 'moved', from: rel, to }); setOpen(to, quiet); }   // 'moved' first: the viewer keeps the marks
}
const movedFile = () => path.join(OUT, 'moved.json');
function movedText(consume) {   // Claude may remember the old folder, and would make it again by saving into it
  const l = readJSON(movedFile()) || []; if (consume && l.length) fs.rmSync(movedFile(), { force: true });
  return l.filter(m => !fs.existsSync(path.join(WS, m.from))).map(m => `The user renamed or moved a model in 3D Viewainius: the folder ${m.from} is now ${m.to}. Use the new path; do not save into the old one.`).map(t => t + '\n').join('');
}
function upgradesText(once) { try { return upgradeNote(WS, current, { once, seenFile: path.join(OUT, 'upgrades.json') }); } catch (e) { console.error('upgrade note:', e.message); return ''; } }
// ---- the napkin sketch (viewer/napkin.js): told to Claude once per change, like the marks ----
const NAPKIN_INKS = 'black, red, blue, green, orange';
function napkinText(consume) {
  const n = readJSON(path.join(OUT, 'napkin.json')), png = path.join(OUT, 'napkin.png'); if (!n?.strokes?.length || !fs.existsSync(png)) return '';
  const seenFile = path.join(OUT, 'napkin.seen'); const seen = fs.existsSync(seenFile) ? fs.readFileSync(seenFile, 'utf8') : '';
  if (consume && seen === n.at) return '';
  if (consume) { fs.writeFileSync(seenFile, n.at); send({ type: 'napkin-seen' }); }
  return `[3D Viewainius] The user drew a napkin sketch of what they want${n.path ? ` (open model: ${path.join(WS, n.path)})` : ''}: ${png} (read it).\n`
    + `It is a rough hand drawing, not to scale; markers are ${NAPKIN_INKS}, and the user may mean something by the colours. `
    + 'Say in a few words what you understand from it, ask about anything you cannot tell (sizes, which view it shows, what a shape stands for), then build it.\n';
}
// ---- the element the user clicked in the Elements list: told to Claude once per click, like the marks ----
function elementText(consume) {
  const e = readJSON(path.join(OUT, 'element.json')); if (!e?.path) return '';
  const seenFile = path.join(OUT, 'element.seen'), seen = fs.existsSync(seenFile) ? fs.readFileSync(seenFile, 'utf8') : '';
  if (consume && seen === e.at) return '';
  if (consume) { fs.writeFileSync(seenFile, e.at); send({ type: 'element-seen' }); }
  const m = v => v.map(x => +x.toFixed(4)).join(', ');
  return `[3D Viewainius] The user selected the element "${e.name}" in the Elements list of ${path.join(WS, e.path)}: `
    + (e.item ? `library item ${e.item}, placed with \`place('${e.item}', { at, rot })\`.` : e.kind === 'plan' ? `a 2D plan, loaded with \`underlay('${e.file}')\`.` : `an imported model, loaded with \`loadGLB('${e.file}')\`.`)
    + (e.size ? ` Size [${m(e.size)}] m (width, height, depth); position (${m(e.offset)}) puts the centre of its front bottom edge at 0, 0, 0.` : '')
    + ' "This element" or "the selected model" in their message means this one.\n';
}
function contextText(consume) {
  const a = readJSON(path.join(OUT, 'annotation.json')); if (!a) return '';
  const seenFile = path.join(OUT, 'annotation.seen'); const seen = fs.existsSync(seenFile) ? fs.readFileSync(seenFile, 'utf8') : '';
  if (consume && seen === a.at) return '';
  const fmt = h => { if (!h) return 'nothing (empty space)'; const code = codeLine(h.src);
    return `${h.src ? path.join(WS, h.src) : 'unknown source'}${code ? `  \`${code}\`` : ''}\n     layer ${h.layer || '-'}${h.item ? `, library item ${h.item}` : ''}${h.instance != null ? `, instance #${h.instance}` : ''}, colour ${h.color}, at [${h.point}] m, part size [${h.size}] m${h.moves ? `\n     belongs to the moving part "${h.moves.name}" (key ${h.moves.key}), now open ${h.moves.now} of ${h.moves.open}; position and size are given for the shut part` : ''}`; };
  const lines = [`[3D Viewainius] The user pointed at parts of ${path.join(WS, a.path)} in the viewer (camera ${JSON.stringify(a.camera)}).`];
  if (a.selected?.length) { lines.push('Selected surfaces:'); a.selected.forEach((h, i) => lines.push(` ${i + 1}. ${fmt(h)}`)); }
  if (a.marks?.length) { lines.push('Drawn on the screen (numbered in the picture):');
    a.marks.forEach(m => { lines.push(` ${m.n}. ${m.type}${m.type === 'arrow' ? ' pointing at' : m.type === 'circle' ? ' around' : ' over'}:`); (m.hits.length ? m.hits : [null]).forEach(h => lines.push(`     - ${fmt(h)}`));
      if (m.span) lines.push(`     the ${m.type === 'arrow' ? 'arrow' : 'stroke'} runs from [${m.span[0]}] to [${m.span[1]}] m: ${Math.hypot(...m.span[0].map((v, i) => v - m.span[1][i])).toFixed(3)} m long at the model's current scale`); }); }
  if (fs.existsSync(path.join(OUT, 'annotation.png'))) lines.push(`Picture with the selection and drawings: ${path.join(OUT, 'annotation.png')} (read it).`);
  lines.push('Lines are where each part is created in model.js; a part made in a loop or a helper may share a line with others.');
  if (consume) { fs.writeFileSync(seenFile, a.at); send({ type: 'consumed' }); }
  return lines.join('\n') + '\n';
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const p = u.pathname;
  // only this machine's own pages and tools: refuse other websites (Origin) and DNS-rebinding tricks (Host)
  // only this exact origin: pages from other websites and from other local servers (other ports) are refused
  const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/, self = [`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`], sfs = req.headers['sec-fetch-site'];
  if (!local.test(req.headers.host || '') || (req.headers.origin && !self.includes(req.headers.origin)) || (sfs && sfs !== 'same-origin' && sfs !== 'none'))
    { res.writeHead(403); return res.end('forbidden'); }
  try {
    if (p === '/mcp') return mcp(req, res, req.method === 'POST' ? await body(req) : Buffer.alloc(0));
    if (p === '/api/claude/front' && req.method === 'POST') {   // bring the terminal of the Claude session that works in this workspace to the front
      const ours = new Set([...claudeBySession.values()].map(s => s.pid));   // Windows does not tell a session's folder: there, only the sessions the hooks named count
      const here = (await claudeSessions(namedByHooks())).filter(s => s.cwd === null ? ours.has(Number(s.pid)) : forThisWorkspace(s.cwd)), s = here.find(s => s.app);
      if (s) activateApp(s.app, s.window);
      return json(res, 200, { ok: !!s, app: s ? path.basename(s.app).replace(/\.(app|exe)$/i, '') : null, running: here.length > 0 });   // running without ok: a session whose window could not be found (tmux, ssh)
    }
    if (p === '/api/claude/next') {   // the plugin asks for its session: did the user press a button that gives Claude work?
      const id = u.searchParams.get('id'), text = id && forThisWorkspace(u.searchParams.get('cwd')) ? requests.next(id) : '';
      res.writeHead(text ? 200 : 204, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end(text);
    }
    if (p === '/api/upgrade') {   // the line on an older model. GET: what it offers; POST { path, id, act: go | no }
      const q = req.method === 'POST' ? JSON.parse((await body(req, 65536)).toString()) : { path: u.searchParams.get('path') };
      if (!/^(library\/items|projects)\/[^/\\]+$/.test(q.path || '') || /\/\.+$/.test(q.path)) return json(res, 400, { error: 'not a model' });
      const line = upgradeLine(WS, q.path, offFor(q.path)); if (req.method !== 'POST') return json(res, 200, line || {});
      if (!line || line.id !== q.id) return json(res, 409, { error: 'this model does not need it any more' });
      if (q.act === 'no') { fs.writeFileSync(offFile(), JSON.stringify({ ...readJSON(offFile()), [q.path]: [...offFor(q.path), line.id] }, null, 2)); return json(res, 200, { ok: true }); }
      if (await requests.give(line.request, id => claudeBySession.get(id)?.at || 0)) return json(res, 200, { how: 'sent' });
      const c = claudeBin(); if (!c) return json(res, 200, { how: 'setup' });
      const ours = new Set([...claudeBySession.values()].map(s => s.pid));   // a session that does not ask: an older Claude Code or plugin
      if ((await claudeSessions(namedByHooks())).some(s => s.cwd === null ? ours.has(Number(s.pid)) : forThisWorkspace(s.cwd))) return json(res, 200, { how: 'copy' });
      openTerminal(WS, c, SUPPORT, [line.request]); return json(res, 200, { how: 'started' });
    }
    if (p === '/api/hook' && req.method === 'POST') {   // the plugin's prompt hook: marks and dropped files, once, only for sessions in this workspace
      let e = {}; try { e = JSON.parse((await body(req)).toString()) || {}; } catch {}
      if (!forThisWorkspace(e.cwd)) { res.writeHead(200); return res.end(''); }
      claudeEvent({ ...e, hook_event_name: 'UserPromptSubmit' }, u.searchParams.get('v') === '2');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(movedText(true) + importNotes(OUT, true) + napkinText(true) + elementText(true) + contextText(true) + upgradesText(true));
    }
    if (p === '/api/claude/event' && req.method === 'POST') {   // the plugin's other hooks: session start and end, waiting, finished, failed
      try { claudeEvent(JSON.parse((await body(req, 65536)).toString())); } catch {}
      res.writeHead(204); return res.end();
    }
    if (p === '/api/claude/state') return json(res, 200, claudeNow());
    if (p === '/api/update') return json(res, 200, await updateState());
    if (p === '/api/update/install' && req.method === 'POST') { startUpdate(); return json(res, 200, await updateState()); }
    if (p === '/api/quit' && req.method === 'POST') { json(res, 200, { ok: true }); setTimeout(() => process.exit(0), 100); return; }   // the app's restart after an update: the old server must not be reused
    if (p === '/api/info') return json(res, 200, { version: VERSION, workspace: WS, open: current, annotation: path.join(OUT, 'annotation.png'), napkin: path.join(OUT, 'napkin.png') });   // cheap, for the tools
    if (p === '/api/setup') {   // the first-run wizard
      const c = readConfig(), cl = claudeBin();
      return json(res, 200, { workspace: WS, chosen: !!c.workspace, seen: !!c.setupSeen, defaultWorkspace: DEFAULT_WS, claude: cl, plugin: cl ? await pluginInstalled() : false,
        lastClaude, claudeInstall: CLAUDE_INSTALL, donate: DONATE_URL, annotation: path.join(OUT, 'annotation.png'), market: MARKET });
    }
    if (p === '/api/setup/workspace' && req.method === 'POST') {
      const dir = path.resolve((u.searchParams.get('path') || '').trim() || '.');
      if (!path.isAbsolute((u.searchParams.get('path') || '').trim())) return json(res, 400, { error: 'needs a full folder path' });
      if (isSystemFolder(dir))
        return json(res, 400, { error: 'pick a folder of its own, not your home folder or a disk: e.g. ~/Documents/3D Viewainius' });
      const prev = WS; try { useWorkspace(dir); } catch (e) { useWorkspace(prev); return json(res, 400, { error: `can't use that folder: ${e.message}` }); }
      writeConfig({ workspace: dir }); return json(res, 200, { workspace: WS });
    }
    if (p === '/api/setup/seen' && req.method === 'POST') { writeConfig({ setupSeen: true }); return json(res, 200, { ok: true }); }
    if (p === '/api/setup/connect' && req.method === 'POST') {   // installs the Claude Code plugin from the folder that ships with the app
      const c = claudeBin(); if (!c) return json(res, 400, { error: 'Claude Code is not installed' });
      const r = await (pluginJob = pluginJob.catch(() => {}).then(() => connect(pluginSetup(c))));
      if (!r.ok) return json(res, 500, { error: 'install failed', log: r.log });
      pluginCache.at = 0; return json(res, 200, { ok: true, plugin: await pluginInstalled(), log: r.log });
    }
    if (p === '/api/setup/install-claude' && req.method === 'POST') {   // a Terminal window running Anthropic's own installer, in plain sight
      openClaudeInstaller(SUPPORT);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/setup/terminal' && req.method === 'POST') {   // a Terminal window with Claude Code in the workspace
      const c = claudeBin(); if (!c) return json(res, 400, { error: 'Claude Code is not installed' });
      openTerminal(WS, c, SUPPORT); return json(res, 200, { ok: true });
    }
    if (p === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', open: current, claude: claudeNow() })}\n\n`);
      clients.add(res); const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clients.delete(res); clearInterval(ping); }); return;
    }
    if (p === '/api/list') return json(res, 200, list());
    if (p === '/api/open') {   // GET /api/open?path=library/items/brake-disc-caliper
      const rel = (u.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '').replace(/^workspace\//, '');
      const abs = inside(WS, rel);
      if (!abs || !fs.existsSync(path.join(abs, 'model.js'))) return json(res, 404, { error: `no model.js in ${rel}` });
      setOpen(rel); return json(res, 200, { open: rel, viewers: clients.size });
    }
    if (p === '/api/status' && req.method === 'POST') { fs.writeFileSync(path.join(OUT, 'status.json'), await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/status') return json(res, 200, readJSON(path.join(OUT, 'status.json')) || { state: 'no viewer has reported yet' });
    if (p === '/api/screenshot') {   // asks the open viewer for a PNG and waits for it
      if (!clients.size) return json(res, 503, { error: 'no viewer is open' });
      const file = await askViewer({ type: 'snap', view: u.searchParams.get('view') || null, width: u.searchParams.get('width') || null });
      return file ? json(res, 200, { file, status: readJSON(path.join(OUT, 'status.json')) }) : json(res, 504, { error: 'viewer did not answer' });
    }
    if (p === '/api/export') {   // the open model as a GLB file for other programs; the viewer makes it
      if (!clients.size) return json(res, 503, { error: 'no viewer is open' });
      const r = await askViewer({ type: 'export' }, EXPORT_MS);
      return r ? json(res, r.error ? 422 : 200, r) : json(res, 504, { error: 'viewer did not answer' });
    }
    if (p === '/api/export-done' && req.method === 'POST') {
      const q = Object.fromEntries(u.searchParams), buf = await body(req), file = path.join(OUT, 'model.glb'), wait = pendingShots.get(q.id);
      if (!wait) return json(res, 410, { error: 'nobody waits for this file' });
      if (q.error && (wait.failed = (wait.failed || 0) + 1) < clients.size) return json(res, 200, { ok: true });   // another window may hold the model
      if (!q.error) fs.writeFileSync(file, buf);
      wait(q.error ? { error: q.error } : { file, path: q.path, size_mb: Math.round(buf.length / 1e4) / 100, meshes: +q.meshes, ...(q.left && { left_out: q.left }) }); return json(res, 200, { ok: true });
    }
    if (p === '/api/rename' && req.method === 'POST') {   // the name, and the folder with it, except for a library item that projects place by its folder name
      const rel = u.searchParams.get('path') || '', abs = inside(WS, rel), name = (u.searchParams.get('name') || '').trim().slice(0, 120);
      if (!abs || !name || !/^(library\/items|projects)\/[^/.][^/]*$/.test(rel) || !fs.existsSync(path.join(abs, 'model.js'))) return json(res, 400, { error: 'bad path or name' });
      const id = path.basename(rel), home = path.dirname(rel), file = rel.startsWith('projects/') ? 'project.json' : 'item.json', bad = damaged(abs);
      if (bad) return json(res, 409, { error: `${bad} of ${id} has a syntax error: correct it first, so nothing in it is lost` });
      const base = slug(name, id), num = id.startsWith(base) && /^-\d+$/.test(id.slice(base.length)) && fs.existsSync(path.join(WS, home, base));   // villa-2 beside villa: both are called Villa
      const used = list().items.find(x => x.path === rel)?.usedBy?.length, same = used || num || id.toLowerCase() === base;
      if (!same && importing(rel)) return json(res, 409, { error: `${id} is still importing: rename it when that is done` });
      if (!same && ['working', 'waiting'].includes(claudeNow().state)) return json(res, 409, { error: 'Claude is working and may be saving into this folder: rename it when Claude is done' });
      const to = same ? rel : `${home}/${freeId(path.join(WS, home), base)}`, dest = path.join(WS, to);
      if (to !== rel) fs.renameSync(abs, dest);
      const f = path.join(dest, file), meta = { ...(readJSON(f) || {}), name }; if (file === 'item.json') meta.id = path.basename(to);
      fs.writeFileSync(f, JSON.stringify(meta, null, 2) + '\n');
      if (to !== rel) relocated(rel, to, true);
      return json(res, 200, { ok: true, name, path: to });
    }
    if (p === '/api/move' && req.method === 'POST') {   // library item <-> project: renames the folder and its json, copies and deletes nothing
      const rel = u.searchParams.get('path') || '', abs = inside(WS, rel);
      if (!abs || !/^(library\/items|projects)\/[^/.][^/]*$/.test(rel) || !fs.existsSync(path.join(abs, 'model.js'))) return json(res, 400, { error: 'can only move a library item or a project' });
      const toLib = rel.startsWith('projects/'), home = toLib ? 'library/items' : 'projects', id = path.basename(rel);
      const usedBy = list().items.find(x => x.path === rel)?.usedBy || [];
      if (usedBy.length) return json(res, 409, { error: `${id} is used by ${usedBy.join(', ')}: it stays in the Library` });
      if (importing(rel)) return json(res, 409, { error: `${id} is still importing: move it when that is done` });
      const bad = damaged(abs); if (bad) return json(res, 409, { error: `${bad} of ${id} has a syntax error: correct it first, so nothing in it is lost` });
      fs.mkdirSync(path.join(WS, home), { recursive: true });
      const to = `${home}/${freeId(path.join(WS, home), id)}`, dest = path.join(WS, to), [was, now] = toLib ? ['project.json', 'item.json'] : ['item.json', 'project.json'];
      fs.renameSync(abs, dest);
      const meta = readJSON(path.join(dest, was)) || readJSON(path.join(dest, now)) || { name: id };
      if (toLib) { meta.id = path.basename(to); if (meta.category === 'project') delete meta.category; }
      if (fs.existsSync(path.join(dest, was)) && !fs.existsSync(path.join(dest, now))) fs.renameSync(path.join(dest, was), path.join(dest, now));
      fs.writeFileSync(path.join(dest, now), JSON.stringify(meta, null, 2) + '\n');
      relocated(rel, to);
      return json(res, 200, { ok: true, path: to });
    }
    if (p === '/api/delete') {   // never deletes: moves the folder to workspace/.trash/
      const rel = u.searchParams.get('path') || '', abs = inside(WS, rel);
      if (!abs || !/^(library\/items|projects)\/[^/.][^/]*$/.test(rel) || !fs.existsSync(abs)) return json(res, 400, { error: 'can only trash a library item or a project' });
      const trash = path.join(WS, '.trash'); fs.mkdirSync(trash, { recursive: true });
      const dest = path.join(trash, `${path.basename(abs)}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
      fs.renameSync(abs, dest); keepOff(rel, null); if (current === rel) setOpen(null);
      return json(res, 200, { ok: true, trash: path.relative(WS, dest) });
    }
    if (p === '/api/reveal') { const abs = inside(WS, u.searchParams.get('path') || ''); if (!abs || !fs.existsSync(abs)) return json(res, 400, { error: 'bad path' }); reveal(abs); return json(res, 200, { ok: true }); }
    // ---- what the owner pointed at in the viewer (select / draw) ----
    if (p === '/api/napkin' && req.method === 'POST') { fs.writeFileSync(path.join(OUT, 'napkin.json'), await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/napkin.png' && req.method === 'POST') { fs.writeFileSync(path.join(OUT, 'napkin.png'), await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/napkin/clear' && req.method === 'POST') { for (const f of ['napkin.json', 'napkin.png']) fs.rmSync(path.join(OUT, f), { force: true }); return json(res, 200, { ok: true }); }
    if (p === '/api/napkin') return json(res, 200, readJSON(path.join(OUT, 'napkin.json')) || {});
    if (p === '/api/annotation' && req.method === 'POST') { fs.writeFileSync(path.join(OUT, 'annotation.json'), await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/annotation' && req.method === 'DELETE') { for (const f of ['annotation.json', 'annotation.png']) fs.rmSync(path.join(OUT, f), { force: true }); return json(res, 200, { ok: true }); }
    if (p === '/api/annotation.png' && req.method === 'POST') { fs.writeFileSync(path.join(OUT, 'annotation.png'), await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/plugins') return json(res, 200, pluginList());
    if (p === '/api/plugins/install' && req.method === 'POST') {   // one click, after the owner has read the terms in the panel
      installPlugin(u.searchParams.get('id'), send).catch(e => send({ type: 'plugin', id: u.searchParams.get('id'), done: true, ok: false, line: e.message }));
      return json(res, 202, { started: true });
    }
    if (p === '/api/project/new' && req.method === 'POST') { const dir = newProject(WS, (u.searchParams.get('name') || '').trim().slice(0, 120)); setOpen(dir); send({ type: 'tab', name: 'preview' }); return json(res, 200, { path: dir }); }
    if (p === '/api/import' && req.method === 'POST') {   // a file dropped on the window: ?name=plan.dwg&to=preview|library|projects&target=projects/x
      const name = path.basename(u.searchParams.get('name') || 'file'), buf = await body(req);
      try { const r = await importFile({ WS, OUT, buf, name, target: u.searchParams.get('target'), to: u.searchParams.get('to'), send });
        send({ type: 'import', name, stage: 'done', result: r }); return json(res, 200, r); }
      catch (e) { send({ type: 'import', name, stage: 'error', error: e.message }); return json(res, 422, { error: e.message }); }
    }
    // ---- one file for somebody else (share.mjs), and opening one: first what is in it, then the user's yes ----
    if (p === '/api/share' || p === '/api/share/save') {
      const rel = u.searchParams.get('path') || '', saved = (name, ext, data) => { const file = saveTo(DOWNLOADS, name, ext, data); if (!process.env.VIEWAINIUS_DOWNLOADS) reveal(file); return json(res, 200, { ok: true, file, name: path.basename(file), bytes: data.length }); };
      try {
        if (p === '/api/share/save' && req.method === 'POST') { const type = u.searchParams.get('type'); if (!['glb', 'png'].includes(type)) throw new Error('only glb and png'); return saved(u.searchParams.get('name') || 'model', `.${type}`, await body(req)); }
        if (!/^(library\/items|projects)\/[^/.][^/]*$/.test(rel) || !inside(WS, rel) || !fs.existsSync(path.join(WS, rel, 'model.js'))) throw new Error('can only share a library item or a project');
        if (importing(rel)) throw new Error('it is still importing: share it when that is done');
        const about = sharePlan(WS, rel); if (req.method !== 'POST') return json(res, 200, about);
        return saved(about.name, SHARED, await pack(WS, rel, { version: VERSION, extras: (u.searchParams.get('extras') || '').split(',').filter(k => ['originals', 'notes', 'extra'].includes(k)) }));
      } catch (e) { return json(res, 422, { error: e.message }); }
    }
    if (p.startsWith('/api/shared') && req.method === 'POST') {
      const id = u.searchParams.get('id');
      try {
        if (p === '/api/shared') return json(res, 200, await lookShared(WS, await body(req, 1.5e9)));
        if (p === '/api/shared/cancel') { forget(id); return json(res, 200, { ok: true }); }
        if (p === '/api/shared/open') { const r = putShared(WS, OUT, id); setOpen(r.path); return json(res, 200, r); }
      } catch (e) { return json(res, 422, { error: e.message }); }
    }
    if (p === '/api/context') {   // text for Claude Code; ?consume=1 only returns it once (used by the prompt hook)
      const c = u.searchParams.get('consume') === '1', txt = movedText(c) + importNotes(OUT, c) + napkinText(c) + elementText(c) + contextText(c) + (c ? upgradesText(true) : '');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end(txt);
    }
    if (p === '/api/upgrades') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end(upgradesText(false)); }
    if (p === '/api/cmd') {   // /api/cmd?type=view&key=front  |  /api/cmd?type=tab&name=library
      send(Object.fromEntries(u.searchParams)); return json(res, 200, { sent: Object.fromEntries(u.searchParams), viewers: clients.size });
    }
    if (p === '/api/window') {   // picture of the whole app window, taken by the app's window
      if (!clients.size) return json(res, 503, { error: 'no viewer is open' });
      const file = await askViewer({ type: 'window' });
      return file ? json(res, 200, { file }) : json(res, 504, { error: 'no answer: only the window of the app can take window pictures' });
    }
    if (p === '/api/window-done') { const file = path.join(OUT, 'window.png'); if (req.method === 'POST') fs.writeFileSync(file, await body(req));
      pendingShots.get(u.searchParams.get('id'))?.(file); return json(res, 200, { file }); }
    if (p === '/api/snap' && req.method === 'POST') {
      const file = path.join(OUT, 'screenshot.png'); fs.writeFileSync(file, await body(req));
      pendingShots.get(u.searchParams.get('id'))?.(file); return json(res, 200, { file });
    }
    if (p === '/api/elements') {   // a project's imported files, and which element is selected
      const rel = u.searchParams.get('path') || '', e = readJSON(path.join(OUT, 'element.json')), ok = /^projects\/[^/.][^/]*$/.test(rel) && inside(WS, rel);
      return json(res, 200, { files: ok ? elements(WS, rel) : [], selected: ok && e?.path === rel ? e.item || e.file : null,
        told: !!e && fs.existsSync(path.join(OUT, 'element.seen')) && fs.readFileSync(path.join(OUT, 'element.seen'), 'utf8') === e.at });
    }
    if (p === '/api/element' && req.method === 'POST') {   // { path, item | file, name }: the element the user clicked
      let e = {}; try { e = JSON.parse((await body(req)).toString()) || {}; } catch {}
      const ok = typeof e.path === 'string' && /^projects\/[^/.][^/]*$/.test(e.path) && inside(WS, e.path) && fs.existsSync(path.join(WS, e.path));
      const f = ok && !e.item ? elements(WS, e.path).find(x => x.file === e.file) : null;
      if (!ok || !f && !list().items.some(x => x.id === e.item)) return json(res, 400, { error: 'no such element' });
      const doc = { path: e.path, name: String(e.name || f?.name || e.item), ...(f ? { file: f.file, kind: f.kind } : { item: e.item }), at: new Date().toISOString() };
      const save = () => fs.writeFileSync(path.join(OUT, 'element.json'), JSON.stringify(doc, null, 2)); save();
      if (f?.kind === 'model') try { Object.assign(doc, await measure(path.join(WS, e.path, f.file))); if (readJSON(path.join(OUT, 'element.json'))?.at === doc.at) save(); } catch {}   // the size helps, but is not needed
      return json(res, 200, { ok: true });
    }
    if (p === '/api/element' && req.method === 'DELETE') { fs.rmSync(path.join(OUT, 'element.json'), { force: true }); return json(res, 200, { ok: true }); }
    if (p === '/api/thumb' && req.method === 'POST') {
      const rel = u.searchParams.get('path') || '', abs = inside(WS, rel), file = u.searchParams.get('file');
      if (file) {   // the picture of an imported file
        const e = abs && /^projects\/[^/.][^/]*$/.test(rel) && elements(WS, rel).find(x => x.file === file); if (!e) return json(res, 400, { error: 'bad path' });
        fs.writeFileSync(path.join(abs, path.dirname(file), e.kind === 'plan' ? 'plan-thumb.png' : 'thumb.png'), await body(req)); return json(res, 200, { ok: true });
      }
      if (!abs || !fs.existsSync(path.join(abs, 'model.js'))) return json(res, 400, { error: 'bad path' });
      fs.writeFileSync(path.join(abs, 'thumb.png'), await body(req)); return json(res, 200, { ok: true });
    }
    if (p === '/api/views') {   // the views the user saved for one model: camera positions only, next to its model.js so they move with it
      const rel = u.searchParams.get('path') || '', abs = inside(WS, rel), file = abs && path.join(abs, 'views.json');
      if (!abs || !/^(library\/items|projects)\/[^/.][^/]*$/.test(rel) || !fs.existsSync(path.join(abs, 'model.js'))) return json(res, 400, { error: 'bad path' });
      // a damaged file is said so and never written over
      const have = () => { const l = fs.existsSync(file) ? readJSON(file) : []; return Array.isArray(l) ? l : null; }, damaged = () => json(res, 409, { error: 'views.json in the model folder is damaged: repair it or move it away' });
      if (req.method !== 'POST') { const l = have(); return l ? json(res, 200, l) : damaged(); }
      const xyz = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite), ok = v => v && typeof v.name === 'string' && xyz(v.pos) && xyz(v.target);
      let c; try { c = JSON.parse((await body(req, 65536)).toString()); } catch { c = null; }
      if (!ok(c?.add) && !ok(c?.remove)) return json(res, 400, { error: 'not a view' });
      let l = have(); if (!l) return damaged();   // read after the last wait: two windows can save at the same time
      if (c.add) l.push({ name: c.add.name.slice(0, 60), pos: c.add.pos, target: c.add.target });
      else { const same = JSON.stringify([c.remove.name, c.remove.pos, c.remove.target]), i = l.findIndex(v => JSON.stringify([v.name, v.pos, v.target]) === same); if (i >= 0) l = l.toSpliced(i, 1); }
      fs.writeFileSync(file + '.tmp', JSON.stringify(l, null, 2)); fs.renameSync(file + '.tmp', file); return json(res, 200, l);
    }
    // ---- static files ----
    let file = null;
    if (p === '/' || p === '/index.html') file = path.join(APP, 'viewer', 'index.html');
    else if (p.startsWith('/app/')) file = inside(APP, p.slice(5));
    else if (p.startsWith('/ws/')) file = inside(WS, p.slice(4));
    else if (p.startsWith('/assets/icon/')) file = inside(path.join(ASSETS, 'icon'), p.slice(13));   // the app icon package
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found: ' + p); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { json(res, 500, { error: String(e?.stack || e) }); }
}).listen(PORT, '127.0.0.1', () => console.log(`3D viewer on http://127.0.0.1:${PORT}  (workspace: ${WS})`));
