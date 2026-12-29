# 3D Viewainius for Claude Code

Build 3D models with Claude Code and watch them change live in the 3D Viewainius app on your Mac. Point at a part, draw on it or drop in a floor plan, and Claude knows what you mean.

**This plugin needs the 3D Viewainius app.** The app is free and open source, for Macs with Apple Silicon: [viewainius.com](https://viewainius.com). Without the app the plugin does nothing. It is made for Claude Code on the same Mac, not for claude.ai in a browser.

3D Viewainius is an independent project. It is not made or endorsed by Anthropic.

## Start

1. Install the app and open it. It is not notarized by Apple yet: if macOS blocks the first launch, open System Settings › Privacy & Security and click **Open Anyway**.
2. Pick a workspace folder in the app. A new workspace has a sample apartment and a few library items, so there is something to try at once. No account is needed.
3. Install this plugin and start Claude Code in the workspace folder.

If you already connected Claude with the app's own **Claude** button, you have this plugin. Do not install it twice.

## Try these

- "Open the sample apartment and tell me what is in it."
- "Make a bookshelf, 80 cm wide and 2 m high, with five shelves, and put it in the library."
- Press **S** in the app, click a part, then write: "Make this 20 cm wider."
- Drop a DWG, DXF or PDF floor plan on the window, then write: "Build the walls from this plan, 2.6 m high."

## What is in the plugin

- **A skill** with the rules for model files, and a list of free engineering programs (airflow, daylight, load and others) that Claude may suggest. None is included, and Claude is told to name the licence limits and to install one only after your yes.
- **Tools** to open a model, read its build result, take a picture of it, change the view, controls and layers, read what you pointed at, import a CAD file, and save the model as a GLB file.
- **Hooks** that pass what you selected, drew or dropped to Claude with your next message, and show in the app whether Claude is working, waiting for you or finished.
- **Buttons in the app that give Claude work.** When you press "Update with Claude" on an older model, the request starts as a prompt in your open session. Needs Claude Code 2.1.287 or later.

## What it runs, sends and keeps

Everything stays between Claude Code and the app on your own Mac. The plugin contacts one address, `127.0.0.1:7733`, and nothing on the internet.

- `mcp/bridge.sh` runs while Claude Code is open. It passes Claude's tool calls to the app and brings the answers back. An imported file is read by the app from your disk.
- `hooks/tell-app.sh` runs when a session starts or ends, when you send a message, when a tool finishes or fails, and when Claude asks for permission, finishes, stops or notifies you. It sends the app: the session id, the folder, the name of the event, the model, the tool's name, the reason when a turn fails, and the process id of Claude Code. It never sends your messages, or what a tool read or wrote.
- `hooks/requests.js` runs inside Claude Code while a session is open. Every two seconds it asks the app whether you pressed a button that gives Claude work, and sends the session id and the folder with that question. Only a session in your workspace gets a request. It starts a prompt only for such a button, the text is written by the app, Claude Code shows that it came from this plugin, and Claude's permission questions apply as always.
- The app uses this to show what Claude is doing, only for sessions in your workspace. It holds it in memory and does not write it to disk.
- When you send a message in a workspace session, the app answers with text for Claude: the parts you selected or drew on, the files you dropped, and at times a note that an app update can do more with the open model. Claude asks before it changes a model for such a note.
- Your models, drawings and pictures of the preview are files in your workspace folder. What Claude reads, pictures included, goes to Anthropic as in every Claude Code session.

Privacy page: [viewainius.com/privacy](https://viewainius.com/privacy).

## When something does not work

- **The tools are missing or fail:** open the 3D Viewainius app, then run `/mcp` in Claude Code to reconnect.
- **Claude does not get what you selected:** start Claude Code in the workspace folder. Marks go only to sessions there.
- **Anything else, security problems included:** [report it on GitHub](https://github.com/vaiarla/3d-viewainius/issues). Leave private details out: reports are public.

## Licence

GNU General Public License, version 3 or later. See `LICENSE`.
