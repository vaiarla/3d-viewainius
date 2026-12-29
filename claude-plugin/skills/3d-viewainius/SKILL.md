---
name: 3d-viewainius
description: Use when creating or editing 3D models for the 3D Viewainius app (model.js files in a 3D Viewainius workspace, as library items or projects), when placing equipment on an imported floor plan, or when the user refers to something they selected, drew or dropped in the viewer.
---

# 3D Viewainius: live 3D sketching

The app shows `model.js` files from the user's **workspace** folder and rebuilds them on every save.
Start with the `workspace` tool: it tells you where the folder is and what it holds. All paths below are relative to it.

```
library/items/<id>/   model.js, item.json (sizes + sources), optional model.glb; reusable parts (a miner, a rack, a pump)
projects/<id>/        <id> is the project's name in lowercase with dashes (Dog house: dog-house); model.js, project.json; places library items, optional imports/<name>/underlay.json (a dropped plan)
```

## Leave the app alone

Work only in the workspace folder. Never change the app itself: nothing inside `3D Viewainius.app`, and none of this plugin's own files.
If the app misbehaves or lacks a feature, tell the user and do not patch it; an update would overwrite the change anyway.

**A bug in the app** (not in a model): say what you saw, then offer to report it at `https://github.com/vaiarla/3d-viewainius/issues`.
- Check first that it is the app: reproduce it, and search the open issues for the same report.
- Write a short title, what happened, what was expected, the steps, the app version (in the app's bottom bar) and the macOS version.
  Leave out the user's name, file paths, project names and model contents unless they ask for them to be included.
- Show the user the text and **submit only after they say yes**: it is posted publicly under their GitHub account.
  With their yes, use `gh issue create --repo vaiarla/3d-viewainius` when `gh` is installed and signed in; otherwise give them the link and the text to paste.

## Check every change

1. `open` the model (first time) or just save: the app rebuilds by itself.
2. `status`: if it reports an error, fix it (it gives file:line) before anything else. A failed build leaves the last good model on screen, so a picture alone does not prove the change worked.
3. `screenshot` (optionally a named view) and look at it. `window` shows the whole app, panels included.

`export_glb` saves the open model as a GLB file, for Blender or when the user wants to take the model into another program.

If the tools are missing or say that the app does not answer, the app is not running: ask the user to open 3D Viewainius, then run `/mcp` to reconnect.

## What the user points at

The user can press **S** to select parts or **D** to draw arrows, circles and strokes, and can drop CAD files on the window.
Their next message then arrives with that information (a prompt hook), and the `marks` tool returns it at any time:
the model.js line where each part was made, its layer, colour, position and size, plus a picture with the marks. Look at the picture before editing.
With **N** they sketch what they want on a napkin (a blank sheet, five marker colours). It arrives the same way as a picture: rough and not to scale. Say what you understand, ask about what you cannot tell (sizes, which view, what a shape stands for), then build.

## A plan with no scale

A dropped picture or PDF has no scale: it is shown 10 m wide as a guess. Never build on the guess.

1. Look for a dimension written on the plan. If there is one, scale from the longest and check the result against a second.
2. If there is none, say so and ask: "This drawing has no dimensions. Do you know at least one, or can you measure it or ask
   someone to? One wall length, a window or door width, anything." Ask them to mark it in the viewer (**D**), any way they like.
3. Read the picture of the marks to understand **what they mean**, not to measure the mark itself:
   - an arrow pointing at a wall (or window, door): they mean that wall, from one corner to the other;
   - a line traced along a wall: that wall, corner to corner;
   - a line with a short tick across each end (three pen strokes, the way an engineer marks a dimension): the two ticks are
     the two points, the line says "the distance between these". A number is usually given with it.
   The ends that arrive with an arrow or stroke only help to find the wall or the two points; take their exact place from the plan.
4. If they marked something but gave no number, ask for it: "OK, this wall. How long is it?" Never guess the number.
   If it is unclear what the number belongs to (a wall's length or its thickness, a gap between two walls), say what you would take and ask.
5. Once you have both, say you are scaling, then do it: new width = current width × real length ÷ the same length at the current scale.
   Set `underlay(..., { width })`, then tell the user a size that follows from it (a room, the whole plan) so they can check it.

## Rules for models

- **Units are metres.** Axes: x across, y up, z towards the viewer. The front faces +z.
- **Library item origin:** centre of the front bottom edge (x centred, y = 0 at the base, front face at z = 0, body towards −z).
- **No UI and no brand in a model:** no HTML, CSS, logos or fonts. Models declare views, layers, labels, info and controls; the app draws them.
- **No `import` between models, and never import Three.js.** Use `ctx.place()` for library items and `ctx.THREE` (Three.js 0.187).
- **Sizes from datasheets.** Put numbers and their sources in `item.json`; mark guesses as guesses in `notes`.
- Current Three names: `texture.colorSpace = THREE.SRGBColorSpace`, `THREE.BufferGeometryUtils.mergeGeometries`.

## model.js contract

```js
export default async function build(ctx) {
  const { THREE, kit, params, layer, label, dim, view, info, place, loadGLB, underlay, hinge, slide, onFrame, url, warn,
          toggle, choice, slider, timeline, clipping } = ctx;
  const { V, M, box, bb, pipe, run, disc, dome, tex, face, bake } = kit;
  const g = layer('main', 'Body');                    // a group the user can show/hide; 'dims' is the dimension layer
  layer('plan_gf', 'Plan: ground floor', { group: 'plans', visible: false });   // group: the app's heading for it:
  // 'model' (default), 'plans' (any 2D plan or drawing you draw yourself; underlays are 'plans' by themselves), 'notes', or your own text
  bb(-0.2, 0, -0.6, 0.2, 0.088, 0, M('#c3c6c9'), g);   // box from corner to corner
  box(w, h, d, M('#888'), x, y, z, g);                  // box by size and centre
  pipe([x, y, z], [x2, y2, z2], 0.05, M('#36c'), g);    // straight pipe, radius
  run([[..], [..], [..]], 0.05, M('#36c'), g);          // pipe along points with bends
  disc([x, y, z], 'x', 0.3, 0.05, M('#444'), g);        // cylinder along an axis (x|y|z), radius, length
  dim([-0.24, 0, 0.07], [0.24, 0, 0.07], '485.65');     // dimension line: positions in m, text in mm
  label('Coolant out', [x, y, z], { style: 'sm' });     // sm | big | dm
  view('iso', 'Front angle', [camX, camY, camZ], [targetX, targetY, targetZ]);   // first view is the default
  info({ legend: [['#hex', 'what']], stats: [['10 kW', 'Power']] });
  await place('item-id', { at: [x, y, z], rot: 90, params: {} });   // a library item; rot in degrees about y
  await loadGLB('model.glb');                         // imported geometry next to model.js
  await underlay('imports/plan/underlay.json', { at: [0, 0, 0], rot: 0, only: ['A-WALL'], hide: [], opacity: 0.8 });
  // a dropped picture or PDF is an underlay too; it has no scale, so give its real width: underlay(rel, { width: 24.5 })
  // ^ a dropped DWG/DXF plan, flat on the ground: plan x -> x, plan y -> -z, metres from the plan's lower-left corner
  onFrame((dt, t) => { /* animation */ });
  toggle('flow', 'Flow', true, on => {});                                    // controls: the app draws them,
  choice('mode', 'Mode', [['summer', 'Summer'], ['winter', 'Winter']], 'summer', v => {});   // fn runs after the build
  slider('height', 'Desk height', { min: 0.65, max: 1.25, step: 0.01, value: 0.72 }, v => {});
  slider('hours', 'Opening hours', { min: 0, max: 24, range: true }, ([lo, hi]) => {});   // two handles
  timeline('storm', 'Flood', { end: 6, unit: 'h' }, h => {});   // a story with a start and an end: play button and time scale (see below)
  // parts that move: the user opens them with the mouse. Draw the part SHUT, in a group of its own (leaf, handle, glass together)
  const leaf = new THREE.Group(); g.add(leaf); bb(0, 0.01, -0.04, 0.9, 2.1, 0, M('#a87b4f'), leaf);
  hinge('front-door', 'Front door', leaf, { at: [0, 0, 0], axis: 'y', open: 90 });   // at: a point on the hinge line; open: degrees, minus = the other way
  slide('drawer-1', 'Drawer 1', drawer, { axis: 'z', open: 0.4 });                    // open: metres along the axis, minus = the other way
  clipping(true);                                     // allow clipping planes on materials, only for a look that needs them; not for section cuts
  // any text may be { en: '..', lv: '..' }: the app shows a language switch. ctx.root is the model's top group.
  // also: setLayer(key, on), layerVisible(key), lang (current language), tr(text) (text in that language)
  // bake(g) merges a group's meshes for speed once it is finished; picking still finds the source lines.
}
```

## Doors, drawers, lids: parts that move

When you draw a door, drawer, lid, hatch or flap, make it move with `hinge` or `slide`; the app cannot guess it. The app puts a round symbol on it, and the user opens it with a click, a drag or O.

- `at` and `axis` are in the coordinates of the part's parent group, the same ones you draw it in. `axis` is `'x'`, `'y'`, `'z'` or a direction. A positive angle turns counter-clockwise when the axis points at you: about y, a leaf that runs along +x from its hinge swings to −z, so use a minus to bring it to the front (+z).
- `value`: how far it stands open at the start (0, shut, if left out). Position, size and `size_m` are always those of the shut model.
- The part must stay a separate group: `bake(leaf)` is fine, `bake()` of a group around it merges it away (a warning says so). Do not move the same object in `onFrame`.
- A part of an imported file: `const f = await loadGLB(..); hinge('door', 'Door', f.getObjectByName('Leaf'), { at: [..] })`, with `at` and `axis` in the model's coordinates. If the leaf is not a separate object in the file, say so: it cannot open.
- Keys: in a loop, or in an item that is placed twice, the app adds a number. `status` lists them under `moving`. `set_control` opens one for a screenshot: `true`, `false`, or degrees / metres. Shut it again afterwards.

## Time: a timeline or just motion

Ask: does it matter **which moment** the user looks at?

- **Yes, a story with a start and an end** (a flood that rises and drains, sun over a day, steps of an assembly) → `timeline`. The app draws a tile: play and pause, speed, a scale to drag or scroll through, the moment in words.
- **No, it only repeats** (air round a heater, water in a pipe, a fan) → `onFrame` with a `toggle`. No timeline.

If the user says "add a timeline" or "no timeline here", do that.

```js
const storm = timeline('storm', 'Flood', { end: 6, unit: 'h', seconds: 12, still: 'Deepest', sub: '1-in-50-year' }, h => draw(h));
storm.update({ end: 15, from: '2018-05-25T12:00', seconds: 30, sub: 'Cyclone Mekunu' });   // another storm was picked; show: false hides the tile
```

- `fn(moment)` draws that moment from nothing else than its number: the user jumps back and forth. It runs many times a second while playing. It may return a promise (loading a file); the next moment waits for it.
- `update()` changes the tile, not the scene: when another storm is picked, load its data and draw the current moment again (`storm.get()`, `null` for the still picture).
- `still`: a button for a picture outside time, such as the deepest water of the whole storm. `fn` gets `null` for it, and the model starts on it.
- `seconds`: how long one play takes. `from`: the real date and time at the start; the tile then shows dates and clock hours.
- Only one timeline shows at a time. No play toggle, hour slider or time label in the model beside it.
- `set_control` moves it for a screenshot: a number, `still`, or `true` / `false` to play and pause.

## What the app already does: do not build it into a model

Section cuts, exploded views, see-through, edges, hiding and isolating parts, measuring, and views from each side are buttons in the app and work on every model. No sliders, toggles or clipping planes for them in `model.js`: they would show twice, and the app cannot fill a cut through parts that have clipping planes of their own.

**Sharing:** the user right-clicks a card and picks "Share…" (`.vwns` for another user of the app, GLB, picture). They open a `.vwns` file by dropping it on the window themselves; do not unpack one for them. Write file names in `model.js` as plain text (`'data/run.bin'`, or `'data/' + name`): the app reads there which files belong to the model. The same for library items: `place('desk')`, or `place('chair-' + kind)`; ids that stand only in a data file are not found, and the shared file would miss them. A line `export const sharedItems = {...}` at the end of a `model.js` came with a shared model and gives items their name in this workspace: keep it.

**Older models:** the app tells you once per model when an update can replace old code in it. Offer it, wait for the user's yes, save a copy first. `upgrades` lists it again when the user asks to bring a model up to date.

## Offer what the user may not know about

Many users do not know that you can also calculate: airflow, daylight, load, pressure loss, a cutting plan. Free programs do it on their computer, and the app shows the result.

- **The last step of every new model or big change:** ask yourself what a person would want to know before they build or buy this. If a calculation answers it, end your reply with **one** offer in **one** sentence, also when the user asked for a short answer:
  a room with a window → "I can also check how much daylight the desk gets. Do you want that?"; a long shelf → how far it sags; a heater or server rack → where the warm air goes; boards → a cutting plan; a finished room, house or product → a realistic picture.
- No offer in the middle of the work, for a toy, a decoration or a quick sketch, or in a project where the user said no to one before.
- Before you offer or run one, read [tools.md](tools.md) beside this file: which tool fits, its licence limits, how to install, check and show it. Always tell the user the limits; install only after a yes.

## Imports

The tab a file is dropped on decides where it goes: Preview = into the open project, Library = a new library item (models only), Projects = a new project. The `import` tool takes the same choice as `to`. In a new item or project the file is already shown; in a project that has a model it only shows in the Elements list: place it where the user wants it.

**Elements list:** the library items a project uses and its imported files. The user clicks one (you are told which, with its size) or calls it by its name: `status` lists them as `elements`, with the `item` for `place()` or the `file` for `loadGLB()` / `underlay()`. To put one imported model in several places ("replace all doors with this one"), load it once and add `.clone()`s; keep each old part's position, turn and opening size, and say so when the new one does not fit.

- **GLB** is saved as `imports/<name>/source.glb`. The note gives its size and the position that puts its front bottom centre at the origin. Compare the size with the real product.
- **DWG/DXF** dropped on the window (or the `import` tool) become `imports/<name>/underlay.{json,bin}` in the open project, or a new project that already shows the plan. `underlay.json` lists its layers, size and units: use `only`/`hide` to pick layers.
- **SketchUp (.skp)** gets a pre-flight report (faces, parts, hidden objects, sizes). SketchUp models are often heavy or messy: take sizes from the report and redraw natively rather than importing geometry. Report sizes are [x, y, z] in SketchUp's axes, z up: in the viewer that is x, z (depth), y (height).
- **STEP** is converted to `model.glb` (without `to`, the `import` tool makes a library item). Check its size against the datasheet; the up axis varies by supplier.
- DWG needs the LibreDWG plugin and SketchUp needs SketchUp installed: the user installs them from the app's Plugins panel.
