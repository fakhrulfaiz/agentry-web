// Preload for the app window (sandboxed, so CommonJS). It exposes the first-run calls to the app's own local pages
// only; the web app's pages (http://127.0.0.1) get nothing. The main process checks the sender again.
const { contextBridge, ipcRenderer } = require('electron')

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('agentryDesktop', {
    saveKey: (value, force) => ipcRenderer.invoke('firstrun:save-key', value, force === true),
    later: () => ipcRenderer.invoke('firstrun:later'),
    pickFolder: () => ipcRenderer.invoke('firstrun:pick-folder'),
    finish: (path) => ipcRenderer.invoke('firstrun:finish', typeof path === 'string' ? path : null),
  })
}
