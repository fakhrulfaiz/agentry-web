// Preload for the app window (sandboxed, so CommonJS). It exposes the first-run calls to the app's own local pages
// only; the web app's pages (http://127.0.0.1) get nothing. The main process checks the sender again.
const { contextBridge, ipcRenderer } = require('electron')

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('agentryDesktop', {
    saveKey: (value, force) => ipcRenderer.invoke('firstrun:save-key', value, force === true),
    later: () => ipcRenderer.invoke('firstrun:later'),
    providers: () => ipcRenderer.invoke('firstrun:providers'),
    discover: (id, key) => ipcRenderer.invoke('firstrun:discover', String(id), String(key)),
    saveProvider: (id, key, models) => ipcRenderer.invoke('firstrun:save-provider', String(id), String(key), Array.isArray(models) ? models.map(String) : []),
    chooseHome: (input) => ipcRenderer.invoke('firstrun:home', input === null ? null : { url: String(input?.url ?? ''), secret: String(input?.secret ?? '') }),
    saveUi: (scope) => ipcRenderer.invoke('firstrun:save-ui', String(scope)),
    brains: () => ipcRenderer.invoke('firstrun:brains'),
    saveBrain: (brain) => ipcRenderer.invoke('firstrun:save-brain', brain === null ? null : { tool: String(brain?.tool ?? '') }),
    agent: (action, id, value) => ipcRenderer.invoke('firstrun:agent', String(action), String(id ?? ''), value === undefined ? undefined : String(value)),
    pickFolder: () => ipcRenderer.invoke('firstrun:pick-folder'),
    finish: (path) => ipcRenderer.invoke('firstrun:finish', typeof path === 'string' ? path : null),
  })
}

// The manage-servers page only (exact file name; the main process checks the sender's address again).
if (location.protocol === 'file:' && location.pathname.endsWith('/pages/connections.html')) {
  contextBridge.exposeInMainWorld('agentryConnections', {
    state: () => ipcRenderer.invoke('connections:state'),
    add: (input) => ipcRenderer.invoke('connections:add', input),
    rekey: (id, key) => ipcRenderer.invoke('connections:rekey', id, key),
    remove: (id) => ipcRenderer.invoke('connections:remove', id),
    select: (id) => ipcRenderer.invoke('connections:select', id),
    close: () => ipcRenderer.invoke('connections:close'),
    onChange: (fn) => ipcRenderer.on('connections:changed', () => fn()),
  })
}

// The page that says home (a server) is not answering.
if (location.protocol === 'file:' && location.pathname.endsWith('/pages/home-down.html')) {
  contextBridge.exposeInMainWorld('agentryHome', {
    state: () => ipcRenderer.invoke('home:state'),
    retry: () => ipcRenderer.invoke('home:retry'),
    openLocal: () => ipcRenderer.invoke('home:open-local'),
    servers: () => ipcRenderer.invoke('home:servers'),
  })
}

// The web app's own pages on this computer (the local web server, always on 127.0.0.1) may open the folder dialog for
// "This computer" folders. The main process checks the sender's exact origin again; a hosted server's pages are
// elsewhere and are not given the function at all.
if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  contextBridge.exposeInMainWorld('agentryHost', {
    chooseFolder: () => ipcRenderer.invoke('host:choose-folder'),
    action: (name) => ipcRenderer.invoke('host:action', String(name)),
    call: (name, arg) => ipcRenderer.invoke('host:call', String(name), arg),
  })
}
