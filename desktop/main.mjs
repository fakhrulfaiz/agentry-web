// Agentry desktop shell (Electron main process). Starts the local API host and the web server as supervised children
// on free loopback ports, shows the web app in one window, keeps running in the tray and can start at login.
//
//   electron desktop [--dev] [--hidden] [--no-window] [--no-sandbox] [--user-data=<dir>]
//
//   --dev          use `desktop/resources` if assembled, otherwise the repo checkouts (see paths.mjs)
//   --hidden       start in the tray without opening the window (what start at login passes)
//   --no-window    run everything except the window and the tray, and print machine-readable lines on stdout
//                  (`AGENTRY_READY {...}` once both children answer, `AGENTRY_STATE {...}` on each change):
//                  used by the smoke test (xvfb, no display needed for the window itself)
//   --user-data=   use this data directory (default: Electron's userData, e.g. ~/.config/Agentry)
//
// Children never inherit this process's environment (env.mjs) and no .env file is read.
import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, safeStorage, session, shell } from 'electron'
import fs from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setAutostart } from './autostart.mjs'
import { startAgentry } from './children.mjs'
import { needsWelcome, registerFirstRunIpc } from './firstrun.mjs'
import { createLifecycle } from './lifecycle.mjs'
import { runtimeProblem } from './runtime-check.mjs'
import { signIn } from './signin.mjs'
import { createSecrets } from './secrets.mjs'
import { KNOWN_FEATURES, loadSettings, saveSettings } from './settings.mjs'
import { createTray } from './tray.mjs'
import { createWindowController } from './window.mjs'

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

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  run()
}

function run() {
  const userData = app.getPath('userData')
  let settings = loadSettings(userData)
  let handle = null
  let windows = null
  let tray = null

  const lifecycle = createLifecycle({
    getWindow: () => windows?.get() ?? null,
    createWindow: () => windows.create(),
    stopChildren: async () => { await handle?.stop() },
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

  function applySettings(next) {
    settings = { ...settings, ...next, firstRun: false }
    saveSettings(userData, settings)
    tray?.refresh(trayState())
  }

  const trayState = () => ({
    autostart: settings.autostart, features: settings.features, known: KNOWN_FEATURES,
    handlers: {
      open: () => lifecycle.onSecondInstance(),
      modelKey: () => { windows?.showWelcome(); lifecycle.onSecondInstance() },
      autostart: (on) => { applySettings({ autostart: on }); setAutostart(on, process.platform, { app, fs, home: homedir(), exec: process.env.APPIMAGE ?? process.execPath }) },
      feature: async (id, on) => {
        const features = on ? [...new Set([...settings.features, id])] : settings.features.filter((f) => f !== id)
        applySettings({ features })
        await handle?.update({ features })
      },
      quit: () => lifecycle.quit(),
    },
  })

  app.whenReady().then(async () => {
    const secrets = createSecrets({ safeStorage, dir: join(userData, 'secrets') })
    if (settings.firstRun && !noWindow) {
      setAutostart(settings.autostart, process.platform, { app, fs, home: homedir(), exec: process.env.APPIMAGE ?? process.execPath })
    }
    if (settings.firstRun) applySettings({})

    const onState = (state) => {
      if (noWindow) out('AGENTRY_STATE', { ...state, pids: handle?.pids() })
      windows?.setState(state)
    }
    try {
      handle = await startAgentry({ resources: app.isPackaged ? process.resourcesPath : join(here, 'resources'), userData, dev, features: settings.features, modelKey: secrets.get('model-key'), secrets, onState })
    } catch (error) {
      console.error(String(error?.message ?? error))
      if (noWindow) app.exit(1)
      else { dialog.showErrorBox('Agentry cannot start', String(error?.message ?? error)); app.exit(1) }
      return
    }

    if (noWindow) {
      handle.ready.then(() => out('AGENTRY_READY', { webUrl: handle.webUrl, apiUrl: handle.apiUrl, key: handle.key, pids: handle.pids(), shellPid: process.pid, userData }))
      return
    }

    windows = createWindowController({
      BrowserWindow, shell, webUrl: handle.webUrl, preload: join(here, 'preload.cjs'), pagesDir: join(here, 'pages'), icon: join(here, 'assets', 'icon.png'),
      onClose: (event) => lifecycle.onWindowClose(event),
      beforeApp: () => signIn({ webUrl: handle.webUrl, key: handle.key, cookies: session.defaultSession.cookies }),
    })
    windows.setState(handle.state())
    registerFirstRunIpc({
      ipcMain, secrets, isOurPage: (url) => url.startsWith('file://'),
      onSaved: async (key) => { applySettings({ setupDone: true }); windows.leaveWelcome(); await handle.update({ modelKey: key }) },
      onLater: () => { applySettings({ setupDone: true }); windows.leaveWelcome() },
    })
    if (needsWelcome(settings, secrets)) windows.showWelcome()
    tray = createTray({ Tray, Menu, nativeImage, icon: join(here, 'assets', process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png') }, trayState())
    if (!flag('--hidden')) windows.create()
  })
}
