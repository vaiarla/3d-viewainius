// The app's window on Windows (the Mac has mac/main.swift). It starts the local server, shows the viewer, and does the
// few things a web page cannot: choose a folder, and take a picture of the whole window.
const { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'viewainius') : path.dirname(__dirname);   // holds app/, assets/, VERSION
const sidePort = () => { try { return Number(fs.readFileSync(path.join(ROOT, '.viewainius-dev'), 'utf8').trim()) || 0; } catch { return 0; } };
const PORT = Number(process.env.VIEWER_PORT || sidePort() || 7733), URL_ = `http://127.0.0.1:${PORT}/`;
let win = null, server = null;

const serverUp = () => fetch(`${URL_}api/list`, { signal: AbortSignal.timeout(500) }).then(r => r.ok, () => false);
// start the server once; if one is already running, use it
async function startServer() {
  if (await serverUp() || (server && server.exitCode === null)) return;
  const dir = app.getPath('userData'); fs.mkdirSync(dir, { recursive: true });
  const log = fs.openSync(path.join(dir, 'server.log'), 'a');
  // Electron contains Node.js: with this variable its own program runs the server
  server = spawn(process.execPath, [path.join(ROOT, 'app', 'server.mjs')], { cwd: path.join(ROOT, 'app'), stdio: ['ignore', log, log], windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', VIEWAINIUS_DOCUMENTS: app.getPath('documents') } });
  server.on('error', e => fs.appendFileSync(path.join(dir, 'server.log'), `could not start: ${e.message}\n`)); fs.closeSync(log);
}
async function startAndLoad() {
  await startServer();
  for (let i = 0; i < 300 && !await serverUp(); i++) await new Promise(r => setTimeout(r, 100));
  if (win) win.loadURL(URL_).catch(() => setTimeout(startAndLoad, 1000));
}
const ours = url => { try { return new URL(url).origin === new URL(URL_).origin; } catch { return false; } };
const outside = url => { if (/^https?:/.test(url)) shell.openExternal(url); };

function open() {
  win = new BrowserWindow({ width: 1280, height: 820, title: '3D Viewainius', autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#1E140D' : '#F6EBD3',
    icon: path.join(ROOT, 'assets', 'icon', 'windows', 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.on('closed', () => { win = null; });
  // links to other sites (e.g. a datasheet) open in the browser
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  startAndLoad();
}
ipcMain.on('native', async (e, msg) => {
  if (!win || e.sender !== win.webContents || !ours(e.senderFrame?.url) || !msg) return;
  if (msg.cmd === 'chooseFolder') {
    const r = await dialog.showOpenDialog(win, { title: 'Pick or create the folder for your library and projects', buttonLabel: 'Use as workspace', properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled && r.filePaths[0]) win.webContents.send('folder', r.filePaths[0]);
  }
  if (msg.cmd === 'snapshot' && typeof msg.id === 'string') {   // the server saves it in the workspace's .viewer folder
    const hidden = win.isMinimized();   // a minimized window has no picture: show it for a moment, without taking the keyboard
    if (hidden) { win.showInactive(); await new Promise(r => setTimeout(r, 500)); }
    const png = await win.webContents.capturePage().then(i => i.toPNG(), () => Buffer.alloc(0));
    if (hidden) win.minimize();
    if (!png.length) return;   // the server answers with an error when no picture comes
    fetch(`${URL_}api/window-done?id=${encodeURIComponent(msg.id)}`, { method: 'POST', body: png }).catch(() => {});
  }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(open);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => server?.kill());
}
