# Inventory: what already exists (look here before writing anything new)

Adding a second copy of something on this list is a defect. If the existing thing does not fit, say what you found
and why it does not fit before building another.

## Libraries (all from npm, pinned in `app/package.json`)
| Need | Use |
|---|---|
| 3D engine, loaders, exporters | `three` (through `app/viewer/three.js`; models get it as `ctx.THREE`) |
| Camera movement, named views, zoom | `camera-controls` |
| Reading and writing glTF/GLB | `@gltf-transform/core`, `@gltf-transform/functions` |
| STEP files | `occt-import-js` |
| Freehand drawing with pens and an eraser | `signature_pad` |
| Fast raycasts on large meshes (BVH) | `three-mesh-bvh` (through `speedUpPicking()` in `stage.js`) |
| Width and height of a picture file | `image-size` |
| DXF files (DWG first goes through LibreDWG's `dwg2dxf`) | `dxf-parser` |
| Tests, HTTP server, file watching | Node.js built-ins (`node:test`, `node:http`, `fs.watch`): no framework |

## Server (`app/`)
| Need | Use |
|---|---|
| Where the workspace, config and app folders are; a new workspace | `paths.mjs`: `workspace()`, `readConfig()`, `writeConfig()`, `scaffold()` |
| A path that must stay inside a folder | `inside(base, rel)` in `server.mjs` |
| Read a request body, send JSON, push an event to the viewer | `body()`, `json()`, `send()` in `server.mjs` |
| Ask the viewer for something and wait (pictures) | `askViewer(msg)` in `server.mjs` (`/api/screenshot`, `/api/window`, `/api/export`) |
| Find the running Claude Code session of this workspace and bring its terminal forward | `claudeSessions()`, `activateApp()` in `platform.mjs`; `forThisWorkspace()` in `server.mjs` (`/api/claude/front`) |
| Donation link | `DONATE_URL` in `paths.mjs`, handed out by `/api/setup` (`donate`); shown as the beer mug `#beer` in the top bar and in the setup panel's footer |
| What Claude Code is doing (working, waiting, idle, error, model), per session of this workspace | `claudeEvent()`, `claudeNow()` in `server.mjs` (`POST /api/claude/event` from the plugin's hooks, `GET /api/claude/state`, `claude` messages on `/api/events`); shown by `showClaude()` in `main.js`. Every hook goes through `claude-plugin/hooks/tell-app.sh`, which passes on only session id, folder, event, model, tool name, the reason for a stop and the Claude Code process id |
| Turn a PDF page or an oversized picture into a PNG | `rasterize()` in `platform.mjs` |
| Start an empty project | `newProject(WS, name)` in `imports.mjs` (`/api/project/new?name=`, the + tile) |
| A folder name from a name the user typed | `slug()` in `app/viewer/slug.js` (server and viewer) |
| Rename a model with its folder; what must follow when a folder changes | `POST /api/rename`; `relocated()` in `server.mjs` (also used by `/api/move`) |
| Library and Projects: tiles, rows, sorting, a name typed in place | `createBrowse()` in `viewer/browse.js` |
| Find an installed tool or app, show a file, open a terminal, anything that differs between Mac and Windows | `platform.mjs` (picks `platform-mac.mjs` or `platform-win.mjs`): `findTool()`, `openTerminal()`, `openClaudeInstaller()`, `sketchupApp()`, `launchApp()`, `reveal()`, `isSystemFolder()` |
| Something only the app's own window can do (choose a folder, picture of the window) | `appWindow.postMessage()` in `main.js`; answered by `mac/main.swift` and `windows/main.cjs` |
| Is there a newer release; install it | `updateState()`, `startUpdate()` in `server.mjs` (`/api/update`); addresses in `paths.mjs` (`RELEASES_PAGE`, `RELEASES_API`, `CASK`) |
| The app's version | `VERSION` in `paths.mjs` (reads the `VERSION` file); the viewer gets it from `/api/info` |
| Import a file of any supported kind | `importFile()` in `imports.mjs` (one entry point for drop, CLI and Claude's tool; `to` = the tab: preview, library, projects) |
| Write the first `model.js` and `item.json` around an imported file | `importers/scaffold.mjs`; size and origin of a GLB: `importers/measure-glb.mjs` |
| A folder name nothing uses yet | `freeId()` in `imports.mjs` |
| Move an item or project between Library and Projects | `POST /api/move` in `server.mjs` |
| A reader for a closed format (licence, terms, install) | an entry in `PLUGINS` in `imports.mjs` |
| Something Claude should be able to do | a tool in `mcp.mjs` that calls an existing `/api` route |
| Tell Claude about something once, with the next message | `note()` / `importNotes()` in `imports.mjs`, `contextText()` in `server.mjs` |

## Viewer (`app/viewer/`)
| Need | Use |
|---|---|
| Geometry in a model | `kit.js` helpers (box, bb, pipe, run, disc, dome, tex, face, bake) |
| What an update replaces in older models | `UPGRADES` in `app/upgrades.mjs`: add an entry when a new feature makes old model code needless. With `line` the viewer asks the user on the model (`viewer/upgrade.js`, `/api/upgrade`); without it Claude offers it once in the chat |
| Give work to the open Claude Code session from a button | `createRequests()` in `app/requests.mjs` (`give(text)`), asked for by the plugin's `hooks/requests.js` (`GET /api/claude/next`). The text must be the app's own, never from a page or a model. No session: `openTerminal(dir, claude, support, [text])` |
| One file of a project or item with the library items it uses, and opening one safely | `pack()`, `look()`, `put()` in `app/share.mjs` (`/api/share`, `/api/shared`); its windows: `viewer/share.js` |
| Save a file in Downloads, never over another | `saveTo()` in `app/share.mjs` |
| Save the open model as a GLB file for another program | `modelGLB()` in `export.js` (`/api/export`, Claude's `export_glb`, `bin/viewer export`) |
| Which outside engineering tools Claude offers, with licence limits | `claude-plugin/skills/3d-viewainius/tools.md`; when to offer: its `SKILL.md` |
| Anything a model can call | `ctx` in `stage.js`; documented in `model.d.ts` and the plugin's `SKILL.md` (a test keeps them in step) |
| A floating panel that collapses, with a one-line summary in its header | `panel(id, title, body, { sum, folded })` in `main.js` |
| Floating cards the user drags, resizes, snaps and stacks (places and sizes remembered); the nearest free place | `createCards(area, dock, low)` and `near()` in `cards.js` (dock: a card with a home outside the area, Info); the control cards are built by `buildControls()` in `main.js` |
| Which heading a layer is listed under | the layer's `group` (`layer(key, name, { group })` in `stage.js`; underlays are `'plans'`) |
| A short message to the user | `toast(msg, ms)` in `main.js` |
| A modal (setup, plugins) | the `.pbox` / `.phd` markup and styles in `index.html` |
| How the interface looks (titles, colours, choices) | the rules in `docs/design-system.md` |
| Buttons, chips, colours | the CSS variables and `.chip`, `.hbtn` classes at the top of `index.html`: no new colours. On/off: `.cbx`; one of several: `.cbx.rd` (radio) |
| The visible surface under a screen point (raw hit) / with where it was made in model.js | `hitAt()` / `stage.pick()` in `stage.js` |
| A picture of the view | `stage.snapshot()` (current camera), `stage.snapshotView()` (a named view, state restored) |
| Selecting and drawing on the view (pointing at parts of the model), Measure, Move, Zoom to box: the tools of the bottom bar | `markup.js`; what belongs to one tool goes in its tray (`inTray()`), never in the bar: the bar keeps its size |
| Which button or gesture turns, moves, zooms (sets of controls) | `PRESETS`, `actionFor()` in `navigation.js`; the user picks one in Settings (`viewbar.js`) |
| Moving the camera from code | `stage.goView()` (a model's view), `lookFrom([x, y, z])` (whole model from a side), `fly(pos, target)`, `zoomToBox()`; never `ctl.setLookAt` directly |
| The point under the mouse, on a corner when near one | `stage.snapPoint()` |
| Which meshes are one part (chair, item, file) | `findParts()` in `parts.js`; `look.partOf(object)` |
| Something that plays from a start to an end (tile, play, scale, dates) | `ctx.timeline()`; `timeline.js` (arithmetic and tile), `stage.play(key, on)`, `stage.seek(key, moment)`. Motion that only repeats: `onFrame` |
| Doors, lids, drawers: arithmetic, symbols, handle | `moving.js`; declared with `ctx.hinge()` / `ctx.slide()`, moved with `stage.setMove(key, value)`; `look.js` puts them in place from outside |
| Section cut (filled faces, ghost), see-through, edges: put on from outside, `model.js` stays as it is | `look.js` (`stage.setCut()`, `setSee()`, `setEdges()`); `look.bare(fn)` for a picture without them |
| Views, Section and Display panels, view cube, saved views (`views.json` beside `model.js`, `/api/views`), Settings dialog | `viewbar.js` |
| The Elements list (used library items and imported files) and which one the user selected | `elements()` in `imports.mjs`, `buildElements()` in `viewer/main.js`, told to Claude by `elementText()` in `server.mjs` |
| A small picture of one imported file | `stage.picture()` |
| A blank sheet to sketch on (the napkin) | `napkin.js`, drawing by the `signature_pad` library; told to Claude by `napkinText()` in `server.mjs` |

## Outside the app
| Need | Use |
|---|---|
| Drive or check the running viewer from a terminal | `bin/viewer` |
| Install the Claude plugin, keep it at the app's version | `connect()` and `refresh()` in `app/claude-plugin.mjs` |
| Pass Claude Code's tool calls to the app (stdio to `/mcp`) | `claude-plugin/mcp/bridge.sh`, on Windows `windows/plugin/bridge.ps1`; its `.json` files are the answers while the app is closed (written by `UPDATE_PLUGIN=1 node --test test/plugin.test.mjs`) |
| Run every check | `bin/ci` |
| Make a fresh clone ready (git hooks, packages) | `bin/setup-dev`; `bin/session-start` does the hooks part by itself when Claude starts |
| Put a new release's version on the website (pull request) | `bin/update-website` |
| Which packages in `app/package.json` are not installed | `bin/missing-packages` (used by `bin/session-start` and `bin/ci`) |
| Development app / release app and .dmg | `mac/build.sh` / `mac/release.sh` |
| App icon with light and dark versions (macOS 26+) | `mac/AppIcon.icon/icon.json`, compiled by `mac/build.sh` from the owner's layers |
| First-launch help inside the .dmg (instructions, shortcut to Privacy & Security) | `mac/dmg/`; the shortcut's icon is drawn and set by `mac/shortcut-icon.swift` |
