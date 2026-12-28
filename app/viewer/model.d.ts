// Types for model.js: everything a model gets from the viewer, in one place.
// This file documents app/viewer/stage.js (ctx) and app/viewer/kit.js (kit); nothing imports it at run time.
// A model can opt in to editor/type checking with one line at the top:
//   /** @param {import('<path to>/app/viewer/model').Ctx} ctx */
// Keep it in step with stage.js, kit.js and claude-plugin/skills/3d-viewainius/SKILL.md (test/contract.test.mjs checks the names).
import type * as THREE_NS from 'three';

/** Metres. x across, y up, z towards the viewer. */
export type P3 = [x: number, y: number, z: number];
/** Plain text, or one text per language: { en: 'Roof', lv: 'Jumts' }. The viewer shows a language switch. */
export type Text = string | Record<string, string>;
export type Group = THREE_NS.Group;
export type Material = THREE_NS.Material;

export interface Control<T> { get(): T; set(value: T): void }

/** Geometry helpers. The last argument is always the group (layer) the part goes into. */
export interface Kit {
  V(x: number, y: number, z: number): THREE_NS.Vector3;
  /** Standard material from a colour, e.g. M('#c3c6c9', { metalness: .6 }). */
  M(color: string, options?: THREE_NS.MeshStandardMaterialParameters): THREE_NS.MeshStandardMaterial;
  /** Canvas texture: draw(ctx2d, w, h); rx/ry repeat it. */
  tex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, rx?: number, ry?: number): THREE_NS.CanvasTexture;
  /** Box by size and centre. */
  box(w: number, h: number, d: number, mat: Material, x: number, y: number, z: number, g: Group, shadow?: boolean): THREE_NS.Mesh;
  /** Box from corner (x0,y0,z0) to corner (x1,y1,z1). */
  bb(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Material, g: Group, shadow?: boolean): THREE_NS.Mesh;
  /** Straight pipe from a to b with radius r. */
  pipe(a: P3, b: P3, r: number, mat: Material, g: Group, radialSegments?: number): THREE_NS.Mesh | undefined;
  /** Pipe along points with rounded bends (bend radius R0, default from r). */
  run(points: P3[], r: number, mat: Material, g: Group, radialSegments?: number, R0?: number): void;
  /** Cylinder centred at p along an axis: radius r, length len. */
  disc(p: P3, axis: 'x' | 'y' | 'z', r: number, len: number, mat: Material, g: Group, radialSegments?: number): THREE_NS.Mesh;
  /** Half sphere (dome) at x,y,z; sy flattens it. */
  dome(x: number, y: number, z: number, r: number, mat: Material, g: Group, sy?: number): THREE_NS.Mesh;
  /** Flat textured panel (w x h) facing +z, rotated by ry (radians). */
  face(w: number, h: number, map: THREE_NS.Texture, x: number, y: number, z: number, ry: number, g: Group, options?: THREE_NS.MeshStandardMaterialParameters): THREE_NS.Mesh;
  /** Merge all meshes in g that share a material: much faster for big repeated models. Call when g is finished. */
  bake(g: Group): void;
}

export interface Ctx {
  /** Three.js 0.187 plus the add-ons the viewer loads. Never import Three in a model. */
  THREE: typeof THREE_NS & Record<string, any>;
  kit: Kit;
  /** Values passed by place(id, { params }) when this model is used as a library item. */
  params: Record<string, any>;
  /** The model's top group, for parts that belong to no layer. */
  root: Group;
  /** Current language key, e.g. 'en'. */
  readonly lang: string;

  /** A group the user can show or hide. Same key returns the same group. 'dims' is the dimension layer.
   *  group: the heading the app lists it under: 'model' (the default), 'plans' (2D plans and drawings), 'notes' (annotations), or any other text for a heading of its own. The layer's first call decides; an underlay that makes its own layer puts it under 'plans'. */
  layer(key: string, name?: Text, options?: { visible?: boolean; group?: 'model' | 'plans' | 'notes' | (string & {}) }): Group;
  setLayer(key: string, on: boolean): void;
  layerVisible(key: string): boolean;
  /** Text label at a position. when: return false to hide it (e.g. when its part is cut away). */
  label(text: Text, pos: P3, options?: { layer?: string; style?: 'sm' | 'big' | 'dm'; when?: () => boolean }): void;
  /** Dimension line from a to b: positions in metres, text as written on the drawing (usually mm). */
  dim(a: P3, b: P3, text: string, options?: { layer?: string; r?: number }): void;
  /** Named camera view; the first one is the default. go runs when the user picks the view (e.g. lift the roof). */
  view(key: string, name: Text, cameraPos: P3, target: P3, go?: () => void): void;
  /** Side panel content. */
  info(o: { title?: Text; legend?: [color: string, what: Text][]; stats?: [value: Text, what: Text][]; [k: string]: any }): void;

