# 3D Viewainius: quick 3D sketching with Claude Code

A macOS app (`3D Viewainius.app`) that shows the 3D model Claude Code is editing and reloads it on every save.
Background and goals: `docs/private/brief.md` (the owner's private notes, not part of this repository: see Records).

## Layout

| Path | What |
|---|---|
| `app/server.mjs` | Local server on 127.0.0.1:7733: serves the viewer and the workspace, watches files, pushes reloads. Refuses requests from other websites (Host/Origin check) |
| `app/paths.mjs` | Where things live. **App and workspace are separate**: the workspace is `$VIEWAINIUS_WORKSPACE`, else the folder chosen in the setup panel (`~/Library/Application Support/3D Viewainius/config.json`), else `workspace/` here when running from source, else `~/Documents/3D Viewainius`. `scaffold()` sets up a new one with `app/starter/` |
| `app/mcp.mjs` | Claude Code's tools (MCP over HTTP at `/mcp`): workspace, open, status, screenshot, window, set_view/control/layer, marks, upgrades, import |
| `claude-plugin/`, `.claude-plugin/marketplace.json` | The Claude Code plugin other users install from the setup panel ("Claude" button): the MCP connection (`mcp/bridge.sh`, which passes messages to the app's `/mcp`), its own `README.md` (the text of the directory listing: say there everything the plugin runs and sends), the model skill (`skills/3d-viewainius/SKILL.md`, keep it in step with the rules below) and the prompt hook (`/api/hook`) |
| `app/viewer/` | The viewer: `stage.js` (3D stage, shared look, loader, model `ctx`), `kit.js` (geometry helpers), `main.js` (tabs, panels, live reload, drop, setup), `markup.js` (the bottom bar: select, draw, measure), `viewbar.js` (Views, view cube, saved views, Section, Display, Settings), `look.js` (section cut, see-through, edges, explode, hidden parts), `parts.js` (which meshes are one part), `moving.js` (doors and drawers: symbols, handle), `timeline.js` (the tile for a model that plays over time), `navigation.js` (mouse and trackpad controls), `napkin.js` (the napkin sketch sheet), `export.js` (the open model as a GLB file), `share.js` (the Share window and the question before a shared model opens), `upgrade.js` (the line on an older model), `browse.js` (the Library and Projects tabs), `slug.js` (folder names), `three.js` (Three wrapper), `model.d.ts` (types for model.js) |
| `app/package.json` → `node_modules/` | All libraries come from npm, pinned: Three.js **0.187.0** (importmap in `index.html`, wrapped by `app/viewer/three.js`), camera-controls (yomotsu, MIT), signature_pad (napkin drawing, MIT), and the importers' packages. **Run `npm install` in `app/` after cloning.** Nothing is vendored |
| `app/imports.mjs`, `app/importers/` | `imports.mjs`: one entry for every import (drop, CLI, Claude's tool) and the Plugins list. Importers: `dxf.mjs` (DWG/DXF plan → underlay), `step.mjs` (STEP → library item, occt-import-js), `glb.mjs` (GLB writer, glTF-Transform), `skp_preflight.rb` (SketchUp report, runs inside SketchUp) |
| `app/claude-plugin.mjs` | Installs the Claude plugin and, after an update of the app, brings it to the same version |
| `app/updates.mjs` | The Homebrew way to update the installed app, and what it says when that fails |
| `app/share.mjs` | One file (`.vwns`, a zip) of a project or library item with the items it uses, and opening one. **A model from somebody else is code**: nothing of it is written or run before the user's yes, and files that give Claude orders (`CLAUDE.md`, `.claude/`) are never packed or written |
| `app/upgrades.mjs` | What a newer app replaces in older models. **A feature that makes code in models needless gets an entry here**, and the skill stops teaching the old way |
| `app/requests.mjs` | Gives the open Claude Code session work from a button in the app; the plugin's `hooks/requests.js` picks it up. **Only the app's own texts, only after a press** |
| `app/platform.mjs` | **What differs between systems**: picks `platform-mac.mjs` or `platform-win.mjs` (where tools and settings are, Finder/Explorer, terminal, PDF to picture). Same exports in both; `test/platform.test.mjs` checks it |
| `windows/` | The Windows app: `main.cjs` (Electron window, the counterpart of `mac/main.swift`), `build.mjs` (installer into `dist/`), `plugin/` (makes the Windows copy of the Claude plugin: PowerShell in place of `sh`). `.github/workflows/windows.yml` runs the tests on Windows, builds the app, starts it and keeps a picture of its window |
| `app/starter/` | What a new workspace starts with: library items (`items/`) and a sample project (`projects/`). All generic, no brands |
| `app/test/`, `bin/ci`, `.githooks/`, `.github/workflows/ci.yml` | Tests and the checks (see How we work) |
| `.github/workflows/virustotal.yml` | Scans each published release's .dmg on VirusTotal and links the report in the release notes |
| `docs/` | `inventory.md` (what exists: read before building), `design-system.md` (how the interface looks: read before any UI change; **no all caps**), `bugs.md`, `decisions/`. `docs/private/` (not in the repository; a link to the owner's private notes): `devlog.md`, `future.md` (parked ideas), `audits/`, `brief.md` |
| `assets/icon/` | App icon package from the owner (light + dark). **Don't edit these files**; its README says which file goes where |
| `mac/` | Swift shell (`main.swift`); `build.sh` builds the development app `3D Viewainius.app` (not committed), `release.sh` the self-contained app and .dmg in `dist/` |
| `packaging/homebrew/` | The Homebrew cask, kept in step by `release.sh` |
| `bin/viewer` | CLI to drive and check the viewer (below) |
| `workspace/library/items/<id>/` | Library items: `model.js`, `item.json`, optional `model.glb`, `thumb.png` (generated) |
| `workspace/library/skins/` | Brand control sets for export. Not built yet |
| `workspace/projects/<id>/` | Projects: `model.js` + `project.json`, placing library items |
| `Library/`, `Projects/` | On the owner's Macs only, not in the repository: **originals from claude.ai. Read only: never edit, move or delete.** |

## How we work (rules; adopted 2026-12-17 from the owner's other projects)

The owner is not a developer. Explain the why, flag bad ideas directly, ask when a requirement is unclear.

1. **Never push to `main`, never merge.** Push `dev`, open a pull request, stop: the owner merges on GitHub. Also never: force-push, `--no-verify`, `gh pr merge`. Enforced by `.githooks/pre-push` and the deny list in `.claude/settings.json` (it stops a merge that names `3d-viewainius`; without the name only this rule stops it). **Exception (owner, 2026-12-24):** in `vaiarla/viewainius-website` and `vaiarla/homebrew-tap` Claude merges its own pull requests, after its checks, always with `-R <repo>`. If something blocks you, that is it working: stop and tell the owner.
2. **Run `bin/ci` before every push** (the hook does too) and put its last line in the pull request. The owner does not run checks; a gate a non-developer has to remember does not run.
3. **Never silence a failing check.** No `eslint-disable` without a reason, no loosened or deleted test, no skipped step. A failing test is either a real regression (fix the code) or a wrong test (say why, then change it).
4. **Reuse before you build.** Read `docs/inventory.md` and search the code before adding a file, helper, style or dependency. Use a maintained library before writing a tool (check it fits Three 0.187). A second copy of something that exists is a defect. Add new shared things to the inventory.
5. **Prove it the way a user reaches it.** After a change: `status`, then a screenshot you actually look at. A pull request says what was opened, clicked and seen, or says "not checked in the app" and why. Passing checks are not that proof.
6. **Investigate before you diagnose.** No "probably" in a conclusion: check first. Check a surprising result against a second source before writing it down. Say whether a fix removes the cause or only the symptom.
7. **One concern per change.** No "while I'm here" edits. If a speculative fix did not help, revert it before trying the next.
8. **Comments and docs must be true.** When a comment and the code disagree, the comment is the defect: fix it in the same change. Do not write what is "not built yet" into code comments.
9. **Keep code for one system in its place**: `mac/` and `app/platform-mac.mjs`, `windows/` and `app/platform-win.mjs` (decisions `docs/decisions/001-stack.md`, `003-windows.md`). A change to one platform file needs its counterpart in the other. A change to a plugin script (`tell-app.sh`, `bridge.sh`) needs its `.ps1` in `windows/plugin/` too.
10. **Never delete the user's work.** Library items and projects go to `.trash/`; the owner's originals in `Library/` and `Projects/` are read-only.
11. **One code review per pull request, then stop** (adopted 2026-12-18 from the owner's other projects). Every pull request with code gets one review (`/code-review`) before it is called ready; say in the pull request what it found. Verify each finding, fix only those that are real and blocking (a privacy or data leak, loss of the user's work, a broken core flow, a broken safety gate), and write the rest into `docs/bugs.md` as OPEN with the reason. No second round because "the fixes are new code": only when a fix replaced the core logic and nobody can name what is still wrong, or when the owner asks. A docs-only pull request skips both `bin/ci` and the review.

12. **Mockup before any new UI element** (owner, 2026-12-21). Before building a new or reshaped panel, control, dialog or button, show the owner a mockup and wait for a yes. A local mockup goes in `~/Downloads/` (a clickable HTML file in the app's own colours, plus a screenshot you have looked at); if it has to be online, make it an artifact instead. Never put mockups in the repository.

**Records** (update in the same change, write each fact once):
- `CHANGELOG.md`: what changed for a user, per version, at most 12 lines.
- `docs/private/devlog.md` (private notes): decisions and lessons per session, at most 20 lines. Read the top entry at session start.
- `docs/bugs.md`: `BUG-NNN`, never deleted; a fix names its test.
- `docs/decisions/NNN-title.md`: one page for a choice that is expensive to reverse.
- Version: `VERSION` is the source (the app and its tools read it); `claude-plugin/.claude-plugin/plugin.json` must match (`bin/ci` checks). Bump inside the pull request whenever a new build will be handed to someone (the owner's installed app, a tester), so builds can be told apart by their number (owner, 2026-12-18). Never bump without a real change.

**Setup after cloning:** `bin/setup-dev` (installs packages, switches on the git hooks). On any Mac, `bin/session-start` (a SessionStart hook in `.claude/settings.json`) switches the git hooks on by itself and says when packages are missing. Claude's memory for this project and the private notes (`docs/private`) are shared between the owner's Macs through a separate private repository; `bin/session-start` makes the `docs/private` link when that repository is present.

## Rules for models

- **Units are metres.** Axes: x across, y up, z towards the viewer. The front faces +z.
- **Library item origin:** the centre of the front bottom edge (x centred, y = 0 at the base, front face at z = 0, body towards −z).
- **Models carry no UI and no brand.** No HTML, CSS, logos or fonts in `model.js`. They declare views, layers, labels and info, and the viewer (or an export skin) draws the controls.
- **No static `import` between models.** Use `ctx.place()` instead, so live reload sees changes.
- **Size from datasheets.** Put the numbers and their source in `item.json`, and mark guesses as guesses in `notes`.
- **Three.js is 0.187** (upgraded 2026-12-17, owner's decision). Models get it as `ctx.THREE`; never import Three in a model. Colour management is off and lights are scaled (see `app/viewer/three.js`, `stage.js`) to keep the 0.147 look: don't change those in passing.
- Use current Three names: `texture.colorSpace = THREE.SRGBColorSpace` (not `encoding`), `BufferGeometryUtils.mergeGeometries`.

### model.js contract

One copy only: `claude-plugin/skills/3d-viewainius/SKILL.md` (what Claude reads) and `app/viewer/model.d.ts` (exact types). `app/test/contract.test.mjs` fails when either falls behind `stage.js` or `kit.js`. Change the contract in all three in the same change.

## The owner's marks (select / draw)

In the viewer the owner can press **S** to select parts (shift-click adds) or **D** to draw arrows, circles and pen strokes.
The plugin's `UserPromptSubmit` hook hands Claude, once per change:
the model.js line where each part is created (with helper lines it went through), its layer, colour, position and size,
plus `workspace/.viewer/annotation.png`, a picture with the marks. **Read that picture** before editing.
Run `bin/viewer context` (without `--consume`) to read it again.

**Napkin (N):** a sheet floating over the model where the owner sketches what they want with five markers (black, red, blue, green, orange) and an eraser. The same hook hands Claude `workspace/.viewer/napkin.png` once per change. It is rough and not to scale: read it, say what you understand, ask about what you cannot tell, then build.

## Checking your own work (always do this after an edit)

The app must be open (`open "3D Viewainius.app"`), or run `node app/server.mjs` and open http://127.0.0.1:7733.

**Beside an installed app:** a file `.viewainius-dev` in this folder holding a port number (not committed; the owner's Macs use 7744) gives this development copy its own address, settings folder and app identity, so both can run at once. `bin/viewer` follows it. The Claude plugin's tools and hook always talk to the installed app (7733): in this repo use `bin/viewer`, and the project hook in `.claude/settings.json` hands over the marks from the development copy. Rebuild with `mac/build.sh` after adding or removing the file.

```sh
bin/viewer open library/items/brake-disc-caliper   # show it in the preview, prints the build status
bin/viewer status    # state ok|error, file:line of an error, size_m, triangles, warnings
bin/viewer shot      # writes workspace/.viewer/screenshot.png (current camera); `bin/viewer shot iso` for a named view
bin/viewer view side  # switch the preview to a named view, prints the camera
bin/viewer tab library   # preview | library | projects
bin/viewer window    # whole app window incl. UI and error banner -> workspace/.viewer/window.png (Mac app only)
bin/viewer list
bin/viewer control flow off   # set a model's toggle/choice/slider, or open a door (`control door true`); `bin/viewer layer dims on`
bin/viewer context   # what the owner selected or drew (see below)
bin/viewer import-step <file.stp> <new-item-id> [--up z|y] [--name ".."] [--category ..]
```

After each change: run `status`, and if it reports an error, fix it before going further. Then take a `shot` and look at it. A failed build leaves the last good model on screen, so a screenshot alone does not prove the change worked.

## Importing CAD

**Drag and drop onto the app window** (owner's main workflow: a 2D layout first, then place equipment on it).
**The open tab decides where a file goes** (owner, 2026-12-22: only the user knows whether a model is a project or an element): Preview = the open project (a new one when none is open), Library = a new item (models only; a plan is refused with a message), Projects = a new project. Right-click a card to move it between Library and Projects (blocked while a project places the item).
- DWG/DXF → `imports/<name>/underlay.{json,bin}` in the open project (or a new project that already shows it). Place it in `model.js` with
  `await underlay('imports/<name>/underlay.json', { at: [x, 0, z], rot, only: [...layers], hide: [...], opacity })`: plan x → x, plan y → −z, metres, relative to the plan's lower-left corner (`meta.origin_m` keeps the drawing's own coordinates). Plan layers that were off in the drawing stay off.
- PNG/JPG/WebP/PDF (a scan, photo or PDF of a plan) → the same kind of underlay, as a picture flat on the ground. PDF: first page only. It has **no scale** (shown 10 m wide as a guess): find a written dimension, or tell the user the drawing has no dimensions and ask for one real length, marked (D) any way they like. Read the mark for what they mean (an arrow at a wall means that wall, corner to corner); ask for the number if it is missing. Then set `underlay(..., { width })` in metres. Steps: the skill's "A plan with no scale".
- **+ New project** (Projects tab) starts an empty project; the first plan or picture dropped into it becomes its model.
- SKP → SketchUp pre-flight report in `imports/<name>/` (redraw natively from its sizes). STEP and GLB → `model.glb`/`source.glb` with a starter `model.js`.
- The prompt hook tells Claude what was dropped (once). `node app/importers/dxf.mjs <file> <out-dir>` does the same by hand.
- **Plugins** (top bar): readers for closed formats with licence, terms and one-click install (Homebrew). Defined in `app/imports.mjs`. LibreDWG (GPL) reads DWG; keep it a separate tool the user installs, never bundled into the app.

- **STEP** (`.stp`/`.step`): `bin/viewer import-step`. Converted once to `model.glb` (written with glTF-Transform). Check `import-report.json` size against the datasheet. **Up axis varies by supplier** (default `--up z`; one supplier's sample needed `--up y`): confirm against a 2D view or datasheet. Budget 500 k triangles; refuses over 5 M without `--force`.
- **DXF**: 2D only. Supplier DXFs often include an A4 frame (210 × 297), so measure the part, not the sheet. Use for dimension checks or as an underlay.
- **DWG**: use the DXF the supplier also offers.
- **SketchUp** (`.skp`): `bin/viewer skp-report <file.skp>` runs a read-only pre-flight inside SketchUp 2027 (trial installed, owner 2026-12-17) on a copy: faces, edges, components, hidden objects, tags, units, and sizes of top-level objects and components. User-submitted models can be huge or broken, so never import without that report. Report sizes are [x, y, z] with z up (SketchUp's own axes; fixed 2026-12-17: earlier reports swapped y and z, which made a z-up model look y-up).

## Releasing (for other people)

0. Start a new Claude Code session with the Claude Code version of that day and press "Go to Claude" twice: it must bring that window forward, not open another (BUG-019). Claude Code updates itself, so an old session proves nothing.
1. Bump `VERSION` (and `claude-plugin/.claude-plugin/plugin.json` `version` when the plugin changed: installed plugins only update on a new version).
2. `./mac/release.sh`: builds `dist/3D Viewainius.app` (self-contained: bundled Node.js, app code, plugin; Apple Silicon) and `dist/3D-Viewainius-<v>.dmg`, and updates `packaging/homebrew/3d-viewainius.rb`. It opens the .dmg and starts the app from it (`mac/check-dmg.sh`), and stops when that fails (BUG-022).
   **Windows:** run the `windows` workflow on the commit of the release and download its `installer` artifact into `dist/` **after** `mac/release.sh` (which empties that folder): `3D-Viewainius-Setup-<v>.exe` and the same file as `3D-Viewainius-Setup.exe` (fixed name for the website).
3. Publishing (each step needs the owner's yes): a GitHub release tagged `v<version>` with **both** .dmg files and both .exe files from `dist/` (`gh release create`): `3D-Viewainius-<v>.dmg` (the cask uses it) and `3D-Viewainius.dmg` (same file, fixed name: `releases/latest/download/3D-Viewainius.dmg` is the website's download button); the VirusTotal job (`.github/workflows/virustotal.yml`, secret `VT_API_KEY`) then scans it and appends the report link to the notes: check it ran. Download the public `releases/latest/download/3D-Viewainius.dmg` and run `mac/check-dmg.sh` on it: a matching checksum does not prove that a file opens. Then the cask copied to `vaiarla/homebrew-tap` (`Casks/3d-viewainius.rb`) through a pull request there; check it first with `brew style` and `brew audit --online` (Homebrew 7 loads a third-party tap only when trusted: test with `XDG_CONFIG_HOME` set to a scratch folder so the owner's trust settings stay untouched). Then the website: `bin/update-website` puts the version in `index.html`, `llms.txt` and the sitemap date and opens a pull request in `vaiarla/viewainius-website` (`--dry-run` only shows the change); the merge into `main` there (Claude's, see rule 1) publishes the site by itself (Cloudflare Workers Builds): check that viewainius.com shows the new version. Not signed or notarized yet (needs an Apple Developer account), so users confirm once in Privacy & Security.
4. Donate link: `DONATE_URL` in `app/paths.mjs`; the setup panel and `README.md` show it.
5. Updates: the app reads the newest GitHub release (`RELEASES_API` in `app/paths.mjs`) and shows a button in the top bar. The button upgrades through Homebrew when the app came from there (publish the cask first, or it falls back), else it downloads the release's .dmg (Windows: the .exe). Without an installer for the user's system in the release, no button. The release tag must be the version (`v0.3.0`).

`mac/build.sh` stays the development build: it runs the code in this folder with the system's Node.js.

## Not built yet (in order)

1. First brand skin + export to a static folder for the website
2. Pick one area of a plan ("use only this part"), snapping when placing items
3. SketchUp geometry import without SketchUp (C SDK, BUG-001); connection points for routing, parametric layouts
4. Public release: first GitHub release, signing, Homebrew tap (see Releasing)
5. Soon after 4 (owner, 2026-12-18): list the plugin in Anthropic's plugin directory. Brief: `docs/private/future.md`

Parked ideas with a short brief each: `docs/private/future.md` (first: a text box in the app that sends a message to Claude Code).
