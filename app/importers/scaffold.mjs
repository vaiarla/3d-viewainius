// The first model.js and item.json/project.json around an imported model file, for every importer and destination.
import fs from 'node:fs';
import path from 'node:path';

const mm = v => Math.round(v * 10000) / 10;

// size: [w, h, d] in metres, or null when it could not be measured. offset: moves the file's own origin to the
// centre of the front bottom edge (fixed numbers, so the model also lands right inside place()).
export function modelCode({ from, rel, size, offset }) {
  const move = offset?.some(v => Math.abs(v) > 1e-6);
  return `// Imported from ${from.replace(/[\r\n]/g, ' ')}. Geometry is in ${rel}.
// ${size ? 'Origin: centre of the front bottom edge, y up, front face at z = 0.' : 'Its size could not be measured: the origin is the one in the file.'}
export default async function build({ loadGLB${size ? ', dim' : ''} }) {
  ${move ? 'const g = ' : ''}await loadGLB('${rel}');
${move ? `  g.position.set(${offset.map(v => +v.toFixed(5)).join(', ')});\n` : ''}${size ? `  const W = ${size[0].toFixed(4)}, H = ${size[1].toFixed(4)}, D = ${size[2].toFixed(4)};
  dim([-W / 2, 0, D * 0.1 + 0.01], [W / 2, 0, D * 0.1 + 0.01], '${mm(size[0])}');
  dim([W / 2 + 0.01, 0, 0], [W / 2 + 0.01, H, 0], '${mm(size[1])}');
  dim([W / 2 + 0.01, 0, 0], [W / 2 + 0.01, 0, -D], '${mm(size[2])}');
` : ''}}
`;
}

export function itemMeta({ id, name, category, kind, from, size }) {
  return { id, name: name || id, category: category || 'imported', manufacturer: '', model: '', tags: ['imported', kind],
    ...(size && { dimensions_mm: { l: mm(size[2]), w: mm(size[0]), h: mm(size[1]) } }),
    origin: size ? 'centre of the front bottom edge; front face at z = 0, body towards -z' : 'as in the imported file', ports: [],
    source: `${kind.toUpperCase()} import of ${from}`,
    notes: [size ? 'Imported geometry: check dimensions against the datasheet.' : 'Imported geometry: size not measured.', 'Which side is the front is not known from the file.'] };
}

// never overwrites what is already there
export function writeNew(dir, file, content) {
  const f = path.join(dir, file); if (!fs.existsSync(f)) fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}
