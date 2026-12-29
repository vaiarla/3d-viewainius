# Changelog

What changed for someone using the app, newest first. One entry per version, at most 12 lines each.
Why something was decided goes in `docs/devlog.md`; bugs go in `docs/bugs.md`.

## 0.2.36 — 2026-12-29
- **Tiles no longer cover each other.** Drop one on another and it moves to the nearest free place. When a tile or a panel opens, the others make room, and go back afterwards.
- **Resize a tile:** pull its right edge, bottom edge or corner. A list grows until everything fits, without a scrollbar. Double-click an edge for the automatic size. The app remembers sizes. Info can be resized once you drag it out of the right column.
- **The timeline has three sizes:** full, small (one line with play, slider and time) and collapsed. The play button is smaller and has more room.

## 0.2.35 — 2026-12-29
- **Tiles or rows.** Library and Projects can be shown as tiles or as a list with dates. The pictures glide to their place when you switch.
- **Sorting:** last changed (the new default), name or date added. The app remembers your choice.
- **The folder follows the name.** A new project asks for its name first. Renaming a card (right-click) renames its folder too, and Claude is told the new one. A library item that a project uses keeps its folder. While Claude is working, a folder cannot be renamed.
- Tiles show when a project was last changed in place of its folder name.

## 0.2.34 — 2026-12-29
- **Older models tell you when they can use something new.** Open a model with a play checkbox or section sliders of its own, and a line offers the timeline or the Section button. Press **Update with Claude** and Claude starts by itself: nothing to type. A copy of the old version is kept. "Not now" hides the line for that model.
- For this the Claude plugin asks the app every two seconds whether you pressed such a button. Restart Claude Code once after the update. With a Claude Code older than 2.1.287 the app gives you the request to paste.

## 0.2.33 — 2026-12-28
- **Much less memory in long sessions.** With the window hidden, every save of a model that has pictures in it (a room scan, an imported GLB) could keep the old pictures for a while, over 100 MB each time. They are now let go at once.

## 0.2.32 — 2026-12-28
- **Share a model.** Right-click a card, then "Share…". Save the whole model as one `.vwns` file for someone with 3D Viewainius, the shape as a GLB file for other 3D programs, or a picture. It goes to your Downloads folder.
- A `.vwns` file takes along the library items the model uses. Work logs, original drawings and files the model does not load stay out unless you tick them.
- **Open a shared model:** drop the file on the window. The app shows what is in it and asks first. Your own models are never replaced. Only open models from people you trust: a model is a small program.

## 0.2.31 — 2026-12-28
- **A timeline for models that play over time**, such as a flood or a day of sun. A tile above the bottom bar shows the moment in large text, with real dates when the model knows them. Play and pause (Space), change the speed, drag along the time scale or scroll over the tile. Drag the tile where you want it.
- Motion that only repeats, such as air or water in a pipe, keeps its checkbox and gets no tile.
- Older models with a play checkbox of their own: Claude offers once to change them.
- A slider with one handle is orange up to the handle, no longer behind it.

## 0.2.30 — 2026-12-28
- **Reset is easier to find.** The button at the top right turns orange when there is something to take back: a cut, parts pulled apart or hidden, an open door, a changed display.
- **Options are a tidy list.** Choices in the Options panel are radio buttons, one per line, instead of buttons of different widths. Click anywhere on the line.
- **No more all caps.** Titles in panels and lists are in normal letters and stand out by size, weight and colour.

## 0.2.29 — 2026-12-24
- **The Mac download works again.** The disk image of 0.2.28 was damaged: macOS could not open it, and the update button downloaded it again and again. Everything new in 0.2.28 is in this version.
- **A failed update tells you why.** When Homebrew cannot install the new version, the app shows the reason. It no longer starts a download in your browser without an explanation.

## 0.2.28 — 2026-12-23
- **Realistic pictures.** Ask Claude for a realistic picture of your room or house: it can now use Blender, which is free, and offers it when a model is done. Nothing is installed without your yes.
- **A section cut without the ghost.** Section has a new checkbox, "Show the cut-off part". The app remembers your choice.
- **Take a model with you.** Ask Claude to save the open model as a GLB file, and open it in Blender or another 3D program.

