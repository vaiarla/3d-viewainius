// The only door between the viewer's page and the window: the same messages the Mac app takes (mac/main.swift).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('viewainiusWindow', { postMessage: m => ipcRenderer.send('native', { cmd: String(m?.cmd), id: m?.id === undefined ? undefined : String(m.id) }),
  onFolder: fn => ipcRenderer.on('folder', (_e, dir) => fn(dir)) });
