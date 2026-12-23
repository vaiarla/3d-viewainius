<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icon/png/full-bleed-dark/icon-dark-256.png">
    <img src="assets/icon/png/rounded/icon-256.png" width="128" height="128" alt="3D Viewainius icon">
  </picture>
</p>

<h1 align="center">3D Viewainius</h1>

<p align="center">
  <b>MCI: the Meatbag-Claude Interface.</b><br>
  Like HMI, but the human is a meatbag and the machine is smarter.
</p>

<p align="center">
  <a href="https://github.com/vaiarla/3d-viewainius/releases"><img alt="Download for Mac" src="https://img.shields.io/badge/Download_for_Mac-C1440E?style=for-the-badge&logo=apple&logoColor=F6EBD3"></a>
  <a href="https://github.com/vaiarla/3d-viewainius/releases/latest/download/3D-Viewainius-Setup.exe"><img alt="Windows (beta)" src="https://img.shields.io/badge/Windows_(beta)-7A2E1A?style=for-the-badge"></a>
  <a href="https://buymeacoffee.com/printainius"><img alt="Feed the dev" src="https://img.shields.io/badge/Feed_the_dev-F2A541?style=for-the-badge&logo=buymeacoffee&logoColor=1E140D"></a>
</p>

<p align="center">
  <sub>macOS 13 or later on Apple Silicon · Windows 10 and 11 (beta) · free · GPL-3.0 · your bad ideas stay on your computer</sub>
</p>

<p align="center">
  <img src="docs/img/app.png" width="860" alt="The app showing the sample apartment with room labels, view controls and an info panel">
</p>

