// Everything that knows it is running on a Mac lives here (and in mac/): where programs are installed,
// how to show a file, how to open a terminal. platform.mjs picks this file or platform-win.mjs; a test keeps their exports equal.
// Everything that is not Windows gets this one (the tests on Linux too). See docs/decisions/001-stack.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const home = os.homedir();
/** The folder that holds an application's settings and logs. */
export const SETTINGS_HOME = path.join(home, 'Library', 'Application Support');
export const DOCUMENTS = path.join(home, 'Documents');
/** Anthropic's installer for Claude Code (the terminal tool), as given at https://code.claude.com/docs/en/setup. Fixed text: nothing from a request goes into it. */
export const CLAUDE_INSTALL = 'curl -fsSL https://claude.ai/install.sh | bash';
/** The file in a GitHub release that installs the app here. */
export const INSTALLER_EXT = '.dmg';
/** The free DWG reader can be installed with one click (Homebrew). */
export const DWG_READER = { install: { kind: 'brew', formula: 'libredwg' }, note: '' };
const BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', path.join(home, '.local/bin'), path.join(home, '.claude/local')];

/** Full path of a command-line tool, or null. The app is started from Finder, so PATH is not to be trusted. */
export const findTool = name => BIN_DIRS.map(d => path.join(d, name)).find(f => fs.existsSync(f)) || null;
/** The newest installed SketchUp, or null. */
export function sketchupApp() {
  try { return fs.readdirSync('/Applications').filter(n => /^SketchUp 20\d\d$/.test(n)).sort().map(n => `/Applications/${n}/SketchUp.app`).filter(f => fs.existsSync(f)).pop() || null; }
  catch { return null; }
}
export const isRunning = name => new Promise(ok => execFile('/usr/bin/pgrep', ['-x', name], e => ok(!e)));
/** Start an application in the background with environment variables and arguments. */
export const launchApp = (app, { env = {}, args = [] } = {}) => new Promise((ok, no) =>
  execFile('/usr/bin/open', ['-g', '-a', app, ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), '--args', ...args], e => e ? no(e) : ok()));
const sh = (cmd, args) => new Promise(ok => execFile(cmd, args, (e, out) => ok(e ? '' : String(out).trim())));
/**
 * The Claude Code processes among all: from two `ps` lists, "pid file-name" and "pid seconds-it-runs command" (elapsed as [[dd-]hh:]mm:ss).
 * Known by the name of the program file or by the command that started it: from 2.1.357 on the file is called after its version (BUG-019).
 * known: [{ pid, at }] that the plugin's hooks named: these count whatever they are called now, as long as the process already
 * ran when it was heard from (at), so not when the system gave the id to another program since.
 */
export function claudeCodeIn(names, commands, known = [], now = Date.now()) {
  const rows = t => t.split('\n').map(l => /^\s*(\d+)\s+(.*?)\s*$/.exec(l)).filter(Boolean), found = new Set(rows(names).filter(r => r[2] === 'claude').map(r => r[1]));
  const heard = new Map(known.map(k => [String(k.pid), k.at]));
  for (const [, pid, rest] of rows(commands)) {
    const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s+(.*)$/.exec(rest); if (!m) continue;
    const started = now - 1000 * (((+(m[1] || 0) * 24 + +(m[2] || 0)) * 60 + +m[3]) * 60 + +m[4]);
    if (path.basename(m[5]) === 'claude' || (heard.has(pid) && started <= heard.get(pid) + 2000)) found.add(pid);   // 2 s: ps counts whole seconds
  }
  return [...found];
}
/** Running Claude Code sessions: the folder each works in (null when the system does not tell) and the terminal application it runs inside. known: see claudeCodeIn(). */
export async function claudeSessions(known = []) {
  // ps, not pgrep: pgrep sees no processes at all from inside a sandbox (checked 2026-12-21), ps lists them
  const [names, commands] = await Promise.all(['pid=,ucomm=', 'pid=,etime=,comm='].map(o => sh('/bin/ps', ['-axo', o]))), pids = claudeCodeIn(names, commands, known), out = [];
  for (const pid of pids) {
    const cwd = (await sh('/usr/sbin/lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'])).split('\n').find(l => l.startsWith('n'))?.slice(1) || '';
    let app = null;   // walk up the parents until one is an application
    for (let p = pid, i = 0; p && p !== '1' && i < 12 && !app; i++) {
      const m = /^(.*?\.app)\/Contents\/MacOS\//.exec(await sh('/bin/ps', ['-o', 'comm=', '-p', p])); if (m) app = m[1];
      p = (await sh('/bin/ps', ['-o', 'ppid=', '-p', p])).trim();
    }
    out.push({ pid, cwd, app });
  }
  return out;
}
/** Bring an application to the front. */
export const activateApp = app => execFile('/usr/bin/open', ['-a', app]);
/** Turn a PDF (its first page) or a picture into a PNG no larger than maxPx on its long side. Vector PDFs stay sharp. */
export const rasterize = (src, out, maxPx) => new Promise((ok, no) =>
  execFile('/usr/bin/sips', ['-s', 'format', 'png', '-Z', String(maxPx), src, '--out', out], e => e || !fs.existsSync(out) ? no(new Error('could not read this file as a picture')) : ok(out)));
/** Open a web page in the user's browser. */
export const openUrl = url => execFile('/usr/bin/open', [url]);
/** Show a file or folder in the file manager. */
export const reveal = file => execFile('/usr/bin/open', ['-R', file]);
/** Open a terminal window that runs a shell script (written to scriptFile, so the user can read what ran). */
function openTerminalScript(scriptFile, body) {
  fs.mkdirSync(path.dirname(scriptFile), { recursive: true });
  fs.writeFileSync(scriptFile, `#!/bin/zsh\n${body}\n`, { mode: 0o755 }); fs.chmodSync(scriptFile, 0o755);
  execFile('/usr/bin/open', [scriptFile]);
}
const shq = s => `'${String(s).replace(/'/g, `'\\''`)}'`;   // one shell word, whatever the text holds ($, backticks, spaces, quotes)
/** Open a terminal window in a folder, running a command. supportDir: where the script file goes. args: single lines without double quotes. */
export const openTerminal = (dir, command, supportDir, args = []) => openTerminalScript(path.join(supportDir, 'Open Claude in workspace.command'), `cd ${shq(dir)} && exec ${[command, ...args].map(shq).join(' ')}`);
/** Open a terminal window that runs Anthropic's own installer, in plain sight. */
export const openClaudeInstaller = supportDir => openTerminalScript(path.join(supportDir, 'Install Claude Code.command'), `echo "3D Viewainius: installing Claude Code with Anthropic's installer:"\necho "  ${CLAUDE_INSTALL}"\necho\n${CLAUDE_INSTALL}\necho\necho "When it says it is installed, go back to 3D Viewainius. To sign in, type: claude"`);
/** Folders that must never become the workspace: the home folder, anything above it, and system folders. */
export function isSystemFolder(dir) {
  const up = path.relative(dir, home);   // '' or 'a/b' when dir is home or contains it
  return up === '' || !up.startsWith('..') || ['/Volumes', '/Users', '/Applications', '/System', '/Library'].includes(dir);
}
/** Where Homebrew installs the app. */
export const INSTALLED_APP = '/Applications/3D Viewainius.app';
/** True when a path is inside an application bundle (which may move, or be a temporary translocated copy). */
export const insideAppBundle = p => p.includes('.app/');
