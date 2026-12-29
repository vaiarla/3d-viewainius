// Everything the server knows about running on Windows. Same exports as platform-mac.mjs; platform.mjs picks one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

const home = os.homedir(), env = process.env;
const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming'), localData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
const winDir = env.SystemRoot || 'C:\\Windows', sys = path.join(winDir, 'System32');
// Windows' own PowerShell 5, not PowerShell 7: only this one can use the Windows Runtime (PDF and picture reading below)
const POWERSHELL = path.join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** The folder that holds an application's settings and logs. */
export const SETTINGS_HOME = appData;
/** The app's window passes the real place: OneDrive often moves Documents. */
export const DOCUMENTS = env.VIEWAINIUS_DOCUMENTS || path.join(home, 'Documents');
/** Anthropic's installer for Claude Code (the terminal tool), as given at https://code.claude.com/docs/en/setup. Fixed text: nothing from a request goes into it. */
export const CLAUDE_INSTALL = 'irm https://claude.ai/install.ps1 | iex';
/** The file in a GitHub release that installs the app here. */
export const INSTALLER_EXT = '.exe';
/** Homebrew does not exist here: updates always go through the installer. */
export const INSTALLED_APP = null;
const DWG_DIR = path.join(appData, '3D Viewainius', 'tools', 'libredwg');
export const DWG_READER = { install: { kind: 'link', url: 'https://github.com/LibreDWG/libredwg/releases' },
  note: ` On Windows: download the "win64" .zip there and unpack it into ${DWG_DIR}, so that dwg2dxf.exe is in that folder.` };

const BIN_DIRS = [path.join(home, '.local', 'bin'), path.join(localData, 'Microsoft', 'WinGet', 'Links'), DWG_DIR];
/** Full path of a command-line tool, or null. Only real programs (.exe): Node.js cannot start a .cmd file safely. */
export const findTool = name => [...BIN_DIRS, ...String(env.PATH || env.Path || '').split(';').filter(d => path.isAbsolute(d))]
  .map(d => path.join(d, `${name}.exe`)).find(f => fs.existsSync(f)) || null;
/** The newest installed SketchUp, or null. */
export function sketchupApp() {
  const dir = path.join(env.ProgramFiles || 'C:\\Program Files', 'SketchUp');
  try { return fs.readdirSync(dir).filter(n => /^SketchUp 20\d\d$/.test(n)).sort().flatMap(n => [path.join(dir, n, 'SketchUp.exe'), path.join(dir, n, 'SketchUp', 'SketchUp.exe')]).filter(f => fs.existsSync(f)).pop() || null; }
  catch { return null; }
}
const out = (cmd, args, opts = {}) => new Promise(ok => execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 24, ...opts }, (e, so) => ok(e ? '' : String(so))));
export const isRunning = async name => (await out(path.join(sys, 'tasklist.exe'), ['/fi', `imagename eq ${name}.exe`, '/nh', '/fo', 'csv'])).toLowerCase().includes(`"${name.toLowerCase()}.exe"`);
const start = (cmd, args, opts = {}) => { const c = spawn(cmd, args, { detached: true, stdio: 'ignore', ...opts }); c.on('error', e => console.error(`${cmd}: ${e.message}`)); c.unref(); return c; };
/** Start an application with environment variables and arguments. */
export const launchApp = (app, { env: more = {}, args = [] } = {}) => new Promise((ok, no) => { const c = start(app, args, { env: { ...env, ...more } }); c.once('spawn', ok); c.once('error', no); });

// PowerShell gets its input through environment variables, never as part of the script: a file name cannot become a command
const ps = (script, vars = {}, timeout = 60000) => new Promise((ok, no) => execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
  { windowsHide: true, timeout, maxBuffer: 1 << 24, env: { ...env, ...vars } }, (e, so, se) => e ? no(new Error(String(se).trim().split('\n')[0] || e.message)) : ok(String(so))));

/** Running Claude Code sessions. Windows does not tell in which folder a program works, so cwd is null. app and window: the first parent that has a window. */
export async function claudeSessions() {   // the Mac's also takes the sessions the hooks named; here the name claude.exe is enough so far
  const list = JSON.parse(await ps(`[Console]::OutputEncoding=[Text.Encoding]::UTF8
$w=@{}; Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $w[[int]$_.Id]=1 }
ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | ForEach-Object { ,@([int]$_.ProcessId,[int]$_.ParentProcessId,$_.Name,$_.ExecutablePath,[bool]$w[[int]$_.ProcessId],($_.CommandLine -match ' --type=')) })`).catch(() => '[]'));
  return claudeCodeIn(list);
}
/** From [pid, parent, name, file, has a window, is a helper process of a desktop app] of every program: the Claude Code ones. */
export function claudeCodeIn(list) {
  const by = new Map(list.map(([pid, parent, name, file, window]) => [pid, { parent, name, file, window }])), found = [];
  // the Claude desktop app is a claude.exe too: its program is the one that also runs helpers (--type=renderer and the like)
  const desktop = new Set(list.filter(p => p[5]).map(p => p[3]));
  for (const [pid, p] of by) {
    if (!/^claude\.exe$/i.test(p.name) || p.window || desktop.has(p.file)) continue;
    let app = null, window = null;
    for (let q = by.get(p.parent), id = p.parent, i = 0; q && i < 12 && !app; i++) { if (q.window && !/^explorer\.exe$/i.test(q.name)) { app = q.file || q.name; window = id; } id = q.parent; q = by.get(id); }
    found.push({ pid: String(pid), cwd: null, app, window });
  }
  return found;
}
/** Bring an application to the front, by the process id of its window. */
export const activateApp = async (_app, window) => { if (window) await ps(`(New-Object -ComObject WScript.Shell).AppActivate([int]$env:VW_PID) | Out-Null
$w=Add-Type -PassThru -Name Win -Namespace Vw -MemberDefinition '[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);'
$h=(Get-Process -Id $env:VW_PID).MainWindowHandle; if ($w::IsIconic($h)) { $w::ShowWindow($h, 9) | Out-Null }`, { VW_PID: String(window) }).catch(() => {}); };   // 9: restore a minimized window

