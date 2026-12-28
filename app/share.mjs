// Sharing: a project or a library item as one file, <name>.vwns, with the library items it uses, and opening such a file.
// It is a zip: viewainius.json (what is in it) and the folders as they stand in a workspace.
// Opening goes in two steps: look() says what is in the file, put() writes it after the user's yes. A model is code that
// runs in the app, and Claude reads its notes, so nothing of a file reaches the workspace or the screen before that.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { zip, unzip } from 'fflate';   // github.com/101arrowz/fflate (MIT)
import { freeId } from './imports.mjs';

export const EXT = '.vwns';
const FORMAT = 1, MAX_FILES = 20000, MAX_BYTES = 1.5e9;
const FOLDER = /^(library\/items|projects)\/[^/.][^/]*$/;
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const code = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const quoted = id => new RegExp(`(['"\`])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
// files that would speak to Claude or to the system by themselves: never packed, never written
const NEVER = /^(\..*|claude(\.local)?\.md|agents\.md|thumbs\.db|desktop\.ini)$/i;

// ---------- what goes in ----------
// every library item a model uses, and what those use: the id in quotes in a model.js that places items (as list() in server.mjs)
export function itemsOf(WS, rel) {
  const home = path.join(WS, 'library/items'), all = fs.existsSync(home) ? fs.readdirSync(home, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name) : [], found = new Set(), todo = [rel];
  while (todo.length) { const at = todo.pop(), src = code(read(path.join(WS, at, 'model.js'))); if (!/\bplace\b/.test(src)) continue;
    for (const id of all) if (`library/items/${id}` !== rel && !found.has(id) && quoted(id).test(src)) { found.add(id); todo.push(`library/items/${id}`); } }
  return [...found].sort();
}
// the files of one folder, each with its sort: 'model' always goes; the user may add 'originals' (dropped CAD files the app made its
// own version of), 'notes' (work logs) and 'extra' (folders model.js does not name: calculations)
export function filesOf(WS, rel) {
  const root = path.join(WS, rel), src = code(read(path.join(root, 'model.js'))), out = [];
  const named = n => new RegExp(`['"\`/}]${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(['"\`/]|$)`).test(src);   // as a path or a text of its own, not as a word in a title
  const sort = r => {
    const p = r.split('/'), last = p.at(-1);
    if (p.length === 1 && /^(model\.js|project\.json|item\.json|views\.json|thumb\.png)$/.test(last)) return 'model';
    if (/\.(md|txt|log)$/i.test(last) && !named(last)) return 'notes';
    if (p[0] === 'imports' && p.length > 2) { if (/^source\.(dwg|dxf|stp|step|skp|pdf)$/i.test(last)) return 'originals'; return named(p[1]) ? 'model' : 'extra'; }
    return named(p[0]) ? 'model' : 'extra';
  };
  const walk = sub => { for (const d of fs.readdirSync(path.join(root, sub), { withFileTypes: true })) { const r = sub ? `${sub}/${d.name}` : d.name; if (NEVER.test(d.name)) continue;
    if (d.isDirectory()) walk(r); else if (d.isFile()) out.push({ rel: `${rel}/${r}`, sort: sort(r), bytes: fs.statSync(path.join(root, r)).size, top: r.split('/')[0] }); } };   // a link is left out: it may lead anywhere on this computer
  walk(''); return out;
}
// for the Share window: the sizes
export function plan(WS, rel) {
  const items = itemsOf(WS, rel), own = filesOf(WS, rel), theirs = items.flatMap(id => filesOf(WS, `library/items/${id}`)), sum = l => l.reduce((n, f) => n + f.bytes, 0), of = k => [...own, ...theirs].filter(f => f.sort === k);
  return { name: nameOf(WS, rel), model: sum(own.filter(f => f.sort === 'model')), items: items.map(id => nameOf(WS, `library/items/${id}`)), itemBytes: sum(theirs.filter(f => f.sort === 'model')),
    ...Object.fromEntries(['originals', 'notes', 'extra'].map(k => [k, { bytes: sum(of(k)), files: of(k).length, names: [...new Set(of(k).map(f => k === 'extra' ? f.top : path.basename(f.rel)))].slice(0, 6) }])) };
}
const nameOf = (WS, rel) => (readJSON(path.join(WS, rel, rel.startsWith('projects/') ? 'project.json' : 'item.json')) || {}).name || path.basename(rel);

export async function pack(WS, rel, { version, extras = [] } = {}) {
  if (!FOLDER.test(rel) || !fs.existsSync(path.join(WS, rel, 'model.js'))) throw new Error('can only share a library item or a project');
  const items = itemsOf(WS, rel), want = new Set(['model', ...extras]), files = {};
  const list = [rel, ...items.map(id => `library/items/${id}`)].flatMap(r => filesOf(WS, r)).filter(f => want.has(f.sort));
  if (list.reduce((n, f) => n + f.bytes, 0) > MAX_BYTES || list.length > MAX_FILES) throw new Error('this is too much for one file (1.5 GB): leave out the extra files');
  files['viewainius.json'] = Buffer.from(JSON.stringify({ format: FORMAT, app: version, name: nameOf(WS, rel), main: rel, items }, null, 2));
  for (const f of list) files[f.rel] = [fs.readFileSync(path.join(WS, f.rel)), { level: /\.(png|jpe?g|webp|glb|pdf)$/i.test(f.rel) ? 0 : 6 }];
  return new Promise((ok, no) => zip(files, { level: 6 }, (e, d) => e ? no(e) : ok(Buffer.from(d.buffer, d.byteOffset, d.length))));
}

// a file in the user's Downloads folder, never over another one
export function saveTo(folder, name, ext, data) {
  const base = String(name).replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'model';
  fs.mkdirSync(folder, { recursive: true });
  for (let n = 1; ; n++) { const file = path.join(folder, `${base}${n > 1 ? ` ${n}` : ''}${ext}`); try { fs.writeFileSync(file, data, { flag: 'wx' }); return file; } catch (e) { if (e.code !== 'EEXIST') throw e; } }
}

// ---------- opening ----------
const safe = p => p.split('/').every(s => s && s !== '..' && !NEVER.test(s) && !/[<>:"\\|?*\p{Cc}]/u.test(s) && !/[. ]$/.test(s) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s));
export async function unpack(buf) {
  let count = 0, bytes = 0, over = false;
  const raw = await new Promise((ok, no) => unzip(buf, { filter: f => { if (f.name.endsWith('/')) return false; count++; bytes += f.originalSize; if (count > MAX_FILES || bytes > MAX_BYTES) over = true; return !over; } }, (e, d) => e ? no(new Error('this file is damaged, or it is not a shared model')) : ok(d)));
  if (over) throw new Error('this file holds more than the app opens at once (1.5 GB)');
  let about; try { about = JSON.parse(Buffer.from(raw['viewainius.json']).toString('utf8')); } catch { throw new Error('this file is not a shared model of 3D Viewainius'); }
  if (!(about.format <= FORMAT)) throw new Error('this file was made with a newer version of the app: update 3D Viewainius first');
  const { main, items } = about;
  if (typeof main !== 'string' || !FOLDER.test(main) || !safe(main) || !Array.isArray(items) || !items.every(id => typeof id === 'string' && safe(id) && FOLDER.test(`library/items/${id}`))) throw new Error('this file is damaged: its list of contents makes no sense');
  const homes = [main, ...items.map(id => `library/items/${id}`)], files = new Map(homes.map(h => [h, {}]));
  for (const [name, data] of Object.entries(raw)) { const home = homes.find(h => name.startsWith(h + '/')); if (home && safe(name)) files.get(home)[name.slice(home.length + 1)] = Buffer.from(data.buffer, data.byteOffset, data.length); }   // anything else in the zip is not written
  for (const h of homes) if (!files.get(h)['model.js']) throw new Error(`this file is damaged: ${path.basename(h)} has no model`);
  return { name: String(about.name || path.basename(main)).slice(0, 120), main, items: [...new Set(items)], files };
}
// is this library item here already, just the same? Its picture and extra files do not count: only what the model shows
function same(WS, id, files) {
  const dir = path.join(WS, 'library/items', id), mine = filesOf(WS, `library/items/${id}`).filter(f => f.sort === 'model').map(f => f.rel.split('/').slice(3).join('/')).filter(f => !/^(thumb\.png|views\.json|item\.json)$/.test(f));
  return mine.every(f => files[f] && fs.readFileSync(path.join(dir, f)).equals(files[f]));
}
const states = (WS, p) => p.items.map(id => ({ id, state: !fs.existsSync(path.join(WS, 'library/items', id)) ? 'new' : same(WS, id, p.files.get(`library/items/${id}`)) ? 'same' : 'other' }));

let waiting = null;   // the one file the user is asked about
export async function look(WS, buf) {
  const p = await unpack(buf); waiting = { id: randomUUID(), p };
  return { id: waiting.id, name: p.name, kind: p.main.startsWith('projects/') ? 'project' : 'item', bytes: buf.length, items: states(WS, p) };
}
export function forget(id) { if (waiting?.id === id) waiting = null; }
// writes it. An item with a taken name and other contents gets a new name, also inside the models that came along; nothing of the user's changes
export function put(WS, OUT, id) {
  if (waiting?.id !== id) throw new Error('drop the file again');
  const { p } = waiting; waiting = null;
  const names = new Map(), skip = new Set(), taken = new Set();
  const free = (home, base) => { let n = freeId(path.join(WS, home), base); for (let k = 2; taken.has(`${home}/${n}`) || fs.existsSync(path.join(WS, home, n)); k++) n = `${base}-${k}`; taken.add(`${home}/${n}`); return n; };
  for (const { id, state } of states(WS, p)) { if (state === 'same') skip.add(id); else names.set(id, free('library/items', id)); }
  const kind = path.dirname(p.main), mainId = free(kind, path.basename(p.main)), moves = [], made = [], stage = path.join(OUT, `incoming-${randomUUID()}`);
  try {
    for (const [home, files] of p.files) {
      const old = path.basename(home), isMain = home === p.main; if (!isMain && skip.has(old)) continue;
      const now = isMain ? mainId : names.get(old), dir = path.join(stage, String(moves.length));
      for (const [f, data] of Object.entries(files)) {
        let out = data;
        if (f === 'model.js') { let s = data.toString('utf8'); for (const [a, b] of names) if (a !== b) s = s.replace(quoted(a), (_, q) => q + b + q); out = s; }
        if (f === 'item.json' && now !== old) { try { out = JSON.stringify({ ...JSON.parse(data.toString('utf8')), id: now }, null, 2) + '\n'; } catch { /* as it came */ } }
        const file = path.join(dir, f); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, out);
      }
      moves.push([dir, path.join(WS, path.dirname(home), now)]);
    }
    for (const [from, to] of moves.reverse()) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); made.push(to); }   // the items first, then the model that places them
  } catch (e) { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); throw e; }   // only what was just written here
  finally { fs.rmSync(stage, { recursive: true, force: true }); }
  return { path: `${kind}/${mainId}`, added: [...names.values()], kept: [...skip] };
}
