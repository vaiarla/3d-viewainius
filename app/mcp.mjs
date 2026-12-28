// Claude Code's tools for 3D Viewainius (MCP over HTTP at /mcp on the local server).
// The Claude Code plugin reaches it through claude-plugin/mcp/bridge.sh; plugins up to 0.2.22 call this address directly.
// Each tool calls the server's own /api routes, the same ones bin/viewer uses.
import fs from 'node:fs';
import path from 'node:path';
import { VERSION } from './paths.mjs';

const INSTRUCTIONS = `3D Viewainius shows the 3D models (model.js) in the user's workspace and reloads them on every save.
Call "workspace" first to learn where the workspace folder is and what is in it. After every edit to a model, call "status"
(fix any error before going on), then "screenshot" and look at it. Load the 3d-viewainius skill for the model.js contract.`;

// Title and hints per tool, for Claude's permission questions. "Reads only" may still save a picture in .viewer/.
const HINTS = { workspace: ['Show the workspace', true], open: ['Open a model in the app', false], status: ['Read the build result', true], screenshot: ['Take a picture of the preview', true],
  export_glb: ['Save the open model as a GLB file', true], window: ['Take a picture of the app window', true], set_view: ['Change the view', false], set_control: ['Change a control of the model', false], set_layer: ['Show or hide a layer', false],
  upgrades: ['List what an update can replace', true], marks: ['Read what the user pointed at', true], import: ['Import a CAD file', false] };
const annotations = name => ({ title: HINTS[name][0], readOnlyHint: HINTS[name][1], destructiveHint: false, openWorldHint: false });

const S = (props = {}, required = []) => ({ type: 'object', properties: props, required });
const str = d => ({ type: 'string', description: d });
const TOOLS = [
  ['workspace', 'Where the workspace folder is (write library items and projects there), what it holds, and what the preview shows.', S()],
  ['open', 'Show a model in the preview and wait for its build result (ok, or an error with file:line).', S({ path: str('workspace folder of the model, e.g. library/items/brake-disc-caliper or projects/sample-apartment') }, ['path'])],
  ['status', 'Last build result of the model in the preview: state, error with file:line, size in metres, triangles, warnings, camera, views, controls.', S()],
  ['screenshot', 'Picture of the preview (current camera, or a named view of the model). Look at it after each change.', S({ view: str('optional view key declared by the model') })],
  ['export_glb', 'Save the open model, as it is shown now, as a GLB file for another program such as Blender (metres, y up). Answers with the path of the file; each call replaces the last one, so copy it to keep it. Labels, lines, dimensions, flat plans and hidden parts are left out; a section cut does not cut the file. left_out in the answer names what else is missing: tell the user.', S()],
  ['window', 'Picture of the whole app window, with panels and any error banner.', S()],
  ['set_view', 'Move the preview camera to a named view of the model.', S({ key: str('view key') }, ['key'])],
  ['set_control', "Set one of the model's controls (toggle: true/false, choice: option key, slider: number or 'lo,hi', timeline: the moment, 'still', or true/false to play/pause), or open a door or drawer listed under \"moving\" in status (true, false, or degrees / metres).", S({ key: str('control key'), value: str('new value') }, ['key', 'value'])],
  ['set_layer', 'Show or hide a layer of the model.', S({ key: str('layer key'), on: { type: 'boolean' } }, ['key', 'on'])],
  ['upgrades', 'What in the open model an update of the app replaces or can do better, e.g. section sliders of its own. For when the user asks to bring a model up to date.', S()],
  ['marks', 'What the user selected (S) or drew (D) in the viewer: parts with their model.js lines, plus a picture. Also their napkin sketch (N: a rough drawing of what they want), the element they clicked in the Elements list, and files dropped on the window.', S()],
  ['import', 'Import a CAD file from disk as the user would by dropping it: DWG/DXF -> flat plan under the open project, SKP -> SketchUp report, STEP -> library item, GLB -> into the open project. `to` overrides where it goes.', S({ file: str('absolute path of the file'), to: str('library (a new library item, models only) | projects (a new project) | preview (the open project)'), target: str('optional workspace folder to import into (default: the open project)') }, ['file'])],
];