An app that shows the 3D model [Claude Code](https://claude.com/claude-code) is editing and reloads it the moment it saves.
Built for wannabe designers with a picture in their head and a vocabulary of "that thing, but bigger".
Point at the wrong bit with your clumsy mammal mouse, and Claude gets the exact line of code.

## How the handshake works

Three steps. Only one of them requires you to have opinions.

<table>
  <tr>
    <td width="33%" valign="top"><h3>1 · You describe it, badly</h3>Type what you want into Claude Code, in whatever words your species has. "A small house with a big deck" works. So does "no, the other side".</td>
    <td width="33%" valign="top"><h3>2 · Claude writes the model</h3>A plain <code>model.js</code>, in metres, using parts from your library. Every save redraws the window in seconds. Build errors show up in the app instead of hiding in a log.</td>
    <td width="33%" valign="top"><h3>3 · You point at the problem</h3>Press <kbd>S</kbd> to select parts or <kbd>D</kbd> to draw arrows and circles. With your next message Claude receives the code line, layer, position and size of what you pointed at, plus a picture of your scribbles.</td>
  </tr>
</table>

## What's in the box

No promises, only features.

| | |
|---|---|
| **Live reload** | Claude saves, the window redraws. A broken build keeps the last good model on screen and says what broke. |
| **Select and draw** | <kbd>S</kbd> and <kbd>D</kbd>. Carbon-based input accepted. |
| **Drop your CAD** | DWG, DXF, STEP, SketchUp and GLB files, straight onto the window. A plan becomes a flat carpet under the model. Drop a DWG, lose an afternoon less. |
| **A library of parts** | Real sizes from datasheets. Claude places them by name. |
| **A Claude Code plugin** | One click installs the tools and the model rules. Claude takes its own screenshots and checks its own work, which is more than can be said for most of us. |
| **Stays on your computer** | No cloud, no account, no tracking. |

## It started as a dog house

Claude Code can run other programs on your computer. If the result has a shape, it can go in the window.

<p align="center">
  <img src="docs/img/dog-house-air.jpg" width="860" alt="A see-through dog house in the app. Colours show warm air inside and cold air at the doorway, and small arrows follow the airflow.">
</p>

The first request was "build a simple dog house". The second was to simulate it with a 500 W heater inside, at −10 °C outside.
Claude installed [OpenFOAM](https://www.openfoam.com/), a free airflow simulator, ran it on the same Mac and drew the result into the model:
+12 °C on average, +5 °C on the floor where the dog lies, and 338 of the 500 W straight out of the doorway.

<table>
  <tr>
    <td width="33%" valign="top"><a href="docs/img/dog-house-side.jpg"><img src="docs/img/dog-house-side.jpg" alt="Side view with a lengthwise temperature slice"></a><br><b>From the side.</b> Warm air leaves at the top of the doorway, cold air slides in below.</td>
    <td width="33%" valign="top"><a href="docs/img/dog-house-cross.jpg"><img src="docs/img/dog-house-cross.jpg" alt="Front view with a crosswise temperature slice"></a><br><b>Crosswise.</b> The red spot is the jet of the heater.</td>
    <td width="33%" valign="top"><a href="docs/img/dog-house-level.jpg"><img src="docs/img/dog-house-level.jpg" alt="View from above with a level temperature slice near the floor"></a><br><b>Just above the floor.</b> Warm in front of the heater, cold on the other side. Choose your spot, dog.</td>
  </tr>
</table>

Choose the slice and move it with a slider: Claude added those controls too.

OpenFOAM did the maths; the app is only the window. It is a demo, not engineering advice. The dog is imaginary.

## The meatbag-to-machine translator

You speak in vibes. Claude works in coordinates.

| What you said | What Claude received |
|---|---|
| "Make it pop." | Increase contrast by an **unspecified amount**. Proceeding with confidence. |
| "Move that thing over there." *(draws an arrow)* | `select: hot_tub · model.js:48 · move +2.4 m along x` |
| "Why is it floating?" | Origin set to front bottom edge, **y = 0**. Gravity restored. |

Units are metres. Feelings are not rendered.

## Install the window

Claude Code is the brain; bring your own subscription.

**What you need:** a Mac with Apple Silicon (M1 or newer) on macOS 13 or later, or a PC with Windows 10 or 11 (beta). Also [Claude Code](https://code.claude.com/docs/en/setup) with a paid Claude plan (Pro or Max) or pay-as-you-go API credits. The free Claude plan does not include Claude Code. Claude Code is the tool that runs in the Terminal, not the Claude desktop app; if you don't have it, the app's "Claude" button installs it for you. Without it the app still opens, and sits there looking at you.

1. **Download the .dmg** from the [releases page](https://github.com/vaiarla/3d-viewainius/releases) and drag the app into Applications.
2. **Let macOS flinch once.** The app is not notarized by Apple yet. If macOS blocks the first launch, open System Settings › Privacy & Security and click **Open Anyway**.
3. **Click "Claude" in the app.** It installs the Claude Code plugin and lets you pick a workspace folder. Then start Claude Code in that folder and describe something, badly.

**On Windows (beta):** download [3D-Viewainius-Setup.exe](https://github.com/vaiarla/3d-viewainius/releases/latest/download/3D-Viewainius-Setup.exe) and open it. Windows warns once, because the app is not signed: click **More info**, then **Run anyway**. Then step 3 above.

Or with Homebrew (Mac):

```sh
brew install --cask vaiarla/tap/3d-viewainius
```

Homebrew asks once whether to trust the tap: answer `y`.

**Updates.** When a newer version is out, it shows next to the version number in the bottom left corner. One click updates through Homebrew, or opens the download page if you installed by hand.

## What the app does behind your back

Very little, and here is all of it:

- It runs a small server on your own computer (`127.0.0.1:7733`) that only your computer can reach. Other websites are refused.
- About twice a day it asks GitHub which version is newest. Nothing about you or your models is sent. A firewall will show this as "node is connecting to api.github.com"; blocking it only hides the update notice.
- Your models live in `Documents/3D Viewainius` unless you pick another folder. macOS may ask whether your terminal can access Documents: Claude Code needs a yes to edit them.
- Readers for closed formats (DWG, for example) are separate tools with their own licences. The Plugins panel shows the terms before installing anything.
- The code is free software under the GNU General Public License, version 3 or later: use it, change it, share it, and keep what you share open under the same licence. There is no warranty.
- The licence covers the code. The name "3D Viewainius" and the app icon are not included: a changed version needs its own name and icon.
- Deleting a model moves it to a `.trash` folder in your workspace. The machine is smarter, but it does not get to shred your work.

## From source

```sh
git clone https://github.com/vaiarla/3d-viewainius
cd 3d-viewainius && bin/setup-dev   # packages and git hooks
./mac/build.sh && open "3D Viewainius.app"
bin/viewer status                   # ask the app what it sees
```

Plain JavaScript, no build step: a Node.js server, a Three.js viewer, a thin Swift window.
`bin/ci` runs every check. `CLAUDE.md` has the rules of the house, `docs/` has the inventory and the bug log.
Problems and ideas go to [issues](https://github.com/vaiarla/3d-viewainius/issues).

## Feed the meatbag behind it

Claude runs on electricity. The developer runs on coffee and spite. Only one of them accepts bribes.

If the app saved you an afternoon of explaining "a bit to the left", [buy the human a coffee](https://buymeacoffee.com/printainius) so he can keep teaching the machine.
100% optional, 0% guilt-tripping (some guilt-tripping).

---

<p align="center">
  <sub>© 2026 SHA256, MB · <a href="LICENSE">GPL-3.0-or-later</a> · built by one human and a lot of Claude<br>
  No humans were harmed in the making of this geometry.</sub>
</p>