  /** Place a library item (library/items/<id>). rot in degrees about y. */
  place(id: string, options?: { at?: P3; rot?: number; params?: Record<string, any>; layer?: string; labels?: boolean; name?: string }): Promise<Group>;
  /** Load a .glb that sits next to model.js. */
  loadGLB(rel: string, options?: { layer?: string }): Promise<Group>;
  /** A dropped DWG/DXF plan, flat on the ground: plan x -> x, plan y -> -z, metres from the plan's lower-left corner. */
  underlay(rel: string, options?: { at?: P3; rot?: number; layer?: string; name?: Text; only?: string[]; hide?: string[]; opacity?: number; lift?: number; /** real width in metres, for a picture or PDF underlay */ width?: number }): Promise<Group>;
  /** URL of a file next to model.js (textures etc.). */
  url(rel: string): string;

  /** Controls: the viewer draws them. fn runs after the build and on every change. */
  toggle(key: string, name: Text, value: boolean, fn?: (on: boolean) => void): Control<boolean>;
  choice(key: string, name: Text, options: [key: string, name: Text][], value?: string, fn?: (key: string) => void): Control<string>;
  slider(key: string, name: Text, options: { min?: number; max?: number; step?: number; value?: number; range?: false; format?: (v: number) => string }, fn?: (v: number) => void): Control<number>;
  slider(key: string, name: Text, options: { min?: number; max?: number; step?: number; value?: [number, number]; range: true; format?: (v: [number, number]) => string }, fn?: (v: [number, number]) => void): Control<[number, number]>;
  /** A story with a start and an end (a flood, a day of sun, an assembly): the viewer draws a tile with play, a time scale and the moment. Not for
   *  motion that only repeats (air, water in a pipe): that is onFrame with a toggle. One timeline is shown at a time.
   *  fn gets the moment, many times a second while it plays, so keep it quick; return a promise when it has to load something, and the next moment waits.
   *  With still, the timeline starts on a picture outside time (e.g. the deepest water of the whole storm) and fn gets null for it. */
  timeline(key: string, name: Text, options: TimelineOptions, fn?: (moment: number | null) => void | Promise<void>): Control<number | null> & { /** Another storm, another length: change any option, e.g. { end: 15, show: true }. It does not call fn: draw the moment again yourself after you changed the data. */ update(options: Partial<TimelineOptions>): void };
  /** Allow material.clippingPlanes, for a look that needs them. Not for section cuts: the app has a Section button. */
  clipping(on?: boolean): void;

  /** A door, lid or flap: draw it shut, in a group of its own. at: a point on the hinge line; open: degrees, minus is the other way; value: how far open it starts.
   *  at and axis are in the coordinates of the part's parent group; for a part of an imported file, in the model's coordinates.
   *  Several objects ([leaf, handle]) move as one; at and axis are then in the coordinates of the first one's parent. */
  hinge(key: string, name: Text, part: THREE_NS.Object3D | THREE_NS.Object3D[], options?: { at?: P3; axis?: 'x' | 'y' | 'z' | P3; open?: number; value?: number }): void;
  /** A drawer or a sliding door. open: metres along axis, minus is the other way. */
  slide(key: string, name: Text, part: THREE_NS.Object3D | THREE_NS.Object3D[], options?: { axis?: 'x' | 'y' | 'z' | P3; open?: number; value?: number }): void;

  /** Called every frame: dt seconds since the last frame, t seconds since the model loaded. */
  onFrame(f: (dt: number, t: number) => void): void;
  /** Translate a Text to the current language. */
  tr(text: Text | ((lang: string) => string)): string;
  /** A note shown in status (e.g. "size is a guess"). */
  warn(message: string): void;
}

export interface TimelineOptions {
  start?: number; end: number;
  /** 's', 'min', 'h' and 'day' are written out (1 h 12 min); any other text is put behind the number. */
  unit?: string;
  /** The clock at the start, as '2018-05-25T12:00', without a time zone: the tile then shows dates and hours. Needs the unit s, min, h or day. */
  from?: string;
  /** Seconds one play takes at normal speed (12). */
  seconds?: number;
  /** The moment it starts on. */
  value?: number;
  /** Name of the button for the picture outside time. */
  still?: Text;
  /** Small text beside the name, e.g. which storm. */
  sub?: Text;
  /** false: no tile now, e.g. no storm is picked. */
  show?: boolean;
  /** Own scale and words, when the unit is not enough: distance between named marks, their text, and the moment in words. */
  every?: number; tick?: (v: number) => string; format?: (v: number) => string;
}

/** model.js default export. */
export type Build = (ctx: Ctx) => void | Promise<void>;
