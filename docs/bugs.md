# Bugs

Every bug gets a number and stays here for good: a fixed bug is marked FIXED with the date, never deleted.
A fix names the test that now covers it, or says why there is none.

Format: `## BUG-NNN — title`, then `Status: OPEN | FIXED date · Severity: low | medium | high · Found: date`,
then Symptom, Cause (file and function), Fix, Test.

## BUG-001 — SketchUp drop waits forever on SketchUp's welcome window
Status: OPEN · Severity: medium · Found: 2026-12-17
- **Symptom:** dropping a `.skp` starts SketchUp, which shows its welcome window; the check script never runs and the import fails after 10 minutes.
- **Cause:** SketchUp runs `-RubyStartup` scripts only after a template is picked (`app/imports.mjs`, `skpReport`). Closing the window quits SketchUp.
- **Mitigation (2026-12-17):** after 40 s the app says "pick any template". Not a fix.
- **Real fix:** read `.skp` without SketchUp (SketchUp C SDK; needs the owner's Trimble developer account).

## BUG-002 — SketchUp report sizes had y and z swapped
Status: FIXED 2026-12-17 · Severity: high · Found: 2026-12-17 (code review)
- **Symptom:** reports showed thin slabs as thin in y, so models looked y-up.
- **Cause:** `size()` in `app/importers/skp_preflight.rb` returned width, depth, height; SketchUp's own order is width (x), height (y), depth (z, up).
- **Fix:** return x, y, z. **Test:** none (needs SketchUp); reports written before 2026-12-17 predate the fix.

## BUG-003 — a screenshot of a named view changed the user's layers and controls
Status: FIXED 2026-12-17 · Severity: medium · Found: 2026-12-17 (code review)
- **Cause:** `snapshot({view})` ran the view's `go()` and restored only the camera (`app/viewer/stage.js`).
- **Fix:** `snapshotView()` restores controls, layers and camera; thumbnails move the camera only. **Test:** none yet (needs a browser).

## BUG-004 — 3DFACE entities vanished from imported plans
Status: FIXED 2026-12-17 · Severity: medium · Found: 2026-12-17 (code review)
- **Cause:** dxf-parser keeps 3DFACE corners in `vertices`, the importer read `points` (`app/importers/dxf.mjs`).
- **Test:** `app/test/dxf.test.mjs`.

## BUG-005 — App icon shows a dark prompt on a dark tile (macOS 26 and later, dark icon style)
Status: FIXED 2026-12-18 · Severity: low · Found: 2026-12-18 (owner, on a second Mac)
- **Cause:** the app shipped only a classic `.icns`. With the dark icon
style macOS darkens a light background by itself and leaves the artwork alone, so the dark `>_` vanished.
- **Fix (removes the cause):** the builds compile `mac/AppIcon.icon` (light and dark versions from the owner's layers)
into `Assets.car` and set `CFBundleIconName`.
- **Check:** no automated test; the icon macOS returns for the built app
was rendered before and after (dark tile with a yellow prompt after). Not looked at in Finder on the second Mac yet.

## BUG-006 — Two dead links in the Plugins panel
Status: FIXED 2026-12-18 · Severity: low · Found: 2026-12-18 (owner, packaged app on a second Mac)
- **Cause:** Trimble moved its pages: the SketchUp C SDK download page and the SketchUp licence terms both answered 404 (`PLUGINS` in `app/imports.mjs`).
- **Fix:** SDK → `extensions.sketchup.com/sketchup-sdk` (linked from developer.sketchup.com); terms → `trimble.com/en/legal/offering-terms/terms` (linked from the SketchUp download page). Both answer 200.
- **Check:** by request, 2026-12-18. No test: a test that calls other companies' websites would fail for reasons that are not ours.

## BUG-007 — The Claude button could stay on "working…" for good
Status: FIXED 2026-12-18 · Severity: low · Found: 2026-12-18
- **Symptom:** inferred from the owner's test on the second Mac, not seen stuck: the button showed "working…" without a model name, in a Claude Code session opened before the plugin was updated.
- **Cause:** such a session still runs the older plugin, which reports "a message was sent" (`/api/hook`, without `v=2`) and never "finished". `claudeEvent()` in `app/server.mjs` kept that "working" for as long as the session lived.
- **Fix:** removes the symptom, not the cause: `claudeNow()` drops a "working" that no newer event has confirmed after 90 seconds. On such a session the star now stops early during a long turn. The cause goes away when Claude Code is restarted after "Reinstall".
- **Test:** `Claude activity: …` in `app/test/server.test.mjs` (fails when the expiry line is removed; also checks that a confirmed session keeps "working").

## BUG-008 — "Waiting for you" ends too early or too late
Status: OPEN (narrowed 2026-12-21) · Severity: low · Found: 2026-12-18 (code review)
- **Symptom:** the Claude button leaves "waiting for you" while a permission question is still open (another tool finished meanwhile), or keeps it after an approved command failed, or until an approved long command finishes.
- **Cause:** `claudeEvent()` in `app/server.mjs` ends a wait on any `PostToolUse`. Claude Code's `PermissionRequest` carries no tool call id to match, no hook reports the answer, and a failed tool sends `PostToolUseFailure`, which the - **Narrowed (2026-12-21):** the plugin now sends the tool's name and hooks `PostToolUseFailure`. A wait ends only when a tool of the same name as the one that asked finishes or fails, so another tool finishing no longer ends it, and an approved command that fails ends it. Test: `Claude activity: working, waiting, finished, usage limit; other folders are ignored` in `app/test/server.test.mjs`.
- **Narrowed (2026-12-21):** the plugin now sends the tool's name and hooks `PostToolUseFailure`. A wait ends only when a tool of the same name as the one that asked finishes or fails, so another tool finishing no longer ends it, and an approved command that fails ends it. Test: `Claude activity: working, waiting, finished, usage limit; other folders are ignored` in `app/test/server.test.mjs`.
- **Still open:** Claude Code gives the question no call id (documented: `PermissionRequest` has `tool_name` but no `tool_use_id`) and no hook reports the answer. So another call of the same tool can still end a wait, and after a denied question the button says "waiting" until a tool of that name finishes or the turn ends. That error is the safer one: a wrong "waiting" costs a look; a wrong "working" hides a question Claude is stuck on.

## BUG-009 — The Claude button can show a session that is gone
Status: FIXED 2026-12-21 · Severity: low · Found: 2026-12-18 (code review)
- **Symptom:** with two Claude Code sessions in one workspace, closing one without a proper exit can leave "working…" on, or drop the live session's state; a tool report arriving after a session ended can bring it back as "working…".
- **Cause:** the 20-second sweep in `app/server.mjs` compares only the number of sessions followed with the number of `claude` processes found, and `claudeEvent()` accepts a late `PostToolUse` for a session it no lo- **Fix:** the plugin's hook script finds its Claude Code process (it walks up the parent processes to the one named `claude`) and sends its id. The app drops a session as soon as that process is gone, checked every time the button's state is read. A tool report for a session that ended is ignored for 10 minutes, unless the session starts again. Sessions on an older plugin (no process id) keep the old count-based sweep.
- **Fix:** the plugin's hook script finds its Claude Code process (it walks up the parent processes to the one named `claude`) and sends its id. The app drops a session as soon as that process is gone, checked every time the button's state is read. A tool report for a session that ended is ignored for 10 minutes, unless the session starts again. Sessions on an older plugin (no process id) keep the old count-based sweep.
- **Test:** `Claude activity: ...` (a session whose process is gone is not shown; a tool report after the end does not bring it back) and `the plugin hook script passes on only what the app needs` (the id is a number) in `app/test/server.test.mjs`.

## BUG-010 — The plugin's hook script could pass on tool data, and failed in a folder with a quote in its name
Status: FIXED 2026-12-18 · Severity: medium · Found: 2026-12-18 (code review)
- **Symptom:** a tool input or result holding a key named `error`, `model` or `tool_use_id` reached the app; in a workspace whose path contains `"` nothing reached the app at all (no marks, no napkin, no button state).
- **Cause:** `claude-plugin/hooks/tell-app.sh` picked its fields anywhere in the hook's input and stopped at the first `"` inside a value.
- **Fix:** the input is cut at the first field that holds a message or tool data before the five fields are picked; values may hold escaped characters.
- **Test:** `the plugin hook script passes on only what the app needs` in `app/test/server.test.mjs`.

## BUG-011 — A model's own setLayer() during its build changes the previous model, not the new one
Status: FIXED 2026-12-21 · Severity: medium · Found: 2026-12-21 (testing the control cards)
- **Symptom:** a model that hides a layer while it builds (`setLayer('plan_gf', false)` at the end of `build`) shows that layer anyway on a fresh start; on a reload it can look right only because the previous model got the change and its layer state was carried over.
- **Cause:** `ctx.setLayer` in `app/viewer/stage.js` calls the stage's `setLayer()`, which looks the key up in the model on screen (`model`), not in the one being built (`m`).
- **Fix:** `ctx.setLayer` passes the model being built (`m`) to the stage's `setLayer()`. A reload still keeps the layers the user switched.
- **Test:** `a model's setLayer() changes the model being built, not the one on screen (BUG-011)` in `app/test/contract.test.mjs` (reads the code: the viewer needs a browser). Checked in headless Chrome: a fresh start of the Avola project hides its plans and Sub 4.

## BUG-012 — Every drag on the model starts with a raycast of the whole model
Status: FIXED 2026-12-21 · Severity: low · Found: 2026-12-21 (code review of turning around the spot under the mouse)
- **Symptom:** on a very large model (an imported STEP near the 500 k triangle budget, or more) the start of each turn may lag by tens of milliseconds.
- **Cause:** `hitAt()` in `app/viewer/stage.js` runs on every left mouse-down to find the turning point, and Three's raycaster tests every triangle (no acceleration structure).
- **Fix:** meshes of 20 000 triangles or more get a BVH (`three-mesh-bvh` 0.10.1, MIT) right after the model is on screen (`speedUpPicking()` in `stage.js`). Measured in headless Chrome on a 998 000-triangle mesh: a pick took 31.6 ms before, 0.22 ms after; making the BVH takes 164 ms once per load.
- **Test:** `large meshes get a BVH after loading, from a pinned three-mesh-bvh in the importmap (BUG-012)` in `app/test/contract.test.mjs`.

## BUG-013 — The search for old model code can miss a model, or offer something needless
Status: OPEN · Severity: low · Found: 2026-12-22 (code review of pull request #18)
- **Symptom:** (a) a project that places an item whose door already opens can get the offer to make doors open; (b) a model with a function of its own called `hinge` or `slide`, or with one part that already moves, gets no offer for its other doors; (c) a section cut switched by a `toggle` or `choice` instead of a `slider` is not found.
- **Cause:** `UPGRADES` in `app/upgrades.mjs` looks for words in the `model.js` of the open model only.
- **Why open:** Claude reads the model and asks before it changes anything, so the cost is one needless or missing sentence. None of the owner's 15 models had case (b) or (c) on 2026-12-22.
- **Idea:** leave out words inside `place()` calls; count only `hinge`/`slide` taken from `ctx`; accept `toggle(` and `choice(` beside `slider(`.

## BUG-014 — What was offered for a model is remembered by its folder name
Status: OPEN · Severity: low · Found: 2026-12-22 (code review of pull request #18)
- **Symptom:** a model moved between Library and Projects gets the same offer a second time; a new model with the folder name of a trashed one gets none.
- **Cause:** `.viewer/upgrades.json` is keyed by path; `/api/move` and `/api/delete` in `app/server.mjs` do not update it.
- **Why open:** nothing is lost or changed, and "bring this model up to date" always lists everything.
- **Idea:** rename the key in `/api/move`, drop it in `/api/delete`.

## BUG-015 — An update of the app does not update the Claude plugin
Status: FIXED 2026-12-23 · Severity: medium · Found: 2026-12-22 (code review of pull request #19)
- **Symptom:** after an update, Claude Code keeps the plugin (skill, hooks, connection) of the version that was installed with the Claude button. Nothing tells the user.
- **Cause:** the app copies its plugin to `Application Support/3D Viewainius/claude-marketplace` only in `/api/setup/connect` (`app/server.mjs`), which runs on a click on Connect or Reinstall.
- **Fix:** at each start the installed app compares the version of the plugin it installed with its own, and brings it to the same version in the background (`refresh()` in `app/claude-plugin.mjs`). Claude Code uses it after its next start.
- **Test:** `after an update of the app, the plugin it installed follows; one the user removed stays away` in `app/test/plugin.test.mjs`.

## BUG-016 — Windows: Claude has no tools when the app was closed at the start of the session
Status: FIXED 2026-12-23 · Severity: medium · Found: 2026-12-23 (building the Windows version)
- **Symptom:** start Claude Code on Windows with the app closed, open the app later: the viewainius tools are missing until `/mcp` reconnects or Claude Code restarts. Not yet checked on a real Windows PC.
- **Cause:** the Windows copy of the plugin (`windows/plugin/make.mjs`) names the app's address directly. The Mac's `mcp/bridge.sh` needs `sh`, which Windows does not have.
- **Fix:** `windows/plugin/bridge.ps1` does on Windows what `mcp/bridge.sh` does on the Mac. Not the app's own program as first planned: a running copy of it would stand in the way of the installer.
- **Test:** the `bridge.ps1: …` tests in `app/test/plugin.test.mjs`, on Windows (GitHub).

## BUG-017 — Windows: smaller faults from the code review of pull request #20
Status: FIXED 2026-12-23 · Severity: low · Found: 2026-12-23 (code review; from reading the code, not seen on a PC yet)
- **Saving a view rebuilds the open model**, which clears a measurement: the watcher's ignore pattern in `useWorkspace()` (`app/server.mjs`) looks for `/`, Windows gives `\`. Convert first, then test.
- **"Go to Claude" does not restore a minimized terminal** but says it worked: `activateApp()` in `app/platform-win.mjs` only moves the focus.
- **A picture of a minimized app window** can be empty or time out: `windows/main.cjs` does not check `capturePage()`.
- **"Update" can appear for a release without a Windows installer**: `updateState()` compares only versions. Matters once a Windows version is public.
- **A finished SketchUp report can be called failed** when SketchUp still holds the temporary copy: `skpReport()` in `app/imports.mjs` deletes it at once.
- **Fix:** all five. The watcher converts the path first; `activateApp()` restores a minimized window; `main.cjs` shows a minimized window for a moment to photograph it; `updateState()` offers an update only when the release has an installer for this system; `skpReport()` deletes its copy later and does not care if it fails.
- **Test:** `Windows: a minimized window comes back …` and the update check inside `a workspace folder that disappears …` in `app/test/platform.test.mjs`. The view, the photo and SketchUp have no test.

## BUG-018 — Info panel: values break over several lines beside a long name
Status: FIXED 2026-12-23 · Severity: low · Found: 2026-12-23 (a picture for the website)
- **Symptom:** "700 × 900 mm" stood on four lines when another row had a long name such as "Heat lost through the doorway".
- **Cause:** the column of the names took all the width it wanted (`#info dl` in `app/viewer/index.html`).
- **Fix:** the names get at most 55 % of the width and break instead. No test: checked in a picture.

## BUG-019 — "Go to Claude" opens a new Terminal window with each click
Status: FIXED 2026-12-23 · Severity: high · Found: 2026-12-23 (owner, on 0.2.21; 0.2.25 has it too)
- **Symptom:** Mac, Claude Code 2.1.357: each click starts another Claude Code, and the status on the button goes back to "none" within 20 seconds while a session runs.
- **Cause:** `claudeSessions()` knew Claude Code only by the name of its program file, `claude`. From 2.1.357 on that file is called after its version (`versions/2.1.357`). The button and the cleanup of ended sessions both use this list.
- **Fix:** `claudeCodeIn()` in `app/platform-mac.mjs` goes by the file name or by the command, and counts the processes that the plugin's hooks named whatever they are called.
- **Left open:** without the plugin, a future change of both names would bring it back. Windows still goes by `claude.exe` only; 2.1.357 is not checked there.
- **Test:** the two `Mac: …` tests on Claude Code in `app/test/platform.test.mjs`.

## BUG-020 — "Go to Claude" can still start a second Claude Code in two rare cases
Status: OPEN · Severity: medium on Windows, low on Mac · Found: 2026-12-23 (code review of pull request #23; from reading the code, not seen)
- **Windows, session unknown:** Windows does not tell in which folder a session works, so only sessions that the plugin's hooks reported count, and that list is empty after a restart of the app. An idle Claude Code is then "not running" until its next message. Without the plugin this is so on every click.
- **The list of processes fails** (PowerShell or `ps` gives an error or takes too long): `claudeSessions()` returns an empty list, which reads as "none runs". The status goes out and a click starts a new session.
- **Why open:** both are older than BUG-019 and rare for a user with the plugin. The first needs a decision: when Claude Code runs in an unknown folder, say so or start a new one?
- **Direction:** let a failed list be an error and skip that round; a separate answer "running, folder unknown" for the button.

## BUG-021 — The tests on GitHub once did not end
Status: OPEN · Severity: low · Found: 2026-12-23 (pull request #25, run 51326327031, first attempt)
- **Symptom:** `node --test test/` stopped after the last test of `platform.test.mjs`; GitHub cancelled it at the 10-minute limit. The second attempt of the same commit passed.
- **Not repeated:** 5 full runs and 18 runs of `plugin.test.mjs` under load on the owner's Mac all ended.
- **Cause:** not known. The log does not name a test: either `platform.test.mjs` did not exit, or `plugin.test.mjs`, which comes next, did not end.
- **Why it matters:** if it is the test of `bridge.sh`, the connection to Claude could hang for a user too.
- **Second time (2026-12-28, pull request #29, run 52358416138):** the same place. Both times GitHub found two `node` processes left and no `sh` or `curl`, so `bridge.sh` itself was not running any more. The process numbers fit `platform.test.mjs` or `plugin.test.mjs`, not clearly one of them.
- **Not repeated on Linux either:** 12 full runs, 5 of `platform` and 8 of `plugin` alone, in Docker with Node 26.15.1.
- **Now:** `ci.yml` interrupts the run after 3 minutes, and node then prints which file was still running (tried with a file that stays open and a test that never ends). `--test-timeout` ends neither. The cause is still open: read the name in the log of the next one.

## BUG-022 — The published 0.2.28 disk image does not open, and the update button hid the reason
Status: FIXED in 0.2.29 · Severity: high · Found: 2026-12-24 (owner: the button downloaded the .dmg instead of an update)
- **Symptom:** Homebrew and Finder cannot open `3D-Viewainius-0.2.28.dmg` (`hdiutil` error 3840). The button then downloaded the same damaged file in the browser, and said nothing about the failure.
- **Cause of the damage:** not known. The table of contents at the end of the image ends in zeros, already in the file `hdiutil create` wrote in `dist/`; it gave no error. A new image from the same app is good.
- **Why it was published:** the release compared checksums (upload = local file) and never opened the image.
- **Cause of the silence:** `doUpdate()` in `server.mjs` ignored the result and the output of `brew upgrade`.
- **Fix:** `mac/check-dmg.sh` opens the image, compares the app and starts it; `mac/release.sh` stops when that fails (the damage itself can come back, a damaged release cannot pass). `app/updates.mjs` keeps Homebrew's message in the log and shows it; no download after a failure.
- **Tests:** `updates.test.mjs`; `mac/check-dmg.sh` refuses the damaged 0.2.28 file.

## BUG-023 — A choice whose keys are numbers shows nothing selected after Claude sets it
Status: OPEN · Severity: low · Found: 2026-12-28
- **Symptom:** with `choice('flood', …, [['0', 'None'], ['50', '1-in-50-year']])`, `bin/viewer control flood 50` leaves every line of that group unselected. A click by the user works.
- **Cause:** the `control` message in `app/viewer/main.js` turns "50" into a number, and `syncControls()` compares it with the text "50". The model's own function gets the number too.
- **Why open:** found while restyling the Options panel, not part of that change. **Test:** none yet (needs a browser).

## BUG-024 — A picture of a named view can pause or start the timeline
Status: OPEN · Severity: low · Found: 2026-12-28 (code review)
- **Symptom:** a view whose own code moves the timeline leaves it paused (or playing) after Claude took a picture of that view.
- **Cause:** `snapshotView()` in `app/viewer/stage.js` puts back values, not whether the timeline plays. **Why open:** no model has such a view. **Test:** none.

## BUG-025 — Moments before zero read badly on the timeline
Status: OPEN · Severity: low · Found: 2026-12-28 (code review)
- **Symptom:** with a negative `start`, 1.5 hours before zero reads "-2 h -30 min".
- **Cause:** `span()` and `moment()` in `app/viewer/timeline.js` round negative numbers down. **Why open:** no model starts before zero. **Test:** none.

## BUG-026 — In a narrow window the right column covers the end of the timeline tile
Status: FIXED 2026-12-29 · Severity: low · Found: 2026-12-28 (code review)
- **Symptom:** under about 1100 px, a long Info card or the Elements list lies over the speed and still buttons.
- **Cause:** the tile is centred and up to 600 px wide (`#timeline` in `app/viewer/index.html`). **Way around:** drag the tile, or make the window wider. **Test:** none.
- **Fix (0.2.36):** the tile gets narrower, then moves, and no card covers another (`arrange()` in `app/viewer/cards.js`). **Test:** `app/test/cards.test.mjs`; windows from 900 × 600 checked in Chrome.

## BUG-027 — A shared model misses library items whose ids stand only in a data file
Status: OPEN · Severity: low · Found: 2026-12-28 (code review)
- **Symptom:** the Share window does not list such an item, and the project fails to build for the person who gets the file. None of the owner's projects do this.
- **Cause:** `placed()` in `app/share.mjs` reads the ids in `model.js` (whole, or as the start of a text: `'chair-' + kind`). **Way around:** write the ids in `model.js`; the skill says so. **Test:** none.

## BUG-028 — Memory grows with every save while the window is hidden
Status: FIXED (0.2.33) · Severity: high · Found: 2026-12-28 (GitHub issue #28: 15.7 GB after about 8 hours)
- **Symptom:** the page process of the Mac app grows while Claude saves a model that has pictures in it, and shrinks again some time after the last save. Measured with a 13 MB room scan and a hidden window: 0.6 GB to 2.0 and 2.7 GB in 18 saves. Visible window: flat.
- **Cause:** pictures in a GLB arrive as `ImageBitmap`. `dispose()` in `app/viewer/stage.js` freed the texture but not the picture; the browser does that late by itself, later still while hidden.
- **Fix:** `dispose()` closes them. Same test: 0.65 GB after 36 saves.
- **Not proven:** the 15.7 GB itself was never repeated, and it held other kinds of memory too. If it comes back: note the model, the window (hidden or not) and `footprint -p <page process>`.
- **What remains:** with the scan itself on screen the memory still goes up and down between 1.0 and 1.6 GB, without piling up (36 saves). When a window is shown again after 24 hidden saves it was at 2.1 GB a few seconds later; not looked into. `saveThumb()` in `main.js` waits for a drawn frame, so the card pictures of all those saves may be made at once.
- **Tried, no effect:** freeing a build that failed halfway. Models with thousands of repeated parts do not grow.
- **Test:** `app/test/contract.test.mjs` (BUG-028) checks that the line is there, not the memory.