export function mcpHandler({ port, onContact }) {
  const base = `http://127.0.0.1:${port}`;
  const get = async (p, opt) => { const r = await fetch(base + p, opt); const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
  const text = t => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 2) }] });
  const image = (file, caption) => ({ content: [{ type: 'image', data: fs.readFileSync(file).toString('base64'), mimeType: 'image/png' }, { type: 'text', text: caption }] });

  const call = {
    async workspace() { const l = await get('/api/list'), s = await get('/api/info');
      return text({ workspace: s.workspace, open: l.open, items: l.items.map(x => `${x.path}  ${x.name}`), projects: l.projects.map(x => `${x.path}  ${x.name}`),
        note: 'Library items: library/items/<id>/{model.js,item.json}. Projects: projects/<id>/{model.js,project.json}. Paths are relative to the workspace.' }); },
    async open({ path: p }) {
      const t0 = new Date().toISOString().slice(0, 19); const o = await get(`/api/open?path=${encodeURIComponent(p)}`); if (o.error) return text(o.error);
      for (let i = 0; i < 60; i++) { const s = await get('/api/status'); if (s.path === o.open && (s.at || '') > t0) return text(s); await new Promise(r => setTimeout(r, 500)); }
      return text('opened, but no build result after 30 s: is the 3D Viewainius window open?');
    },
    status: () => get('/api/status').then(text),
    async screenshot({ view } = {}) { const r = await get(`/api/screenshot?width=1280${view ? `&view=${encodeURIComponent(view)}` : ''}`);   // 1280 px keeps it under the tool output cap
      return r.file ? image(r.file, `state: ${r.status?.state}  ${r.status?.path || ''}`) : text(r); },
    export_glb: () => get('/api/export').then(text),
    async window() { const r = await get('/api/window'); return r.file ? image(r.file, 'app window') : text(r); },
    set_view: ({ key }) => get(`/api/cmd?type=view&key=${encodeURIComponent(key)}`).then(text),
    set_control: ({ key, value }) => get(`/api/cmd?type=control&key=${encodeURIComponent(key)}&value=${encodeURIComponent(value)}`).then(text),
    set_layer: ({ key, on }) => get(`/api/cmd?type=layer&key=${encodeURIComponent(key)}&value=${!!on}`).then(text),
    upgrades: () => get('/api/upgrades').then(t => text(t || 'nothing: this model has no old code that the app knows a replacement for')),
    async marks() { const t = await get('/api/context'), info = await get('/api/info');
      if (!t) return text('nothing selected, drawn or sketched');
      const pics = [[info.annotation, 'the marks', 'pointed at'], [info.napkin, 'the napkin sketch', 'napkin sketch']].filter(([f, , word]) => t.includes(word) && fs.existsSync(f));
      return { content: [{ type: 'text', text: t }, ...pics.flatMap(([f, label]) => image(f, label).content)] }; },
    async import({ file, target, to }) {
      if (!fs.existsSync(file)) return text(`no such file: ${file}`);
      const open = target ?? (await get('/api/list')).open ?? '';
      return text(await get(`/api/import?name=${encodeURIComponent(path.basename(file))}&target=${encodeURIComponent(open)}${to ? `&to=${encodeURIComponent(to)}` : ''}`, { method: 'POST', body: fs.readFileSync(file) }));
    },
  };

  async function one(m) {
    const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    switch (m.method) {
      case 'initialize': onContact?.(m.params?.clientInfo);
        return ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: '3d-viewainius', version: VERSION }, instructions: INSTRUCTIONS });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS.map(([name, description, inputSchema]) => ({ name, title: HINTS[name][0], description, inputSchema, annotations: annotations(name) })) });
      case 'tools/call': { onContact?.();
        const f = call[m.params?.name]; if (!f) return err(-32602, `unknown tool ${m.params?.name}`);
        try { return ok(await f(m.params.arguments || {})); } catch (e) { return ok({ ...text(`failed: ${e.message}`), isError: true }); } }
      default: return m.id === undefined ? null : err(-32601, `method not found: ${m.method}`);
    }
  }

  // Streamable HTTP, JSON responses only (no server-initiated stream)
  return async (req, res, body) => {
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
    let msg; try { msg = JSON.parse(body.toString() || 'null'); } catch { res.writeHead(400); return res.end('bad json'); }
    const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
    if (!out || (Array.isArray(out) && !out.length)) { res.writeHead(202); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
  };
}
