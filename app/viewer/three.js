// Three.js for the viewer and every model (models get it as ctx.THREE). Version: pinned in app/package.json (0.187.0), served from node_modules by the importmap in index.html.
// Upgraded from 0.147 on 2026-12-17 (owner's decision). Two settings keep the old look:
//   colour management off: hex colours are used as written, as under 0.147;
//   light intensities in stage.js are multiplied by PI, since 0.155+ dropped the old light units.
import * as T from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
T.ColorManagement.enabled = false;
export const THREE = Object.freeze({ ...T, CSS2DRenderer, CSS2DObject, BufferGeometryUtils, RoomEnvironment, GLTFLoader, GLTFExporter, Line2, LineGeometry, LineMaterial });
window.THREE = THREE;   // for the browser console
