// Size of a .glb and the offset that puts its origin at the centre of the front bottom edge, as JSON.
//   node app/importers/measure-glb.mjs <file.glb>
import { NodeIO, Logger, getBounds } from '@gltf-transform/core';

const root = (await new NodeIO().setLogger(new Logger(Logger.Verbosity.SILENT)).read(process.argv[2])).getRoot();
const { min, max } = getBounds(root.getDefaultScene() || root.listScenes()[0]);
if (![...min, ...max].every(Number.isFinite)) { console.error('the file has no geometry'); process.exit(2); }
console.log(JSON.stringify({ size: max.map((v, k) => v - min[k]), offset: [-(min[0] + max[0]) / 2, -min[1], -max[2]] }));
