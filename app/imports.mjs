// Drag-and-drop imports and the plugins that read closed CAD formats.
// The server calls these; heavy converters run as child processes so the server stays light.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { APP } from './paths.mjs';
import { imageSize } from 'image-size';
import { modelCode, itemMeta, writeNew } from './importers/scaffold.mjs';
import { findTool, sketchupApp, isRunning, launchApp, rasterize, DWG_READER } from './platform.mjs';

const has = fs.existsSync;

// ---------- plugins: what each one reads, its licence, and how it is installed ----------
const PLUGINS = [
  { id: 'libredwg', name: 'LibreDWG', reads: 'DWG drawings (AutoCAD). Converts them to DXF, which the app reads itself.',
    licence: 'GPL-3.0 (free, open source)', terms: 'https://www.gnu.org/licenses/gpl-3.0.html', home: 'https://www.gnu.org/software/libredwg/',
    note: 'Reads AutoCAD 2018+ files mostly well; some newer drawing features are skipped. If a drawing fails to open: convert it to DXF with the free ODA File Converter (opendesign.com) and drop the DXF, or print it to PDF and drop the PDF. A PDF keeps the picture but not the scale or the layers.' + DWG_READER.note,
    detect: () => findTool('dwg2dxf'), install: DWG_READER.install },
  { id: 'sketchup', name: 'SketchUp (desktop app)', reads: 'SKP models: the pre-flight report (faces, parts, hidden objects, sizes).',
    licence: 'Trimble licence (paid; 7-day trial)', terms: 'https://www.trimble.com/en/legal/offering-terms/terms', home: 'https://www.sketchup.com/en/download/all',
    note: 'The app opens a copy of the file in SketchUp, reads it, and quits SketchUp. "Installed" means the app is on this computer: whether its licence or trial is still active only shows when SketchUp opens. No SketchUp? Ask whoever made the model for a GLB or STEP export: the app reads both without any plugin.',
    detect: sketchupApp, install: { kind: 'link', url: 'https://www.sketchup.com/en/download/all' } },
];
export function pluginList() {
  return PLUGINS.map(({ detect, install, ...p }) => ({ ...p, installed: detect(), how: install.kind, url: install.url, brew: install.kind === 'brew' ? !!findTool('brew') : undefined }));
}
// one-click install for plugins Homebrew can install; the user has read the terms in the panel
export function installPlugin(id, send) {
  const p = PLUGINS.find(p => p.id === id);
  if (!p || p.install.kind !== 'brew') throw new Error('this plugin is installed from its own website');
  const brew = findTool('brew'); if (!brew) throw new Error('Homebrew is not installed: see https://brew.sh');
  return new Promise((ok, no) => {
    const c = spawn(brew, ['install', p.install.formula], { env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1' } });
    const line = d => String(d).split('\n').filter(Boolean).forEach(l => send({ type: 'plugin', id, line: l }));
    c.stdout.on('data', line); c.stderr.on('data', line);
    c.on('close', code => { send({ type: 'plugin', id, done: true, ok: code === 0 }); code === 0 ? ok() : no(new Error(`brew exited with ${code}`)); });
  });
}

// ---------- imports ----------
const KIND = { '.dwg': 'plan', '.dxf': 'plan', '.skp': 'skp', '.stp': 'step', '.step': 'step', '.glb': 'glb', '.png': 'picture', '.jpg': 'picture', '.jpeg': 'picture', '.webp': 'picture', '.pdf': 'picture' };
const PICTURE_MAX_PX = 4096;       // larger pictures are scaled down for the 3D view; the original is kept
const PICTURE_ASSUMED_WIDTH_M = 10;  // a picture carries no scale: shown this wide until the user gives a real size
const ACCEPTS = Object.keys(KIND);
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'import';
const run = (cmd, args, opts = {}) => new Promise((ok, no) => {
  const c = spawn(cmd, args, { windowsHide: true, ...opts }); let out = '', err = '';
  c.stdout.on('data', d => out += d); c.stderr.on('data', d => err += d);
  c.on('close', code => code === 0 ? ok(out) : no(new Error((err || out).trim().split('\n').slice(-3).join(' ') || `exit ${code}`)));
});

const PLAN_MODEL = (rel, title) => `// ${title}: started from a dropped 2D plan, shown flat on the ground. Place library items on it with place().
export default async function build({ underlay, view, info }) {
  const plan = await underlay('${rel}');
  const [w, d] = plan.userData.meta.size_m;
  view('top', 'Top', [w / 2, Math.max(w, d) * 1.9, -d / 2 + 0.01], [w / 2, 0, -d / 2]);
  view('iso', 'Angle', [w * 1.1, Math.max(w, d) * 0.6, d * 0.35], [w / 2, 0, -d / 2]);
  info({ title: ${JSON.stringify(title)}, stats: [[\`\${w} × \${d} m\`, 'Plan extents']] });
}
`;

// ---------- a new, empty project (the + tile): waits for dropped files or for Claude ----------
const EMPTY_MARK = '// Empty project: drop a plan, a picture or a PDF on the window, or tell Claude what to build.';
const EMPTY_MODEL = `${EMPTY_MARK}\nexport default async function build({ info }) {\n  info({ title: 'New project', notes: ['Empty. Drop a plan, a picture or a PDF on the window, or tell Claude what to build.'] });\n}\n`;
const untouched = file => has(file) && fs.readFileSync(file, 'utf8').startsWith(EMPTY_MARK);
export function freeId(home, base) { let id = base, n = 2; while (has(path.join(home, id))) id = `${base}-${n++}`; return id; }   // a folder name nothing uses yet
export function newProject(WS) {
  const id = freeId(path.join(WS, 'projects'), 'new-project'), n = +(id.match(/\d+$/)?.[0] || 1) + 1;
  const dir = path.join(WS, 'projects', id); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'model.js'), EMPTY_MODEL);
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: n > 2 ? `New project ${n - 1}` : 'New project', category: 'project', notes: [`Started empty ${new Date().toISOString().slice(0, 10)}.`] }, null, 2));
  return `projects/${id}`;
}

