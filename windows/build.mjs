// Builds the Windows app and its installer into dist/ (the Mac has mac/release.sh). Run in windows/ after `npm ci` here and in app/:
//   node build.mjs         dist/3D-Viewainius-Setup-<version>.exe, and the same as 3D-Viewainius-Setup.exe (the website's download button)
//   node build.mjs --dir   only the unpacked app, dist/win-unpacked (quicker, for a test)
// The installed app holds resources/viewainius/{app, assets, .claude-plugin, claude-plugin, VERSION}: the same layout as the Mac app's Resources.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, Platform, Arch } from 'electron-builder';
import { windowsPlugin } from './plugin/make.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), stage = path.join(here, 'stage', 'viewainius');
const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim(), dirOnly = process.argv.includes('--dir');
fs.rmSync(path.join(here, 'stage'), { recursive: true, force: true });

// Three.js: only what the viewer loads (build/ and the add-ons), as in mac/release.sh
const skip = /^(test|eslint\.config\.mjs|node_modules\/three\/(src|build\/(?!three\.(module|core)\.js$).+|examples\/(?!jsm(\/|$)).+))(\/|$)|(^|\/)\.DS_Store$/;
const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(stage, to), { recursive: true });
fs.cpSync(path.join(root, 'app'), path.join(stage, 'app'), { recursive: true, filter: f => !skip.test(path.relative(path.join(root, 'app'), f).split(path.sep).join('/')) });
execFileSync('npm', ['prune', '--omit=dev', '--silent'], { cwd: path.join(stage, 'app'), stdio: 'inherit', shell: process.platform === 'win32' });   // fixed text, so the shell (npm is a .cmd there) is safe
copy('assets/icon', 'assets/icon'); copy('.claude-plugin', '.claude-plugin'); copy('VERSION', 'VERSION'); copy('LICENSE', 'LICENSE.txt');
windowsPlugin(path.join(root, 'claude-plugin'), path.join(stage, 'claude-plugin'));

const files = await build({ targets: Platform.WINDOWS.createTarget(dirOnly ? 'dir' : 'nsis', Arch.x64), publish: 'never', config: {
  appId: 'com.viewainius.app', productName: '3D Viewainius', extraMetadata: { version }, directories: { output: path.join(root, 'dist') }, npmRebuild: false,
  files: ['main.cjs', 'preload.cjs', 'package.json'], extraResources: [{ from: path.join(here, 'stage'), to: '.', filter: ['**/*'] }],
  win: { icon: path.join(root, 'assets/icon/windows/icon.ico') }, nsis: { oneClick: true, perMachine: false, artifactName: '3D-Viewainius-Setup-${version}.${ext}' } } });
const packed = path.join(root, 'dist', 'win-unpacked', 'resources', 'viewainius');
for (const f of ['app/server.mjs', 'app/node_modules/three/build/three.module.js', 'app/node_modules/occt-import-js/package.json', 'claude-plugin/hooks/tell-app.ps1', 'claude-plugin/mcp/bridge.ps1', 'VERSION'])
  if (!fs.existsSync(path.join(packed, f))) throw new Error(`missing in the built app: ${f}`);
if (!dirOnly) fs.copyFileSync(path.join(root, 'dist', `3D-Viewainius-Setup-${version}.exe`), path.join(root, 'dist', '3D-Viewainius-Setup.exe'));
console.log(files.filter(f => f.endsWith('.exe')).join('\n') || path.join(root, 'dist', 'win-unpacked'));
