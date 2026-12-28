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
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const quoted = id => new RegExp(`(['"\`])${esc(id)}\\1`);
// files that would speak to Claude or to the system by themselves: never packed, never written
const NEVER = /^(\..*|claude(\.local)?\.md|agents\.md|thumbs\.db|desktop\.ini)$/i;

// ---------- what goes in ----------
// Paths that model.js puts together: 'data/' + name + '.bin', `air/${k}.json`. Each gives its fixed start and end. It does not
// pair up quotes, so an apostrophe in a text further up does no harm
const joined = src => [...src.matchAll(/['"`](?:\.\/)?([\w@.()-][\w@.() -]*\/[^'"`$\n\\]*)(?=(['"`])(\s*\+(?:\s*[\w.$[\]()]+\s*\+\s*['"`]([\w.-]*)['"`])?)?|\$\{[^}`]*\}(?:([\w.-]*)`)?)/g)]
  .filter(m => !m[2] || m[3] || m[1].endsWith('/')).map(m => ({ start: m[1], end: m[4] || m[5] || '' }));
// An item that came with a shared model under a name the user already had gets a new one. model.js stays as it came, but for one
// line at its end that place() follows (stage.js): old name -> name here
const RENAMED = /\n*\/\/ Library items that got another name in this workspace[^\n]*\nexport const sharedItems = (\{[^\n]*\});\n?/;
const renamed = src => { try { return JSON.parse(RENAMED.exec(src)?.[1] || '{}'); } catch { return {}; } };
function rename(src, names) {
  const was = renamed(src), map = { ...names }; for (const [a, b] of Object.entries(was)) map[a] = names[b] ?? b;
  return Object.keys(map).length ? `${src.replace(RENAMED, '\n').trimEnd()}\n\n// Library items that got another name in this workspace: place() follows this line\nexport const sharedItems = ${JSON.stringify(map)};\n` : src;
}
// which of these library items a model.js places: the id in quotes, or an id that begins as the text in place('chair-' + kind)
function placed(raw, ids) {
  const map = renamed(raw), src = code(raw.replace(RENAMED, '\n')); if (!/\bplace\b/.test(src)) return [];
  const begin = [...src.matchAll(/\bplace\s*\(\s*(?:(['"])([^'"\n]+)\1\s*\+|`([^`$\n]+)\$\{)/g)].map(m => m[2] || m[3]);
  const says = id => quoted(id).test(src) || begin.some(b => id.startsWith(b)), to = new Set(Object.values(map));
  return ids.filter(id => to.has(id) || (!Object.hasOwn(map, id) && says(id)));
}
// every library item a model uses, and what those use
export function itemsOf(WS, rel) {
  const home = path.join(WS, 'library/items'), all = fs.existsSync(home) ? fs.readdirSync(home, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name) : [], found = new Set(), todo = [rel];
  while (todo.length) for (const id of placed(read(path.join(WS, todo.pop(), 'model.js')), all)) if (`library/items/${id}` !== rel && !found.has(id)) { found.add(id); todo.push(`library/items/${id}`); }
  return [...found].sort();
}
// the sort of each file in a folder: 'model' always goes; the user may add 'originals' (dropped CAD files the app made its own
// version of), 'notes' (work logs) and 'extra' (what model.js does not load: calculations, scripts). In doubt it is not 'model':
// the user sees it in the list, nothing goes along unseen. 'never': reports of an import, with folder names of this computer
function sorter(raw) {
  const src = code(raw), paths = joined(src), named = n => new RegExp(`['"\`/}]${esc(n)}(['"\`?]|$)`, 'm').test(src);
  return r => {
    const p = r.split('/'), last = p.at(-1), text = /\.(md|txt|log)$/i.test(last);
    if (/^(import-report|sketchup-report)\.json$/.test(last)) return 'never';
    if (/^(model\.js|project\.json|item\.json|views\.json|thumb\.png)$/.test(r) || named(r) || named(last)) return 'model';
    if (p[0] === 'imports' && p.length > 2) { if (/^source\.(dwg|dxf|stp|step|skp|pdf)$/i.test(last)) return 'originals'; if (src.includes(`imports/${p[1]}/`) && /^(underlay\.bin|plan-thumb\.png|thumb\.png|(source|page|picture|underlay|plan)[^/]*\.(png|jpe?g|webp))$/i.test(last)) return 'model'; }
    if (!/\.(py|ipynb|sh|zsh|ps1|bat|mjs|cjs|ts|rb|m|r|jl|c|cc|cpp|h|f90)$/i.test(last) && paths.some(b => r.startsWith(b.start) && r.endsWith(b.end))) return 'model';
    return text ? 'notes' : 'extra';
  };
}
// the files of one folder, each with its sort
export function filesOf(WS, rel) {
  const root = path.join(WS, rel), sort = sorter(read(path.join(root, 'model.js'))), out = [];
  const walk = sub => { for (const d of fs.readdirSync(path.join(root, sub), { withFileTypes: true })) { const r = sub ? `${sub}/${d.name}` : d.name; if (NEVER.test(d.name)) continue;
    if (d.isDirectory()) walk(r); else if (d.isFile()) out.push({ rel: `${rel}/${r}`, sort: sort(r), bytes: fs.statSync(path.join(root, r)).size, top: r.split('/')[0] }); } };   // a link is left out: it may lead anywhere on this computer
  walk(''); return out.filter(f => f.sort !== 'never');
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
  for (const f of list) if (!safe(f.rel)) throw new Error(`${f.rel}: this name does not work on every computer. Ask Claude to rename it (no < > : " \\ | ? * and no dot or space at the end), then share again`);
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
// is this library item here already, just the same? Its picture, saved views and extra files do not count: only what the model loads
function same(WS, id, files) {
  const rel = `library/items/${id}`, counts = f => !/^(thumb\.png|views\.json|item\.json)$/.test(f), sort = sorter(files['model.js'].toString('utf8'));
  const mine = new Set(filesOf(WS, rel).filter(f => f.sort === 'model').map(f => f.rel.slice(rel.length + 1)).filter(counts)), theirs = Object.keys(files).filter(f => counts(f) && sort(f) === 'model');
  return mine.has('model.js') && mine.size === theirs.length && theirs.every(f => mine.has(f) && fs.readFileSync(path.join(WS, rel, f)).equals(files[f]));
}
function states(WS, p) {
  const at = id => p.files.get(`library/items/${id}`), list = p.items.map(id => ({ id, state: !fs.existsSync(path.join(WS, 'library/items', id)) ? 'new' : same(WS, id, at(id)) ? 'same' : 'other' })), other = new Set(list.filter(i => i.state === 'other').map(i => i.id));
  // the same item with another part inside is another item: the user's own would show the user's part
  for (let more = true; more;) { more = false; for (const i of list) if (i.state === 'same' && placed(at(i.id)['model.js'].toString('utf8'), p.items).some(k => other.has(k))) { i.state = 'other'; other.add(i.id); more = true; } }
  return list;
}

let waiting = null;   // the one file the user is asked about
export async function look(WS, buf) {
  const p = await unpack(buf); waiting = { id: randomUUID(), p };
  return { id: waiting.id, name: p.name, kind: p.main.startsWith('projects/') ? 'project' : 'item', bytes: buf.length, items: states(WS, p) };
}
export function forget(id) { if (waiting?.id === id) waiting = null; }
// writes it. An item with a taken name and other contents gets a new name, and the models that came along are told; nothing of the user's changes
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
        if (f === 'model.js') { const src = data.toString('utf8'), uses = placed(src, p.items); out = rename(src, Object.fromEntries([...names].filter(([a, b]) => a !== b && uses.includes(a)))); }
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