// buf: the dropped file. to: where the user dropped it (the open tab):
//   'preview'  into the project the preview shows (target); a new project when it shows none
//   'library'  a new library item (models only)      'projects'  always a new project
// Without `to` (Claude's import tool): as 'preview', but STEP becomes a library item.
export const measure = async glb => JSON.parse(await run(process.execPath, [path.join(APP, 'importers/measure-glb.mjs'), glb]));   // { size, offset } in metres
// the imported files a project can load, one entry per file. Whether model.js really loads one is known only after a build (stage.report().loaded)
export function elements(WS, dir) {
  const home = path.join(WS, dir, 'imports'), age = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }; if (!has(home)) return [];
  return fs.readdirSync(home).sort().flatMap(d => ['model.glb', 'source.glb', 'underlay.json'].filter(f => has(path.join(home, d, f))).map(f => {
    const plan = f === 'underlay.json', thumb = path.join(home, d, plan ? 'plan-thumb.png' : 'thumb.png');
    return { name: d, kind: plan ? 'plan' : 'model', version: age(path.join(home, d, f)), file: `imports/${d}/${f}`, thumb: age(thumb) > age(path.join(home, d, f)) ? `imports/${d}/${path.basename(thumb)}?t=${age(thumb) | 0}` : null };
  }));
}

