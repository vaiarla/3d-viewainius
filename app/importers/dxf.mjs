// DXF (and DWG, through LibreDWG's dwg2dxf) -> a flat "carpet": line segments in metres, grouped by drawing layer.
//   node app/importers/dxf.mjs <file.dxf|file.dwg> <out-dir>
// Writes <out-dir>/underlay.json (layers, colours, extents, texts) and underlay.bin (Float32 x,y pairs, metres).
// Plan x -> model x, plan y -> model -z (north up = away from the viewer). Coordinates are relative to `origin_m`.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { findTool } from '../platform.mjs';
const DxfParser = createRequire(import.meta.url)('dxf-parser');   // github.com/gdsestimating/dxf-parser (MIT)

const UNITS = { 0: [0.001, 'unitless (assumed mm)'], 1: [0.0254, 'in'], 2: [0.3048, 'ft'], 4: [0.001, 'mm'], 5: [0.01, 'cm'], 6: [1, 'm'], 14: [0.1, 'dm'] };

export async function importPlan(src, outDir, { log = console.log } = {}) {
  const t0 = Date.now(), warnings = [];
  let dxfPath = src, tmp = null;
  if (/\.dwg$/i.test(src)) {   // DWG is closed: convert with LibreDWG (plugin) first
    const tool = findTool('dwg2dxf');
    if (!tool) throw new Error('DWG needs the LibreDWG plugin (dwg2dxf). Install it from Plugins, or save the drawing as DXF.');
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'viewainius-dwg-')); dxfPath = path.join(tmp, 'plan.dxf');
    log('converting DWG -> DXF with LibreDWG');
    try { execFileSync(tool, ['-y', '-o', dxfPath, src], { stdio: 'pipe', maxBuffer: 1 << 26, windowsHide: true }); }
    catch (e) { if (!fs.existsSync(dxfPath)) throw new Error('LibreDWG could not read this DWG. Convert it to DXF with the free ODA File Converter (opendesign.com) and drop the DXF, or print it to PDF and drop the PDF. Details: ' + String(e.stderr || e.message).split('\n').filter(Boolean).slice(-2).join(' '), { cause: e }); }
  }
  log('reading DXF');
  const dxf = new DxfParser().parseSync(fs.readFileSync(dxfPath, 'utf8'));
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });

  const [k, unitName] = UNITS[dxf.header?.$INSUNITS ?? 0] || [0.001, `unknown (${dxf.header.$INSUNITS}, assumed mm)`];
  if (!UNITS[dxf.header?.$INSUNITS ?? 0] || !dxf.header?.$INSUNITS) warnings.push(`drawing units: ${unitName}`);
  const layerTable = dxf.tables?.layer?.layers || {};
  const layers = new Map();   // name -> { segs: number[], color, visible }
  const L = name => { let l = layers.get(name); if (!l) { const t = layerTable[name] || {};
      l = { segs: [], color: t.color != null ? '#' + t.color.toString(16).padStart(6, '0') : '#888888', visible: t.visible !== false && !t.frozen, entities: 0 }; layers.set(name, l); } return l; };
  const texts = [];
  const skipped = {};

  // 2D affine transform [a b c d e f]: x' = a x + c y + e, y' = b x + d y + f
  const I = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const seg = (lay, m, x0, y0, x1, y1) => { const a = ap(m, x0, y0), b = ap(m, x1, y1); lay.segs.push(a[0], a[1], b[0], b[1]); };
  const poly = (lay, m, pts, closed) => { for (let i = 0; i + 1 < pts.length; i++) seg(lay, m, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (closed && pts.length > 2) seg(lay, m, pts.at(-1)[0], pts.at(-1)[1], pts[0][0], pts[0][1]); };
  const arcPts = (cx, cy, r, a0, a1, rx = r, rot = 0) => {   // angles in radians, counter-clockwise from a0 to a1
    while (a1 < a0) a1 += Math.PI * 2;
    const n = Math.max(6, Math.ceil((a1 - a0) / (Math.PI * 2) * 48)), out = [];
    for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n, x = rx * Math.cos(t), y = r * Math.sin(t);
      out.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); }
    return out;
  };
  const bulgePts = (v) => {   // polyline vertices with bulges -> points
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const p = v[i], q = v[(i + 1) % v.length]; out.push([p.x, p.y]);
      if (p.bulge && q) {
        const th = 4 * Math.atan(p.bulge), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); if (!d) continue;
        const r = d / (2 * Math.sin(th / 2)), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, h = r * Math.cos(th / 2);
        const cx = mx - h * dy / d, cy = my + h * dx / d, a0 = Math.atan2(p.y - cy, p.x - cx);
        const n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI * 2) * 48));
        for (let j = 1; j < n; j++) { const t = a0 + th * j / n; out.push([cx + Math.abs(r) * Math.cos(t), cy + Math.abs(r) * Math.sin(t)]); }
      }
    }
    return out;
  };

  function draw(e, m, parentLayer, depth) {
    const name = (e.layer === '0' || !e.layer) && parentLayer ? parentLayer : (e.layer || '0');
    const lay = L(name); lay.entities++;
    switch (e.type) {
      case 'LINE': poly(lay, m, e.vertices.map(v => [v.x, v.y])); break;
      case 'LWPOLYLINE': case 'POLYLINE': if (e.vertices?.length) { const closed = e.shape || e.closed, v = e.vertices;
        const pts = bulgePts(closed ? v : v.map((p, i) => i === v.length - 1 ? { ...p, bulge: 0 } : p)); poly(lay, m, pts, closed); } break;
      case 'CIRCLE': poly(lay, m, arcPts(e.center.x, e.center.y, e.radius, 0, Math.PI * 2)); break;
      case 'ARC': poly(lay, m, arcPts(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle)); break;
      case 'ELLIPSE': { const mx = e.majorAxisEndPoint, rx = Math.hypot(mx.x, mx.y), rot = Math.atan2(mx.y, mx.x);
        poly(lay, m, arcPts(e.center.x, e.center.y, rx * e.axisRatio, e.startAngle, e.endAngle, rx, rot)); break; }
      case 'SPLINE': { const p = e.fitPoints?.length ? e.fitPoints : e.controlPoints; if (p?.length) poly(lay, m, p.map(v => [v.x, v.y]), e.closed); break; }
      case 'SOLID': case '3DFACE': { const q = e.points || e.vertices;   // dxf-parser: SOLID has points, 3DFACE has vertices
        if (q?.length) { const p = q.map(v => [v.x, v.y]); if (e.type === 'SOLID' && p.length === 4) [p[2], p[3]] = [p[3], p[2]]; poly(lay, m, p, true); } break; }
      case 'TEXT': case 'MTEXT': { const p = e.startPoint || e.position; if (p && e.text) { const q = ap(m, p.x, p.y);
        texts.push({ t: String(e.text).replace(/\\[A-Za-z][^;]*;|[{}]|\\P/g, ' ').trim().slice(0, 120), x: q[0], y: q[1], h: (e.textHeight || e.height || 0) * Math.hypot(m[0], m[1]), layer: name }); } break; }
      case 'INSERT': case 'DIMENSION': {
        const b = dxf.blocks?.[e.name || e.block]; if (!b || depth > 12) { if (!b) skipped['missing block'] = (skipped['missing block'] || 0) + 1; break; }
        const sx = e.xScale ?? 1, sy = e.yScale ?? 1, r = (e.rotation || 0) * Math.PI / 180, ip = e.position || { x: 0, y: 0 }, bp = b.position || { x: 0, y: 0 };
        const cols = e.columnCount || 1, rows = e.rowCount || 1;
        for (let ci = 0; ci < cols; ci++) for (let ri = 0; ri < rows; ri++) {
          const ox = ci * (e.columnSpacing || 0), oy = ri * (e.rowSpacing || 0);
          const local = e.type === 'DIMENSION' ? I : mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), ip.x, ip.y], mul([sx, 0, 0, sy, 0, 0], [1, 0, 0, 1, ox - bp.x, oy - bp.y]));
          for (const c of b.entities || []) draw(c, mul(m, local), name, depth + 1);
        }
        break;
      }
      default: skipped[e.type] = (skipped[e.type] || 0) + 1;
    }
  }
  log(`flattening ${dxf.entities.length} entities`);
  for (const e of dxf.entities) draw(e, I, null, 0);

  // extents from what is actually drawn on visible layers (header extents are often stale)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of layers.values()) if (l.visible) for (let i = 0; i < l.segs.length; i += 2) {
    const x = l.segs[i], y = l.segs[i + 1]; if (!isFinite(x) || !isFinite(y)) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!isFinite(x0)) throw new Error('nothing drawn on visible layers');
  const ox = x0, oy = y0;

  // one Float32 buffer, layer by layer; metres, relative to the origin
  const out = [], total = [...layers.values()].reduce((n, l) => n + l.segs.length, 0), buf = new Float32Array(total);
  let off = 0;
  for (const [name, l] of [...layers].sort((a, b) => b[1].segs.length - a[1].segs.length)) {
    if (!l.segs.length) continue;
    for (let i = 0; i < l.segs.length; i += 2) { buf[off + i] = (l.segs[i] - ox) * k; buf[off + i + 1] = (l.segs[i + 1] - oy) * k; }
    out.push({ name, color: l.color, visible: l.visible, entities: l.entities, segments: l.segs.length / 4, offset: off / 2 }); off += l.segs.length;
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'underlay.bin'), Buffer.from(buf.buffer));
  const ext = [(x1 - x0) * k, (y1 - y0) * k].map(v => +v.toFixed(3));
  const meta = {
    source: path.basename(src), imported: new Date().toISOString(), units: unitName, scale_to_m: k,
    origin_m: [+(ox * k).toFixed(3), +(oy * k).toFixed(3)], size_m: ext,
    segments: off / 4, layers: out,
    texts: texts.filter(t => t.t && layers.get(t.layer)?.visible).slice(0, 5000).map(t => ({ ...t, x: +((t.x - ox) * k).toFixed(3), y: +((t.y - oy) * k).toFixed(3), h: +(t.h * k).toFixed(3) })),
    skipped, warnings, seconds: +((Date.now() - t0) / 1000).toFixed(1),
  };
  if (Math.max(...ext) > 2000) meta.warnings.push(`plan is ${ext.join(' × ')} m: check the units (${unitName})`);
  fs.writeFileSync(path.join(outDir, 'underlay.json'), JSON.stringify(meta, null, 1));
  return meta;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [src, outDir] = process.argv.slice(2);
  if (!src || !outDir) { console.error('usage: node app/importers/dxf.mjs <file.dxf|file.dwg> <out-dir>'); process.exit(1); }
  importPlan(path.resolve(src), path.resolve(outDir)).then(m => {
    console.log(`${m.source}: ${m.size_m.join(' × ')} m, ${m.segments} segments, ${m.layers.length} layers (${m.layers.filter(l => l.visible).length} shown), ${m.texts.length} texts, ${m.seconds} s`);
    if (m.warnings.length) console.log('warnings:', m.warnings.join('; '));
    if (Object.keys(m.skipped).length) console.log('skipped:', JSON.stringify(m.skipped));
  }).catch(e => { console.error('error:', e.message); process.exit(1); });
}
