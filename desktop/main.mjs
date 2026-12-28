// Agentry desktop shell (Electron main process). Starts the local API host and the web server as supervised children
// on free loopback ports, shows the web app in one window, keeps running in the tray and can start at login.
//
//   electron desktop [--dev] [--hidden] [--no-window] [--no-sandbox] [--user-data=<dir>]
//
//   --dev          use `desktop/resources` if assembled, otherwise the repo checkouts (see paths.mjs)
//   --hidden       start in the tray without opening the window (what start at login passes)
//   --no-window    run everything except the window and the tray, and print machine-readable lines on stdout (creating `<user-data>/quit-now` quits)
//                  (`AGENTRY_READY {...}` once both children answer, `AGENTRY_STATE {...}` on each change):
//                  used by the smoke test (xvfb, no display needed for the window itself)
//   --user-data=   use this data directory (default: Electron's userData, e.g. ~/.config/Agentry)
//
// Children never inherit this process's environment (env.mjs) and no .env file is read.
import * as electron from 'electron'
import { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, ipcMain, nativeImage, safeStorage, session, shell } from 'electron'
import fs from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setAutostart } from './autostart.mjs'
import { startAgentry } from './children.mjs'
import { needsWelcome, registerFirstRunIpc } from './firstrun.mjs'
import { listBrains, saveBrain } from './brain.mjs'
import { listProviders, discoverModels, saveProvider } from './models.mjs'
import { registerFolderDialogIpc } from './folder-dialog.mjs'
import { defaultWorkspace, prepareWorkspace, workspaceMessage } from './workspace.mjs'
import { grantFolder } from './folder-access.mjs'
import { createLifecycle } from './lifecycle.mjs'
import { runtimeProblem } from './runtime-check.mjs'
import { signIn } from './signin.mjs'
import { HEADER } from './capability.mjs'
import { LOCAL_ID, connectionMessage, createConnections, parseServerUrl, partitionFor } from './connections.mjs'
import { createHome, ownServerId } from './home.mjs'
import { registerConnectionsIpc, registerHomeIpc } from './connections-ipc.mjs'
import { handOverService } from './sandbox-service.mjs'
import { createSandboxSetup, setupAction } from './sandbox-setup.mjs'
import { createServerCall } from './server-call.mjs'
import { createServerSandbox } from './server-sandbox.mjs'
import { createMove } from './move.mjs'
import { createShareDirect } from './share-direct.mjs'
import { createFolders } from './share-folders.mjs'
import { createShareWindows, linkDir } from './share-windows.mjs'
import { addonAction, createAddonSetup } from './addon-setup.mjs'
import { createHostedSandboxes } from './hosted-sandboxes.mjs'
import { dotPng } from './dots.mjs'
import { createManager, titleFor } from './manager.mjs'
import { createSessionGuard } from './sessions.mjs'
import { startupConnection } from './switcher.mjs'
import { createSecrets } from './secrets.mjs'
import { KNOWN_FEATURES, SETUP_VERSION, UI_SCOPES, loadSettings, saveSettings } from './settings.mjs'
import { createTray } from './tray.mjs'
import { appMenuTemplate } from './app-menu.mjs'
import { createBrowserHost } from './browser-host.mjs'
import { startBrowserServer } from './browser-mcp.mjs'
import { createSharing } from './sharing.mjs'
import { createAgentSetup, prepareAgentPaths } from './agent-setup.mjs'
import { CAPTURE_KEY_WORDS, createCapture } from './capture.mjs'
import { agentEnv } from './env.mjs'
import { findProgram, hostPathOf, ownPrograms } from './shell-path.mjs'
import { nodeBinaryFor, screenDriverFor, resolvePaths } from './paths.mjs'
import { createGnomeHelper } from './gnome-helper.mjs'
import { createScreenEscape, stopKeyAction } from './screen-escape.mjs'
import { createScreenState } from './screen-state.mjs'
import { agentAction } from './firstrun.mjs'
import { DOT_COLORS, createWindowController } from './window.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(1)
const flag = (name) => argv.includes(name)
const userDataArg = argv.find((a) => a.startsWith('--user-data='))?.slice('--user-data='.length)
const noWindow = flag('--no-window')
const dev = flag('--dev')
const out = (tag, value) => process.stdout.write(`${tag} ${JSON.stringify(value)}\n`)