// Windows' own PDF and picture readers, through the Windows Runtime
const RASTER = `$ErrorActionPreference='Stop'
trap { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message + ' (line ' + $_.InvocationInfo.ScriptLineNumber + ')'); exit 1 }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$m=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$op=($m | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$act=($m | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Await($o,$t) { $k=$op.MakeGenericMethod($t).Invoke($null,@($o)); $k.Wait(); $k.Result }
function Run($o) { $act.Invoke($null,@($o)).Wait() }
$max=[double]$env:VW_MAX
$file=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:VW_SRC)) ([Windows.Storage.StorageFile])
$mem=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
if ($env:VW_SRC -match '\\.pdf$') {
  $pdf=Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
  $page=$pdf.GetPage(0); $o=New-Object Windows.Data.Pdf.PdfPageRenderOptions
  $k=$max/[Math]::Max($page.Size.Width,$page.Size.Height)
  $o.DestinationWidth=[uint32][Math]::Max(1,[Math]::Round($page.Size.Width*$k)); $o.DestinationHeight=[uint32][Math]::Max(1,[Math]::Round($page.Size.Height*$k))
  Run ($page.RenderToStreamAsync($mem,$o))
} else {
  $in=Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $d=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($in)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $b=Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $e=Await ([Windows.Graphics.Imaging.BitmapEncoder]::CreateAsync([Windows.Graphics.Imaging.BitmapEncoder]::PngEncoderId,$mem)) ([Windows.Graphics.Imaging.BitmapEncoder])
  $e.SetSoftwareBitmap($b); $k=$max/[Math]::Max($b.PixelWidth,$b.PixelHeight)
  $e.BitmapTransform.ScaledWidth=[uint32][Math]::Max(1,[Math]::Round($b.PixelWidth*$k)); $e.BitmapTransform.ScaledHeight=[uint32][Math]::Max(1,[Math]::Round($b.PixelHeight*$k))
  $e.BitmapTransform.InterpolationMode=[Windows.Graphics.Imaging.BitmapInterpolationMode]::Fant
  Run ($e.FlushAsync())
}
$mem.Seek(0); $s=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($mem)
$f=[System.IO.File]::Create($env:VW_OUT); $s.CopyTo($f); $f.Close()`;
/** Turn a PDF (its first page) or a picture into a PNG of maxPx on its long side. Vector PDFs stay sharp. */
export async function rasterize(src, dest, maxPx) {
  try { await ps(RASTER, { VW_SRC: path.resolve(src), VW_OUT: path.resolve(dest), VW_MAX: String(maxPx) }, 120000); }
  catch (e) { console.error('rasterize:', e.message); fs.rmSync(dest, { force: true }); }
  if (!fs.existsSync(dest)) throw new Error('could not read this file as a picture');
  return dest;
}

const EXPLORER = path.join(winDir, 'explorer.exe');
/** Open a web page in the user's browser. */
export const openUrl = url => { start(path.join(sys, 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]); };
/** Show a file or folder in the file manager. */
export const reveal = file => { start(EXPLORER, [`/select,"${file}"`], { windowsVerbatimArguments: true }); };   // a Windows path cannot hold a quote
// a terminal window that runs a batch file (kept, so the user can read what ran); Explorer opens it like a double click
function openBatch(file, lines) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, ['@echo off', 'chcp 65001 >nul', ...lines, ''].join('\r\n')); start(EXPLORER, [file]);
}
const batch = s => String(s).replace(/%/g, '%%');   // inside quotes, % is the only character a batch file still reads
/** Open a terminal window in a folder, running a command. supportDir: where the script file goes. args: single lines without double quotes. */
export const openTerminal = (dir, command, supportDir, args = []) => openBatch(path.join(supportDir, 'Open Claude in workspace.cmd'), [`cd /d "${batch(dir)}"`, [command, ...args].map(a => `"${batch(a)}"`).join(' ')]);
/** Open a terminal window that runs Anthropic's own installer, in plain sight. */
export const openClaudeInstaller = supportDir => openBatch(path.join(supportDir, 'Install Claude Code.cmd'), [
  "echo 3D Viewainius: installing Claude Code with Anthropic's installer:", `echo   ${CLAUDE_INSTALL.replace('|', '^|')}`, 'echo.',
  `"${POWERSHELL}" -NoProfile -ExecutionPolicy Bypass -Command "${CLAUDE_INSTALL}"`, 'echo.', 'echo When it says it is installed, go back to 3D Viewainius. To sign in, open a new terminal and type: claude', 'pause']);

/** Folders that must never become the workspace: the home folder, anything above it, a whole disk, and system folders. */
export function isSystemFolder(dir) {
  const has = (outer, inner) => { const r = path.relative(outer, inner); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  return has(dir, home) || path.parse(dir).root === dir || [winDir, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData].some(d => d && has(d, dir));
}
/** True when a path is inside the installed app (windows/build.mjs puts everything in resources\viewainius). */
export const insideAppBundle = p => /[\\/]resources[\\/]viewainius([\\/]|$)/i.test(p);
