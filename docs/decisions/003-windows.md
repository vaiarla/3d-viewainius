# 003: Windows, with Electron

Date: 2026-12-23 · Status: accepted (owner)

**Decision.** The Windows app is the same server and viewer in an Electron window (`windows/`). The Mac app keeps its Swift window.

**Why.** Electron brings its own browser, so 3D behaves the same on every PC, and its own Node.js, which runs our server. The window is
plain JavaScript. The price: about 100 MB more to download, and we must update Electron for security repairs.

**Considered.** WebView2 (directly or with Tauri): smaller, but a second language, Node.js still has to come along, and some Windows 10 PCs
need to install WebView2 first. Edge without its bars: almost no work, but no picture of the whole window and little control.

**The Claude plugin.** Its scripts need `sh`, which Windows lacks without Git for Windows, and a plugin cannot name other commands per
system. The app installs its own copy of the plugin, so the Windows app carries a copy with PowerShell scripts for the hooks and the connection (`windows/plugin/make.mjs`).
The plugin in Anthropic's directory stays Mac-only for now.

**Consequences.** Each release has two builds and two tests. The installer is not signed: Windows warns before it runs. The Microsoft
Store signs for free and is the next thing to look at. x64 only; Windows on ARM runs it through emulation.