const problem = runtimeProblem()
if (problem) {
  console.error(problem)
  process.exit(1)
}

if (userDataArg) app.setPath('userData', userDataArg)
app.setName('Agentry')
// Chromium allows 6 connections to a plain-HTTP host. The window talks to one local address, and every open chat, terminal
// and live view holds one: with 6 held, nothing else (a message, Stop, Delete) was ever sent.
app.commandLine.appendSwitch('ignore-connections-limit', '127.0.0.1')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  run()
}

function run() {
  const userData = app.getPath('userData')
  const resources = app.isPackaged ? process.resourcesPath : join(here, 'resources')
  let settings = loadSettings(userData)
  let handle = null
  let windows = null
  let tray = null
  let shareControl = null
  let browserHost = null
  let browserServer = null
  // Screen use by bots, as the API reports it (DSH's computer use runs inside the API host).
  const gnomeHelper = createGnomeHelper({ driver: screenDriverFor(resources) })
  const screenState = createScreenState({
    apiUrl: () => handle?.apiUrl,
    headers: () => handle ? { authorization: `Bearer ${handle.key}`, 'openai-beta': 'agents=v1', [HEADER]: handle.launchToken } : {},
    onChange: () => { tray?.refresh(trayState()); void screenEscape.sync().catch((error) => console.error(`The key that stops bots does not work: ${error.message}`)) },
  })
  const capture = createCapture({
    electron, dir: linkDir(resources, { dev }), show: () => lifecycle.onSecondInstance(),
    page: () => { const contents = windows?.get()?.webContents; return contents && /^https?:/.test(contents.getURL()) ? contents : undefined },
  })
  const screenEscape = createScreenEscape({ electron, dir: linkDir(resources, { dev }), screen: screenState })
  let agentSetup = null
  let manager = null
  let guard = null
  let hosted = null
  let home = null
  let shareWindows = null
  let shareDirect = null
  let move = null
  let secrets = null
  let connections = null
  const dotIcons = new Map()

  const lifecycle = createLifecycle({
    getWindow: () => windows?.get() ?? null,
    createWindow: () => windows.create(),
    stopChildren: async () => { screenEscape.close(); shareWindows?.close(); shareDirect?.close(); home?.stop(); manager?.stop(); agentSetup?.stop(); await Promise.all([handle?.stop(), hosted?.stop()]); browserHost?.closeAll(); await browserServer?.close(); screenState.close() },
    exit: (code) => app.exit(code),
  })

  app.on('second-instance', () => { if (windows) lifecycle.onSecondInstance() })
  app.on('window-all-closed', () => { /* the app lives in the tray */ })
  app.on('before-quit', (event) => {
    if (lifecycle.isQuitting()) return
    event.preventDefault()
    lifecycle.quit()
  })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => lifecycle.quit())

  const documentsDir = () => { try { return app.getPath('documents') } catch { return join(homedir(), 'Documents') } }
  const defaultRoot = () => defaultWorkspace(documentsDir())
  /** The folder in use: the saved choice, else `<Documents>/Agentry`; the app's own folder only when neither works. */
  function startupWorkspace() {
    for (const chosen of [settings.workspaceRoot, defaultRoot()]) {
      if (!chosen) continue
      const result = prepareWorkspace({ chosen, dataDir: userData })
      if (result.path) return result.path
      console.error(`Workspace folder ${chosen}: ${workspaceMessage(result.error)}`)
    }
    return join(userData, 'workspaces')
  }
  let workspaceRoot = null
  let keyOnly = false

  /** Once per folder (Windows): see folder-access.mjs. */
  async function allowOwnFolder(folder) {
    if (settings.workspaceGranted === folder || !(await grantFolder(folder))) return
    settings = { ...settings, workspaceGranted: folder }
    // Before setup is finished nothing is saved: a settings file would end the first run.
    if (!settings.firstRun) saveSettings(userData, settings)
  }

  /** Saves a new workspace folder (null = the default) and restarts the API on it. */
  async function changeWorkspace(value) {
    const result = prepareWorkspace({ chosen: value ?? defaultRoot(), dataDir: userData })
    if (!result.path) return { error: result.error, message: workspaceMessage(result.error) }
    applySettings({ workspaceRoot: value === null ? null : result.path })
    void allowOwnFolder(result.path)
    if (result.path !== workspaceRoot) {
      workspaceRoot = result.path
      await handle?.update({ workspaceRoot })
    }
    return { ok: true, path: result.path }
  }

  /** The system's folder dialog, run here (never from a page). The choice is checked, not yet saved. */
  async function pickFolder() {
    const picked = await dialog.showOpenDialog(...[windows?.get()].filter(Boolean), {
      defaultPath: workspaceRoot ?? defaultRoot(), properties: ['openDirectory', 'createDirectory'],
    })
    if (picked.canceled || !picked.filePaths[0]) return { canceled: true }
    const result = prepareWorkspace({ chosen: picked.filePaths[0], dataDir: userData })
    return result.path ? { path: result.path } : { error: result.error, message: workspaceMessage(result.error) }
  }

  function applySettings(next) {
    settings = { ...settings, ...next, firstRun: false }
    saveSettings(userData, settings)
    tray?.refresh(trayState())
  }

  const dotIcon = (color) => {
    if (!dotIcons.has(color)) dotIcons.set(color, nativeImage.createFromBuffer(dotPng(DOT_COLORS[color] ?? DOT_COLORS.gray)))
    return dotIcons.get(color)
  }
  /** Switching from the tray; a server that does not answer keeps the window where it is and asks what to do. */
  async function chooseConnection(id) {
    for (;;) {
      const result = await manager.select(id)
      if (result.result !== 'unreachable') return
      const c = manager.connections.get(id)
      const why = (await manager.state()).failed[id] ?? ''
      const { response } = await dialog.showMessageBox({ type: 'warning', message: `${c?.name ?? 'The server'} is not answering`, detail: why, buttons: ['Try again', 'Remove', 'Stay'], defaultId: 0, cancelId: 2 })
      if (response === 1) { await manager.remove(id); return }
      if (response !== 0) return
    }
  }

  /** One call to this computer's own API. */
  const callApi = async (method, path, body) => {
    const res = await fetch(`${handle.apiUrl}/v1${path}`, { method, headers: { authorization: `Bearer ${handle.key}`, 'openai-beta': 'agents=v1', 'content-type': 'application/json', [HEADER]: handle.launchToken }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000) })
    return { status: res.status, body: await res.json().catch(() => null) }
  }

  /** What runs beside this computer's own API, started each time it wakes. */
  async function besideApi() {
    try {
      shareControl?.restore(); screenState.start()
      const saved = await handOverService({ secrets, settings: () => settings, save: (change) => applySettings(change), call: callApi })
      if (saved === 'kept') console.error('the saved sandbox service was not taken over; trying again at the next start')
      await hosted?.resume().catch((error) => console.error(`hosted sandboxes: ${error.message}`))
    } catch { /* the API is being restarted */ }
  }

  /** What the home server may use of this computer now, for the tray. */
  const sharedNow = () => {
    const [list, direct] = [shareWindows?.tray(), shareDirect?.tray()]
    return !list && !direct?.shared ? undefined : { list: list !== undefined, paused: list?.paused === true, shared: (list?.shared ?? 0) + (direct?.shared ?? 0), busy: list?.busy === true || direct?.busy === true }
  }
  const trayState = () => ({
    connections: (manager?.connections.list() ?? []).map((c) => ({ id: c.id, name: c.id === LOCAL_ID && handle?.isAwake() === false ? `${c.name} (asleep)` : c.name, active: manager.connections.active().id === c.id, icon: dotIcon(c.color) })),
    tooltip: manager?.tooltip() ?? 'Agentry',
    ports: handle === null ? undefined : { api: new URL(handle.apiUrl).port, web: new URL(handle.webUrl).port },
    autostart: settings.autostart, features: settings.features, known: KNOWN_FEATURES, ui: settings.ui,
    windows: sharedNow(),
    capture: capture.can ? { on: settings.capture, keys: CAPTURE_KEY_WORDS } : undefined,
    screen: screenState.get().available ? { busy: screenState.get().busy, stopped: screenState.get().stopped } : undefined,
    handlers: {
      open: () => lifecycle.onSecondInstance(),
      modelKey: () => { keyOnly = true; windows?.showWelcome({ only: 'key' }); lifecycle.onSecondInstance() },
      selectConnection: (id) => { void chooseConnection(id) },
      manageConnections: () => { windows?.showConnections(); lifecycle.onSecondInstance() },
      workspaceFolder: async () => {
        const picked = await pickFolder()
        if (picked.canceled) return
        const result = picked.path ? await changeWorkspace(picked.path) : picked
        if (result.error) dialog.showErrorBox('Workspace folder', result.message)
      },
      ui: async (scope) => { applySettings({ ui: scope }); await handle?.update({ ui: scope }); windows?.get()?.webContents.loadURL(handle.webUrl) },
      autostart: (on) => { applySettings({ autostart: on }); setAutostart(on, process.platform, { app, fs, home: homedir(), exec: process.env.APPIMAGE ?? process.execPath }) },
      capture: (on) => {
        const done = capture.set(on)
        if (!done) dialog.showErrorBox('Capture', `Another program uses ${CAPTURE_KEY_WORDS}.`)
        applySettings({ capture: on && done })
        tray?.refresh(trayState())
      },
      feature: async (id, on) => {
        const features = on ? [...new Set([...settings.features, id])] : settings.features.filter((f) => f !== id)
        applySettings({ features })
        await handle?.update({ features })
      },
      sharedWindows: () => shareWindows?.show(),
      resumeSharing: () => shareWindows?.resume(),
      stopSharing: () => { shareWindows?.stop(); void shareDirect?.stop() },
      screenStop: (on) => { void screenState.stop(on).then(() => tray?.refresh(trayState())) },
      quit: () => lifecycle.quit(),
    },
  })

  app.whenReady().then(async () => {
    secrets = createSecrets({ safeStorage, dir: join(userData, 'secrets') })
    if (settings.firstRun && !noWindow) {
      setAutostart(settings.autostart, process.platform, { app, fs, home: homedir(), exec: process.env.APPIMAGE ?? process.execPath })
    }
    if (settings.firstRun) applySettings({})

    const onState = (state) => {
      if (noWindow) out('AGENTRY_STATE', { ...state, pids: handle?.pids() })
      windows?.setState(state)
    }
    workspaceRoot = startupWorkspace()
    void allowOwnFolder(workspaceRoot)
    try {
      const sharing = createSharing({ get: () => settings, save: (next) => applySettings(next), handle: () => handle })
      shareControl = sharing
      const trustedHosts = await sharing.startNames()
      connections = createConnections({ dir: userData, secrets, own: () => ({ apiUrl: handle?.apiUrl, serverId: ownServerId(userData) }) })
      home = createHome({
        settings: () => settings, save: (change) => applySettings(change), connections, handle: () => handle,
        // Work that is still running here is never cut off.
        busy: async () => { if (move?.isBusy()) return true; const { status, body } = await callApi('GET', '/agents/sessions?limit=100&order=desc'); return status !== 200 || (body?.data ?? []).some((one) => one.status === 'running') },
        onAwake: () => { void besideApi() },
        onAsleep: async () => { screenState.close(); await hosted?.stop() },
        onChange: () => { tray?.refresh(trayState()); windows?.get()?.webContents.send('connections:changed') },
      })
      move = createMove({
        settings: () => settings, save: (change) => applySettings(change), home, connections, words: connectionMessage,
        local: () => ({ apiUrl: handle.apiUrl, headers: { authorization: `Bearer ${handle.key}`, [HEADER]: handle.launchToken } }),
      })
      shareWindows = createShareWindows({
        electron, dir: linkDir(resources, { dev }), userData, driver: screenDriverFor(resources), settings: () => settings, save: (change) => applySettings(change),
        connections, home, words: connectionMessage, onChange: () => tray?.refresh(trayState()),
      })
      const keptDir = join(userData, 'folder-versions')
      const folders = createFolders({ keptDir, own: [userData] })
      void folders.tidy()
      const parentWindow = () => { const w = windows?.get(); return w && !w.isDestroyed() ? [w] : [] }
      const homeName = () => connections.get(home.id())?.name ?? 'your server'
      shareDirect = createShareDirect({
        settings: () => settings, save: (change) => applySettings(change), home, connections, headers: () => shareWindows.headers(), words: connectionMessage,
        onChange: () => tray?.refresh(trayState()), folder: (one, action, args, signal) => folders.handle(one, action, args, signal),
        async pick(taken) {
          const picked = await dialog.showOpenDialog(...parentWindow(), { title: `Choose a folder for agents of ${homeName()}`, properties: ['openDirectory'] })
          return picked.canceled || !picked.filePaths[0] ? {} : folders.add(picked.filePaths[0], taken)
        },
        async confirm(one, change) {
          const { response } = await dialog.showMessageBox(...parentWindow(), {
            type: 'question', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1,
            message: change.write ? `Let agents of ${homeName()} change files in "${one.name}"?` : `Also share what .gitignore leaves out in "${one.name}"?`,
            detail: change.write ? 'They cannot delete files. Old versions stay here for 7 days.' : 'These are often builds and settings. Files with keys are still left out.',
          })
          return response === 0
        },
      })
      browserHost = createBrowserHost({ BrowserWindow, session })
      browserServer = await startBrowserServer(browserHost)
      const nodeFile = nodeBinaryFor(resources)
      const hostPath = hostPathOf(process.platform, [...ownPrograms(homedir()), ...prepareAgentPaths({ userData, runtime: process.execPath, ...(nodeFile ? { nodeDir: dirname(nodeFile) } : {}) })])
      const npmCli = join(resources, 'dsh', 'plugin', 'node_modules', 'npm', 'bin', 'npm-cli.js')
      agentSetup = createAgentSetup({
        userData, npm: fs.existsSync(npmCli) ? { command: nodeFile ?? process.execPath, args: [npmCli] } : undefined,
        env: () => agentEnv(process.platform, { home: homedir(), path: hostPath }), find: (command) => findProgram(command, hostPath),
        openExternal: (url) => { void shell.openExternal(url) },
        changed: async () => { if (handle) await listBrains({ apiUrl: handle.apiUrl, headers: { authorization: `Bearer ${handle.key}`, 'openai-beta': 'agents=v1', [HEADER]: handle.launchToken } }, { refresh: true }) },
      })
      handle = await startAgentry({ asleep: !home.startsAwake(), deviceId: shareWindows.deviceId(), trustedHosts, hostPath, cuaDriver: screenDriverFor(resources), browser: { url: browserServer.url, token: browserServer.token }, workspaceRoot, resources, userData, dev, features: settings.features, ui: settings.ui, modelKey: secrets.get('model-key'), secrets, onState })
    } catch (error) {
      console.error(String(error?.message ?? error))
      if (noWindow) app.exit(1)
      else { dialog.showErrorBox('Agentry cannot start', String(error?.message ?? error)); app.exit(1) }
      return
    }

    const place = resolvePaths({ resources, dev })
    hosted = createHostedSandboxes({ file: place.hostedSandboxes, runtime: process.execPath, guard: place.guard, userData, secrets, settings: () => settings, save: (change) => applySettings(change), call: callApi })
    handle.ready.then(() => { if (handle.isAwake()) home.awake() }).catch(() => {})
    const dockerPath = hostPathOf(process.platform)
    const dockerFor = { docker: () => findProgram('docker', dockerPath), env: () => agentEnv(process.platform, { home: homedir(), path: dockerPath }), call: callApi }
    const addonSetup = createAddonSetup(dockerFor)
    const callServer = createServerCall({ connections })
    const serverSandbox = createServerSandbox({ connections, callServer, call: callApi })
    const sandboxSetup = createSandboxSetup({
      composeFile: app.isPackaged ? join(process.resourcesPath, 'sandbox-setup', 'compose.yaml') : join(here, 'sandbox-setup', 'compose.yaml'),
      ...dockerFor,
      ...(process.env.AGENTRY_SANDBOX_TAG ? { tag: process.env.AGENTRY_SANDBOX_TAG } : {}),
    })

    if (noWindow) {
      // Windows has no signal a windowless app can be sent, and a GUI-subsystem exe gets no stdin: creating
      // `<userData>/quit-now` takes the same path as the tray's Quit (used by tests).
      const quitFile = join(userData, 'quit-now')
      const watch = setInterval(() => {
        if (!fs.existsSync(quitFile)) return
        clearInterval(watch)
        try { fs.rmSync(quitFile) } catch { /* gone */ }
        lifecycle.quit()
      }, 300)
      handle.ready.then(() => out('AGENTRY_READY', { launchToken: handle.launchToken, webUrl: handle.webUrl, apiUrl: handle.apiUrl, key: handle.key, pids: handle.pids(), shellPid: process.pid, userData }))
      return
    }

    // Connections: This computer plus saved servers. The web child serves them all; the window lives in
    // that connection's own browser session.
    const ports = [Number(new URL(handle.webUrl).port), Number(new URL(handle.apiUrl).port)]
    guard = createSessionGuard({ app, session, ports, token: handle.launchToken, share: process.platform === 'linux' ? { partition: partitionFor(LOCAL_ID), desktopCapturer } : undefined })
    guard.block(session.defaultSession)
    const local = connections.get(LOCAL_ID)
    const reachable = async (c) => (await connections.reach(c.id, 3000)).ok
    // Home opens first. A home that is a server and does not answer is said so: never another place's chats in its stead.
    const start = home.isServer() ? { connection: connections.get(home.id()) } : await startupConnection({ active: connections.active(), local, reachable })
    const isDown = home.isServer() && !(await reachable(start.connection).catch(() => false))
    if (start.fellBack || home.isServer()) connections.setActive(start.connection.id)
    await handle.switchApi(start.connection.kind === 'server' ? start.connection.url : null)
    guard.own(partitionFor(start.connection.id), start.connection.kind === 'server' ? start.connection.url : handle.apiUrl)

    windows = createWindowController({
      BrowserWindow, shell, webUrl: handle.webUrl, preload: join(here, 'preload.cjs'), pagesDir: join(here, 'pages'), icon: join(here, 'assets', 'icon.png'),
      partition: partitionFor(start.connection.id), title: titleFor(start.connection),
      onClose: (event) => lifecycle.onWindowClose(event),
      beforeApp: () => manager.signInActive(),
      needsApi: () => connections.active().id === LOCAL_ID,
    })
    windows.setIdentity({ title: titleFor(start.connection), color: start.connection.kind === 'server' ? DOT_COLORS[start.connection.color] : null })
    if (start.fellBack) windows.setNotice(`${start.fellBack.name} did not answer, showing This computer`)
    manager = createManager({
      connections, handle, windows,
      cookies: (partition) => guard.own(partition).cookies,
      prepare: (partition, place) => guard.own(partition, place),
      clearPartition: async (partition) => { const sess = session.fromPartition(partition); await sess.clearStorageData(); await sess.clearCache() },
      wake: () => home.wake(), isAwake: () => handle.isAwake(),
      onActivated: (c) => {
        home.consider()
        // Made here only once this computer is opened: with a server as home, setup never asked for a model.
        if (c.id === LOCAL_ID && settings.home !== null && needsWelcome(settings, secrets)) windows.showWelcome({ folder: workspaceRoot })
      },
      onRemoved: (id) => { if (settings.home === id) home.set(LOCAL_ID); void shareWindows.follow(); void shareDirect.follow() },
      signIn, appVersion: app.getVersion(), colors: DOT_COLORS,
      onChange: () => { tray?.refresh(trayState()); windows?.get()?.webContents.send('connections:changed') },
    })
    registerConnectionsIpc({ ipcMain, pageUrl: windows.pageUrl('connections.html'), manager })
    /** What the page about a home that does not answer shows. */
    const downState = async () => {
      const c = connections.active()
      const found = c.kind === 'server' ? await connections.reach(c.id, 3000) : { ok: true }
      return { name: c.name, ok: found.ok === true, ...(found.ok ? {} : { message: connectionMessage(found.error) }) }
    }
    registerHomeIpc({ ipcMain, pageUrl: windows.pageUrl('home-down.html'), actions: {
      state: downState,
      retry: async () => { const now = await downState(); if (now.ok) windows.leaveConnections(); return now },
      openLocal: async () => { const r = await manager.select(LOCAL_ID); return r.result === 'switched' ? {} : { message: 'Agentry on this computer did not start.' } },
      servers: () => { windows.showConnections(); return {} },
    } })
    /** Where Agentry does its work from now on: a place that answers, shown at once. */
    async function changeHome(id, options) {
      const c = connections.get(String(id ?? ''))
      if (!c) return { error: 'That place is not saved here.' }
      const moved = await manager.select(c.id)
      if (moved.result !== 'switched') return { error: c.kind === 'server' ? `${c.name} is not answering.` : 'Agentry on this computer did not start.' }
      home.set(c.id)
      home.consider(options)
      void shareWindows.follow()
      void shareDirect.follow()
      return { ok: true }
    }
    /** The bots that stop when this computer sleeps, by name. */
    const localBots = async () => {
      if (!handle.isAwake()) return []
      const { body } = await callApi('GET', '/bots?limit=100')
      return (body?.data ?? []).map((bot) => String(bot.name ?? '')).filter(Boolean)
    }
    app.on('browser-window-focus', () => manager.focus())
    manager.start()
    windows.setState(handle.state())
    const apiCall = { apiUrl: handle.apiUrl, headers: { authorization: `Bearer ${handle.key}`, 'openai-beta': 'agents=v1', [HEADER]: handle.launchToken } }
    registerFirstRunIpc({
      ipcMain, secrets,
      ui: { save: async (scope) => { if (!UI_SCOPES.includes(scope)) return { error: 'bad' }; applySettings({ ui: scope }); await handle.update({ ui: scope }); return { ok: true } } },
      models: { list: () => listProviders(apiCall), discover: (id, key) => discoverModels(apiCall, id, key), save: (id, key, chosen) => saveProvider(apiCall, id, key, chosen) },
      agents: agentSetup,
      home: async (input) => {
        if (input === null) { applySettings({ home: LOCAL_ID }); return { ok: true } }
        const added = await manager.add(input)
        // Saved already, by a try before this one that did not finish.
        const id = added.id ?? (added.error === 'duplicate' ? connections.list().find((c) => c.kind === 'server' && c.url === parseServerUrl(input.url).url)?.id : undefined)
        if (id === undefined) return added
        applySettings({ home: id })
        windows.leaveWelcome()
        const moved = await changeHome(id, { now: true })
        return moved.error ? { error: 'failed', message: moved.error } : moved
      },
      brain: { list: () => listBrains(apiCall, { refresh: true }), save: (brain) => saveBrain(apiCall, brain) }, isOurPage: (url) => url.startsWith('file://'),
      onSaved: async (key) => { applySettings({ setupDone: true }); await handle.update({ modelKey: key }) },
      onLater: () => { applySettings({ setupDone: true }) },
      folder: {
        pick: pickFolder,
        finish: async (value) => {
          const result = keyOnly ? { ok: true } : await changeWorkspace(value)
          if (result.error) return result
          keyOnly = false
          applySettings({ setupSeen: SETUP_VERSION })
          windows.leaveWelcome()
          return { ok: true }
        },
      },
    })
    registerFolderDialogIpc({ ipcMain, dialog, window: () => windows?.get(), webUrl: () => handle.webUrl, calls: {
        'home-state': async () => ({ home: home.id(), places: manager.places(), bots: home.isServer() ? [] : await localBots(), hasLocal: ownServerId(userData) !== undefined, move: move.state() }),
        'move-preview': (id) => move.preview(String(id ?? '')), 'move-copy': async (id) => { const done = await move.copy(String(id ?? '')); home.consider(); return done }, 'move-cancel': async () => { const done = await move.cancel(); home.consider(); return done },
        'move-start': async () => { const done = await move.start(); return done.ok ? changeHome(done.server) : done }, 'move-undo': async () => { const done = await move.undo(); return done.ok ? changeHome(LOCAL_ID) : done },
        'home-set': (id) => changeHome(id),
        // Sharing is this computer's own: a server's settings do not show it.
        'share-state': () => (connections.active().id === LOCAL_ID ? shareControl.state() : null), 'share-set': async (on) => { await home.wake(); const done = await shareControl.set(on === true); home.consider(); return done }, places: () => manager.places(), 'open-place': (id) => manager.select(String(id ?? '')), 'sandbox-setup': (input) => (connections.active().id !== LOCAL_ID ? { error: 'elsewhere' } : setupAction(sandboxSetup, input?.action, hosted, input)), agent: (input) => (connections.active().id !== LOCAL_ID ? (['state', 'versions'].includes(input?.action) ? {} : { error: 'elsewhere' }) : agentAction(agentSetup, input?.action, input?.id, input?.value)), 'ui-state': () => ({ ui: settings.ui ?? 'both' }),
        // This computer's screen for its view beside a bot's chat: one picture of the main screen, only to the app's own local page (checked by origin in folder-dialog.mjs). Wayland asks through a system dialog each time, so there it is not offered.
        'screen-frame': async () => {
          if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland') return { error: 'unsupported' }
          const [main] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1600, height: 1000 } })
          if (!main || main.thumbnail.isEmpty()) return { error: 'none' }
          const size = main.thumbnail.getSize()
          return { image: `data:image/jpeg;base64,${main.thumbnail.toJPEG(72).toString('base64')}`, width: size.width, height: size.height, busy: screenState.get().busy, stopped: screenState.get().stopped }
        },
        'share-windows-state': () => (connections.active().id === home.id() ? shareWindows.state() : null),
        'share-windows-set': (on) => (connections.active().id === home.id() ? shareWindows.set(on === true) : { error: 'Open your home first.' }),
        'share-direct-state': () => (connections.active().id === home.id() ? shareDirect.state() : null),
        'share-program-set': (change) => (connections.active().id === home.id() ? shareDirect.setProgram(change) : { error: 'Open your home first.' }),
        'share-folder-add': () => (connections.active().id === home.id() ? shareDirect.addFolder() : { error: 'Open your home first.' }),
        'share-folder-set': (change) => (connections.active().id === home.id() ? shareDirect.setFolder(change) : { error: 'Open your home first.' }),
        'server-sandboxes': (id) => (connections.active().id !== LOCAL_ID ? { error: 'elsewhere' } : id === undefined ? serverSandbox.servers() : serverSandbox.use(String(id))),
        'addon-setup': (input) => (connections.active().id !== LOCAL_ID ? { error: 'elsewhere' } : addonAction(addonSetup, input?.action, input?.id)),
        'stop-key': (action) => stopKeyAction(action, { dir: linkDir(resources, { dev }) }),
        'screen-helper': (action) => (action === 'set-up' ? gnomeHelper.setUp() : gnomeHelper.state()),
        'screen-stop': async (on) => { const next = await screenState.stop(on === true); tray?.refresh(trayState()); return { ok: true, stopped: next.stopped } }, 'ui-set': async (scope) => { if (!UI_SCOPES.includes(scope)) return { error: 'bad' }; await trayState().handlers.ui(scope); tray?.refresh(trayState()); return { ok: true } } },
      actions: { 'share-windows': () => shareWindows.show(), 'share-old-versions': () => { const dir = join(userData, 'folder-versions'); fs.mkdirSync(dir, { recursive: true }); void shell.openPath(dir) }, 'servers': () => trayState().handlers.manageConnections(), 'model-key': () => trayState().handlers.modelKey(), 'workspace-folder': () => { void trayState().handlers.workspaceFolder() } }, defaultPath: () => workspaceRoot ?? undefined })
    if (settings.home === null) windows.showWelcome({ folder: workspaceRoot, home: 'ask' })
    else if (isDown) windows.showDown()
    else if (connections.active().id !== LOCAL_ID) { /* its own setup is for when this computer is opened */ }
    else if (needsWelcome(settings, secrets)) windows.showWelcome({ folder: workspaceRoot })
    // Setup was finished before it had these steps: show only the new ones (what the window shows, the brain).
    else if (settings.setupSeen < SETUP_VERSION) { keyOnly = true; windows.showWelcome({ only: 'new' }) }
    {
      const h = trayState().handlers
      Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate({ platform: process.platform, handlers: { servers: h.manageConnections, modelKey: h.modelKey, workspaceFolder: h.workspaceFolder, quit: h.quit } })))
    }
    tray = createTray({ Tray, Menu, nativeImage, icon: join(here, 'assets', process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png') }, trayState())
    if (settings.capture && !capture.set(true)) console.error(`capture: another program uses ${CAPTURE_KEY_WORDS}`)
    if (!flag('--hidden')) windows.create()
    void move.tidy()
    void shareWindows.follow()
    void shareDirect.follow()
  })
}