const busy = [];   // folders an import is still writing into: they must not move
export const importing = dir => busy.includes(dir);
export async function importFile(o) {
  let held = null;
  try { return await importInto({ ...o, hold: dir => { held = dir; busy.push(dir); } }); } finally { if (held) busy.splice(busy.indexOf(held), 1); }
}
async function importInto({ WS, OUT, buf, name, target, to, send, hold }) {
  const env = { ...process.env, VIEWAINIUS_WORKSPACE: WS };
  const ext = path.extname(name).toLowerCase(), kind = KIND[ext];
  if (ext === '.vwns') throw new Error('a shared model is opened by the user: ask them to drop it on the app window, where the app asks first');
  if (!kind) throw new Error(`can't import ${ext || 'this file'} yet: drop ${ACCEPTS.join(' ')}`);
  const base = slug(path.basename(name, ext));
  const say = (stage, extra = {}) => send({ type: 'import', name, stage, ...extra });

  const title = path.basename(name, ext), library = to === 'library' || (!to && kind === 'step');
  if (to && !['preview', 'library', 'projects'].includes(to)) throw new Error(`unknown destination: ${to}`);
  if (library && (kind === 'plan' || kind === 'picture')) throw new Error(`${name} is a plan, not a library item. Drop it on Projects to start a project, or on Preview to put it under the open one.`);
  if (kind === 'glb' && buf.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error(`${name} is not a GLB file (a browser may have saved a web page instead)`);

  let dir = !library && to !== 'projects' && /^projects\/[^/.][^/]*$/.test(target || '') && has(path.join(WS, target, 'model.js')) ? target : null, created = false;   // only a project folder directly under projects/
  if (!dir) { const home = library ? 'library/items' : 'projects'; dir = `${home}/${freeId(path.join(WS, home), base)}`; created = true; }
  hold(dir);
  // a second model of the same name gets its own folder: the first may be placed already. A plan or SKP replaces its older version.
  const sub = kind === 'glb' || kind === 'step' ? freeId(path.join(WS, dir, 'imports'), base) : base;
  const idir = path.join(WS, dir, 'imports', sub); fs.mkdirSync(idir, { recursive: true });
  const src = path.join(idir, `source${ext}`); fs.writeFileSync(src, buf);
  const rel = `imports/${sub}`;
  const undo = () => { if (created) fs.rmSync(path.join(WS, dir), { recursive: true, force: true }); };   // no half-made folder (we just created it)
  const starter = (code, size) => {   // a new folder always gets model.js and its json, so its card opens
    fs.writeFileSync(path.join(WS, dir, 'model.js'), code);
    if (library) writeNew(path.join(WS, dir), 'item.json', itemMeta({ id: path.basename(dir), name: title, kind, from: name, size }));
    else fs.writeFileSync(path.join(WS, dir, 'project.json'), JSON.stringify({ name: title, category: 'project', notes: [`Started from ${name} (dropped ${new Date().toISOString().slice(0, 10)}).`] }, null, 2));
  };
  // nothing of the user's in model.js yet: the dropped file may become the starting model. Asked again after every wait: Claude may have written it meanwhile
  const isFresh = () => { const f = path.join(WS, dir, 'model.js'); return !has(f) || untouched(f); };
  let fresh = isFresh();
  const what = library ? 'library item' : 'project';
  // a newer version of a plan the model already loads (a line that is commented out does not count). Asked after the conversion, like isFresh
  const loadsPlan = () => !fresh && fs.readFileSync(path.join(WS, dir, 'model.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').includes(`${rel}/underlay.json`);

  if (kind === 'glb' || kind === 'step') {
    let file = `${rel}/source.glb`, size = null, offset = null, check = '';
    if (kind === 'step') {
      say('converting STEP'); file = `${rel}/model.glb`;
      try {
        await run(process.execPath, [path.join(APP, 'importers/step.mjs'), src, base, '--out', idir], { env });
        size = Object.values(JSON.parse(fs.readFileSync(path.join(idir, 'import-report.json'), 'utf8')).size_mm).map(v => v / 1000);   // the report, not the output: libraries print there too
      } catch (e) { fs.rmSync(idir, { recursive: true, force: true }); undo(); throw e; }
      check = ' Check its size and up axis against the datasheet (STEP up axis varies by supplier).';
    } else try { ({ size, offset } = await measure(src)); }
    catch { check = ' Its size could not be measured: check it, and where its origin is.'; }   // the viewer may still load it
    fresh = isFresh(); if (fresh) starter(modelCode({ from: name, rel: file, size, offset }), size);
    return note(OUT, { name, kind, path: dir, created, shown: fresh, file: `${dir}/${file}`,
      summary: (fresh ? `${what} ${dir} shows it` : `saved in ${dir}; not placed yet: add \`const g = await loadGLB('${file}')\` to ${dir}/model.js and set g.position` + (offset ? ` (g.position.set(${offset.map(v => +v.toFixed(4)).join(', ')}) puts the centre of its front bottom edge at 0, 0, 0)` : ''))
        + (size ? `. Size ${size.map(v => +v.toFixed(3)).join(' × ')} m (width × height × depth).` : '.') + check });
  }
  if (fresh && kind === 'skp') starter(`// ${title}: started from a dropped SketchUp file. Its report (${rel}/sketchup-report.json) has the sizes: redraw from it.\nexport default async function build({ kit, layer }) {\n  const g = layer('main', 'Model');\n  kit.bb(-0.5, 0, -1, 0.5, 0.05, 0, kit.M('#cfcac2'), g);   // placeholder slab until it is redrawn\n}\n`);

  if (kind === 'plan') {
    say(ext === '.dwg' ? 'converting DWG (LibreDWG)' : 'reading DXF');
    try { await run(process.execPath, ['--max-old-space-size=8192', path.join(APP, 'importers/dxf.mjs'), src, idir], { env }); }
    catch (e) { undo(); throw e; }
    const m = JSON.parse(fs.readFileSync(path.join(idir, 'underlay.json'), 'utf8'));
    fresh = isFresh(); if (fresh) starter(PLAN_MODEL(`${rel}/underlay.json`, title));
    const shown = m.layers.filter(l => l.visible);
    return note(OUT, { name, kind, path: dir, created, placed: loadsPlan(), shown: fresh, file: `${dir}/${rel}/underlay.json`,
      summary: `2D plan ${m.size_m.join(' × ')} m (units ${m.units}), ${m.segments} line segments, ${shown.length} of ${m.layers.length} layers shown, ${m.texts.length} texts`
        + (fresh ? `; project ${dir} already shows it` : loadsPlan() ? '; it replaced the earlier version that model.js already loads' : `; not placed yet: add \`await underlay('${rel}/underlay.json', { at: [x, 0, z], rot })\` to ${dir}/model.js`)
        + `. Main layers: ${shown.slice(0, 8).map(l => `${l.name} (${l.segments})`).join(', ')}.` + (m.warnings.length ? ` Warnings: ${m.warnings.join('; ')}` : '') });
  }
  if (kind === 'picture') {   // a scan, photo, screenshot or PDF of a plan: shown flat on the ground like a drawn plan, at an assumed size
    const pdf = ext === '.pdf'; let image = `source${ext}`;
    let px; try { px = pdf ? null : imageSize(buf); } catch { px = null; }
    if (!pdf && !px) { undo(); throw new Error('this picture could not be read'); }
    if (pdf || Math.max(px.width, px.height) > PICTURE_MAX_PX) {
      say(pdf ? 'turning the PDF into a picture' : 'scaling the picture down'); image = pdf ? 'page-1.png' : 'picture.png';
      try { await rasterize(src, path.join(idir, image), PICTURE_MAX_PX); px = imageSize(fs.readFileSync(path.join(idir, image))); }
      catch (e) { undo(); throw e; }
    }
    const size_m = [PICTURE_ASSUMED_WIDTH_M, +(PICTURE_ASSUMED_WIDTH_M * px.height / px.width).toFixed(3)];
    fs.writeFileSync(path.join(idir, 'underlay.json'), JSON.stringify({ kind: 'picture', source: name, image, px: [px.width, px.height], size_m, scale: 'assumed', layers: [], texts: [], warnings: [] }, null, 2));
    fresh = isFresh(); if (fresh) starter(PLAN_MODEL(`${rel}/underlay.json`, title));
    return note(OUT, { name, kind: pdf ? 'pdf' : 'picture', path: dir, created, placed: loadsPlan(), shown: fresh, file: `${dir}/${rel}/underlay.json`,
      summary: `${pdf ? 'PDF (first page only, as a picture)' : 'picture'} ${px.width} × ${px.height} px: read ${dir}/${rel}/${pdf ? 'source.pdf' : image} to see what it shows`
        + (fresh ? `; project ${dir} already shows it flat on the ground` : loadsPlan() ? '; it replaced the earlier version that model.js already loads' : `; not placed yet: add \`await underlay('${rel}/underlay.json', { at: [x, 0, z], rot, width })\` to ${dir}/model.js`)
        + `. It has no scale: it is shown ${PICTURE_ASSUMED_WIDTH_M} m wide as a guess. Do not build on that guess. Find a dimension written on it (use the longest, check with a second). If there is none, tell the user the drawing has no dimensions and ask whether they know one or can measure one (a wall, a window, a door), and to mark it with D any way they like. Read the mark for what they mean (an arrow at a wall means that wall, corner to corner); if they gave no number, ask for it. Then set underlay's { width } in metres (current width x real length / the same length at the current scale). Steps: the skill's "A plan with no scale".` });
  }
  if (kind === 'skp') {
    say('SketchUp pre-flight report');
    const report = path.join(idir, 'sketchup-report.json');
    if (!sketchupApp()) return note(OUT, { name, kind, path: dir, created, shown: fresh, summary: `SketchUp file saved to ${dir}/${rel}/source.skp; no report: SketchUp is not installed (Plugins)` });
    try { await skpReport(src, report, say); } catch (e) { return note(OUT, { name, kind, path: dir, created, shown: fresh, summary: `SketchUp file saved; report failed: ${e.message}` }); }
    const r = has(report) ? JSON.parse(fs.readFileSync(report, 'utf8')) : null;
    return note(OUT, { name, kind, path: dir, created, shown: fresh, file: `${dir}/${rel}/sketchup-report.json`,
      summary: r?.ok ? `SketchUp model ${r.bounds_m.join(' × ')} m, ${r.totals.faces_drawn} faces, ${r.totals.instances} parts, units ${r.units.length_unit}. Report: ${dir}/${rel}/sketchup-report.json (use it for sizes; redraw natively)` : `SketchUp report failed: ${r?.error || 'no report (SketchUp may be waiting on a window)'}` });
  }
}

// SketchUp pre-flight: open a copy in SketchUp with the read-only Ruby script, wait for the report, SketchUp quits itself
export async function skpReport(src, out, say = () => {}) {
  const app = sketchupApp(); if (!app) throw new Error('SketchUp is not installed (Plugins)');
  if (await isRunning('SketchUp')) throw new Error('SketchUp is open: save your work and quit it first');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-skp-')), copy = path.join(tmp, 'model.skp'); fs.copyFileSync(src, copy);
  fs.rmSync(out, { force: true });
  await launchApp(app, { env: { VIEWAINIUS_SKP: copy, VIEWAINIUS_OUT: out }, args: ['-RubyStartup', path.join(APP, 'importers/skp_preflight.rb')] });
  // SketchUp runs the script only once past its welcome window: say so if it has not started after 40 s
  const log = path.join(os.homedir(), '.viewainius-skp.log'), size0 = has(log) ? fs.statSync(log).size : 0;
  for (let i = 0; i < 120 && !has(out); i++) {
    await new Promise(r => setTimeout(r, 5000));
    if (i === 8 && (has(log) ? fs.statSync(log).size : 0) === size0) say('SketchUp is waiting: in its welcome window pick any template (e.g. Simple Meters), the check then runs by itself');
  }
  fs.promises.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 }).catch(() => {});   // on Windows SketchUp may still hold the copy: that is no failed report
  if (!has(out)) throw new Error('no report after 10 minutes: SketchUp may be waiting on a window (welcome, sign-in, licence)');
}

// what was dropped since Claude last looked; the prompt hook passes it on once
function note(OUT, n) {
  const f = path.join(OUT, 'imports.json'), all = has(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
  all.push({ ...n, at: new Date().toISOString(), seen: false }); fs.writeFileSync(f, JSON.stringify(all.slice(-50), null, 2)); return n;
}
export function importNotes(OUT, consume) {
  const f = path.join(OUT, 'imports.json'); if (!has(f)) return '';
  const all = JSON.parse(fs.readFileSync(f, 'utf8')), fresh = all.filter(n => !n.seen); if (!fresh.length) return '';
  if (consume) { all.forEach(n => n.seen = true); fs.writeFileSync(f, JSON.stringify(all, null, 2)); }
  return [`[3D Viewainius] The user dropped files into the app (paths are inside the workspace ${path.dirname(OUT)}):`, ...fresh.map(n => ` - ${n.name} -> ${n.path}: ${n.summary}`)].join('\n') + '\n';
}
