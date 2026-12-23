// What differs between systems: where programs and settings are, how to show a file, how to open a terminal.
// One file per system with the same exports (test/platform.test.mjs checks that); nothing else in the server asks which system it runs on.
const p = process.platform === 'win32' ? await import('./platform-win.mjs') : await import('./platform-mac.mjs');
export const { SETTINGS_HOME, DOCUMENTS, CLAUDE_INSTALL, INSTALLER_EXT, INSTALLED_APP, DWG_READER, findTool, sketchupApp, isRunning, launchApp, claudeSessions,
  activateApp, rasterize, openUrl, reveal, openTerminal, openClaudeInstaller, isSystemFolder, insideAppBundle } = p;
