// Where things live. The app (code) and the workspace (the user's library and projects) are separate:
//   APP        this folder: server, viewer, importers (inside 3D Viewainius.app when installed)
//   WS         the workspace, chosen in the first-run wizard and saved in CONFIG
// Workspace order: $VIEWAINIUS_WORKSPACE, then the saved choice, then <repo>/workspace when running from the
// source folder (development), then ~/Documents/3D Viewainius.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = path.dirname(fileURLToPath(import.meta.url));
export const ASSETS = path.join(path.dirname(APP), 'assets');   // repo/assets, or Resources/assets in the .app
// A development copy can run beside an installed app: a file `.viewainius-dev` in the source folder holding a port number
// (not committed) gives this copy its own address and its own settings folder. Without it everything is the standard 7733.
const SIDE_PORT = (() => { try { return Number(fs.readFileSync(path.join(path.dirname(APP), '.viewainius-dev'), 'utf8').trim()) || 0; } catch { return 0; } })();
export const PORT = Number(process.env.VIEWER_PORT || SIDE_PORT || 7733);
export const SUPPORT = path.join(os.homedir(), 'Library', 'Application Support', SIDE_PORT ? '3D Viewainius (dev)' : '3D Viewainius');
const CONFIG_FILE = path.join(SUPPORT, 'config.json');
export const DEFAULT_WS = path.join(os.homedir(), 'Documents', '3D Viewainius');
/** The app's version: the VERSION file next to app/ (the repo root, or Contents/Resources in the built app). */
export const VERSION = (() => { try { return fs.readFileSync(path.join(path.dirname(APP), 'VERSION'), 'utf8').trim(); } catch { return 'dev'; } })();
export const DONATE_URL = 'https://buymeacoffee.com/printainius';
/** Where releases are published: the update check reads the newest one, the update button opens the page. */
export const RELEASES_PAGE = 'https://github.com/vaiarla/3d-viewainius/releases';
export const RELEASES_API = process.env.VIEWAINIUS_RELEASES_API || 'https://api.github.com/repos/vaiarla/3d-viewainius/releases/latest';
export const CASK = '3d-viewainius';   // e.g. https://github.com/sponsors/<name>: the setup panel shows a link once this is set
const DEV_WS = path.join(path.dirname(APP), 'workspace');

export function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; } }
export function writeConfig(patch) {
  fs.mkdirSync(SUPPORT, { recursive: true });
  const c = { ...readConfig(), ...patch }; fs.writeFileSync(CONFIG_FILE, JSON.stringify(c, null, 2)); return c;
}
export function workspace() {
  return process.env.VIEWAINIUS_WORKSPACE || readConfig().workspace || (fs.existsSync(path.join(DEV_WS, 'library')) ? DEV_WS : DEFAULT_WS);
}

// a new workspace: folders, the starter library and sample project, and a short README; never touches existing files
export function scaffold(ws) {
  for (const d of ['library/items', 'library/skins', 'projects', '.viewer']) fs.mkdirSync(path.join(ws, d), { recursive: true });
  const starter = path.join(APP, 'starter');
  for (const [from, into] of [['items', 'library/items'], ['projects', 'projects']]) {
    const dir = path.join(starter, from); if (!fs.existsSync(dir)) continue;
    for (const id of fs.readdirSync(dir).filter(n => !n.startsWith('.'))) { const to = path.join(ws, into, id); if (!fs.existsSync(to)) fs.cpSync(path.join(dir, id), to, { recursive: true }); }
  }
  const readme = path.join(ws, 'README.md');
  if (!fs.existsSync(readme)) fs.writeFileSync(readme, `# 3D Viewainius workspace

Your library (\`library/items/\`) and projects (\`projects/\`). The 3D Viewainius app shows them and reloads on every save.
Start Claude Code in this folder (or anywhere: the 3D Viewainius plugin finds this workspace) and ask it to draw something.
`);
  const md = path.join(ws, 'CLAUDE.md');
  if (!fs.existsSync(md)) fs.writeFileSync(md, `# 3D Viewainius workspace

The 3D Viewainius app shows the models in this folder live. Use the 3d-viewainius skill and the viewainius tools
(workspace, open, status, screenshot, marks, import). After every edit: status, then screenshot.
Work only in this folder: never change the app itself (anything inside 3D Viewainius.app).
`);
  return ws;
}
