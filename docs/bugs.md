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
