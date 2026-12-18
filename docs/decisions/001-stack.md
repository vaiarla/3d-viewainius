# 001 — Stack: JavaScript app, thin native window

Date: 2026-12-17 · Status: accepted for now; the owner still has to decide when to add a Windows/Linux shell (see Consequences)

**Decision.** The app is plain JavaScript (ES modules, no build step): a Node.js local server, a Three.js viewer in a
web view, importers. The window around it is a small native shell (Swift on macOS, about 100 lines).

**Why.** Models are JavaScript and Three.js is JavaScript, so the viewer has to be. No build step keeps live reload
instant and lets Claude edit and see results in one step. The shell does almost nothing, so its language barely matters.

**Considered.** Rust (Tauri): would replace 100 lines of Swift and still need Node.js for the server, or a rewrite of it.
TypeScript everywhere: adds a build step; instead the model contract has a types file (`app/viewer/model.d.ts`).
Electron: one codebase for all platforms, but adds about 100 MB and replaces a shell that works.

**Consequences.** Mac-only code must stay in `mac/` and in one module of the server, so that a Windows/Linux shell can
be added without touching the viewer. Revisit when the first Windows or Linux user is real.