## 0.2.27 — 2026-12-23
- **Claude tells you what else it can do with your model.** When a model is done, it may offer one check, for example the daylight in a flat, the light of a real lamp (from the manufacturer's IES file), the sag of a shelf or the airflow around a heater. It uses free programs on your computer and shows the result in the app.
- It tells you the limits of each program's licence, and installs nothing without your yes. The choice is yours.

## 0.2.26 — 2026-12-23
- **"Go to Claude" finds your open Claude Code again.** Since Claude Code 2.1.357 it opened a new Terminal window with each click, and the light on the button went out.

## 0.2.25 — 2026-12-23
- **The Claude plugin updates with the app.** No more Reinstall after an update: restart Claude Code once, that is all.
- Info: sizes and numbers stay on one line beside long names.
- The app offers an update only when there is an installer for your system.
- Windows (test version): Claude Code can start before the app, "Go to Claude" opens a minimized window again, and saving a view no longer rebuilds the model.

## 0.2.24 — 2026-12-23
- **First test version for Windows** (10 and 11, Intel and AMD). Not published yet. Windows warns about it, because it is not signed.
- Nothing changes in the Mac app.

## 0.2.23 — 2026-12-22
- **You can start Claude Code before the app.** With the app closed, the tools say "open it", and work as soon as it is open.
- The Claude plugin now has its own description, with everything it runs and sends, and its licence.
- To get the new plugin after the update: click **Claude**, then **Reinstall**, and restart Claude Code.

## 0.2.22 — 2026-12-22
- **Updates reach your older models.** When you open a model that has old code the app now does better, for example its own section sliders, Claude hears about it with your next message and offers to replace it. Once per model, and nothing changes without your yes.
- You can also ask: "bring this model up to date".
- Claude no longer builds section sliders into new models: the Section button does that.

## 0.2.21 — 2026-12-22
- **Doors, lids and drawers open.** A small round symbol shows which parts can move: click it to open or close the part.
- Select such a part and drag its round handle, or press **O**. A double-click works too. You see the angle, or the millimetres.
- **Reset** puts them back. **Display** has a switch, Moving parts, that hides the symbols.
- Claude has to say in the model what opens. For a model you already have, ask for it: "make the doors open".
- Claude is told how far a selected part is open. Sizes and measurements are those of the shut model.
- The sample apartment has doors, a fridge and drawers that open (in new workspaces).

## 0.2.20 — 2026-12-22
- The bottom bar keeps its size. The buttons of Draw, Select and Measure open at the button you clicked.
- The number on **Go to Claude** is how many marks Claude gets with your next message.
- **Info** is a card you can move. Drop it at the top right to put it back.
- Views, Explode, Section and Display open and close smoothly. Elements no longer covers the bottom bar.

## 0.2.19 — 2026-12-22
- New **Explode** (Shift + E): pull the parts of a model apart. A chair, a library item or an imported file stays in one piece. An animation waits while the parts are apart.
- A selected part has **Hide** (H), **Isolate** (I, shows only this part; I again shows all) and **Zoom to** (Z).
- Changed key: I isolates now. Click Info to open it.

## 0.2.18 — 2026-12-22
- New **Section** (X): cut through the model along X, Y or Z. Drag the blue arrow or the slider, type the position, click a point, or flip to the other half. Cut faces are filled, and the half that is cut away stays visible as a ghost.
- New **Display** (Shift + T): see-through model, edges, floor grid on or off.
- **Reset** appears when a cut or a display setting is on, and takes all of it back.

## 0.2.17 — 2026-12-22
- New **Views** button at the top right: Home (0), Fit (F), a cube to look from a side, the views of the model, and views you save yourself. It replaces the View card.
- New **Measure** tool (M): click two points, corners are found by themselves. You see the length, and how far it goes across, up and deep.
- **Settings** (small arrow next to Select): choose how the mouse and trackpad turn, move and zoom: Standard, Claude, SketchUp, Fusion or SolidWorks. Standard is the same as before.
- Shift + drag now moves the model. The arrow menu also has Move and Zoom to box. V selects, like S.
- Fixed: a pinch on the trackpad changed the lens, and no view could put that back. It now zooms like the wheel.

## 0.2.16 — 2026-12-22
- New **Elements** list in the bottom right corner of a project: the library items it uses and the files you imported, each with a picture. A file you drop shows there at once, marked "Not in the model yet".
- Click an element and Claude knows which one you mean ("replace all doors with this one"), or use its name.

## 0.2.15 — 2026-12-22
- The tab you drop a file on now decides where it goes: Preview adds it to the open project, Library makes a library item, Projects starts a new project. This works for GLB, STEP and SketchUp files; plans (DWG, DXF, PDF, pictures) go to Preview or Projects.
- A dropped GLB or STEP file stands with the centre of its front bottom edge at the origin and shows its size, so it is ready to place.
- Right-click a card to move a project to the Library or a library item to Projects. An item that a project uses stays where it is.

## 0.2.14 — 2026-12-22
- A new version now shows as a button in the top bar, next to Plugins. With Homebrew it updates the app by itself, and "Restart to finish" starts the new one. Without Homebrew it downloads the new .dmg in your browser.
- The app no longer says "Updated" when Homebrew had nothing newer yet.

## 0.2.13 — 2026-12-21
- A model that hides some of its layers when it loads (for example its floor plans) now shows them hidden from the first start.
- Turning very large imported models (a million triangles or more) no longer waits a moment before it starts.
- The Claude button: "waiting for you" no longer ends when another tool finishes while Claude waits for your answer, and it ends when an approved command fails. A Claude Code window that closed without a proper exit no longer leaves the button on. Needs the updated plugin (restart Claude Code after the update).

## 0.2.12 — 2026-12-21
- Turning the model: a drag that starts on the model turns around the spot under the mouse, as in SketchUp and Fusion. Before, after zooming in towards something, the model could turn around a point right in front of you.

## 0.2.11 — 2026-12-21
- The controls are four small cards instead of one big panel: View, Layers, Options and Sliders. Drag a card by its header to put them in a row along the top, in a column, or anywhere; they snap to each other and the app remembers where you left them.
- Folded, a card still shows its state: the current view, or how many layers are on. Opening a card in a column moves the cards under it down.
- Layers are sorted under 3D model, 2D plans and Annotations, each with "all · none". Plans you drop in go to 2D plans by themselves; a model can put its own drawings there too (the Claude plugin knows how).
- Drawn arrows end in a sharp point.

## 0.2.10 — 2026-12-18
- The app has a new internal ID (`com.viewainius.app`). After updating, macOS may ask once more for access to Documents and to Terminal, and panels you collapsed open again. Your models and settings are untouched.
- Uninstalling with Homebrew (`brew uninstall --zap`) now also removes the app's caches and preferences.

## 0.2.9 — 2026-12-18
- Privacy, tightened: tool data that happens to use the names `error` or `model` no longer reaches the app either.
- Fixed: in a workspace folder with a `"` in its name the plugin could not reach the app at all.

## 0.2.8 — 2026-12-18
- Privacy: the plugin tells the app only the session, folder, event and model. Your messages and what tools read or wrote no longer travel to the app at all.
- The Claude button is right in more cases: a turn that starts by itself, Claude changing folder, a session closed without notice, the app restarted under an open session, "usage limit reached" staying readable.
- "Go to Claude" no longer starts a second Claude Code when one runs where its window cannot be found.

## 0.2.7 — 2026-12-18
- A beer mug in the app's own style, in the top bar, opens the donation page in your browser.

## 0.2.6 — 2026-12-18
- After "Connect" or "Reinstall" the setup panel says clearly what to do next: quit Claude Code and press "Go to Claude". An open session keeps the old plugin.

## 0.2.5 — 2026-12-18
- Fixed: after an update, a Claude Code session that was not restarted could leave the Claude button on "working…" for good. It now clears after a minute and a half.

## 0.2.4 — 2026-12-18
- The "Claude" button shows what Claude is doing: animated while it works, "waiting for you" when it asked something, the model name, and "usage limit reached" when that stopped it. The unexplained dot on the right is gone.
- "Go to Claude" button next to Select, Draw and Napkin: brings Claude Code's terminal to the front, or starts it when none is running.
- No Claude Code yet? The "Claude" panel has an "Install Claude Code" button: it opens Terminal with Anthropic's installer and moves on by itself when done. The texts now say it is the Terminal tool, not the desktop app.

## 0.2.3 — 2026-12-18
- The two status dots in the top bar say what they mean when you hover over them.
- "Read me first" and the README explain two questions macOS may ask later: the update check and access to Documents.
- The README screenshot shows the sample apartment.
- A new workspace starts with three generic samples: a brake disc with caliper, a toy dinosaur, and a sample two-bedroom apartment project. The branded miner is no longer included.

## 0.2.2 — 2026-12-18
- A plan with no dimensions: Claude asks for one real length, you mark the wall any way you like (arrow, traced line, dimension line with ticks), it asks for the number if missing, then scales the plan.
- Arrows and pen strokes drawn with D reach Claude with both ends.
- Disk image: "Read me first" instructions and a padlock shortcut that opens Privacy & Security, for the first launch of the unsigned app.
- App icon has light and dark versions (fixed: the prompt vanished on a dark tile, BUG-005).
- Plugins panel: only LibreDWG and SketchUp remain. A DWG that fails to open: convert with ODA File Converter or print to PDF. Two dead links fixed (BUG-006).
- New starter item: a generic brake disc with four-piston caliper.
- Claude's rules: never change the app itself; offer to report a bug on GitHub, only after you say yes.

## 0.2.1 — 2026-12-17
- Drop DWG, DXF, SKP, STEP or GLB files on the window; plans appear flat on the ground under the model.
- Plugins panel: readers for closed formats with licence, terms and one-click install.
- Claude Code plugin (tools, model rules, marks) installed from the new "Claude" setup panel.
- Workspace folder is separate from the app and chosen in the setup panel.
- Self-contained release build (`mac/release.sh`) with its own Node.js, and a `.dmg`.
- Three.js 0.187; project cards get preview pictures; two-handled section slider; new icon and theme.
- The version number shows at the start of the hint bar; a newer release appears next to it, one click updates (Homebrew) or opens the download page.
- Napkin (N, third button next to Select and Draw): a sheet floating over the model with five markers and an eraser; Claude gets the sketch with the next message. "Send to Claude" saves it and brings Claude Code's terminal to the front.
- Drop a picture (PNG, JPG, WebP) or a PDF of a plan: it lies flat on the ground like a drawn plan. "+ New project" tile on the Projects tab starts an empty project to drop things into.
- The Select / Draw / Napkin bar and the napkin sheet animate when they change.
- Donate link in the setup panel; README; licence GPL-3.0-or-later (© SHA256, MB).
- Fixed: SketchUp report sizes had y and z swapped; view screenshots no longer change the user's settings.

## 0.1 — 2026-12-16
- First working version: live preview, Library and Projects tabs, STEP import, select and draw marks.
