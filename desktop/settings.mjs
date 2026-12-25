// The person's choices, in `<userData>/settings.json` (never the shell environment). Missing file = first run.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const KNOWN_FEATURES = ['bots']
/** What the window shows: both, chats and agents only, or bots only (the API keeps everything either way). */
export const UI_SCOPES = ['both', 'chat', 'bots']
/** Bumped when setup gains a step; a person who finished an older setup sees only the steps added since. 2: Show and Brain. */
export const SETUP_VERSION = 2
const DEFAULTS = { features: ['bots'], autostart: true, setupDone: false, workspaceRoot: null, workspaceGranted: null, sandboxUrl: null, hostedPort: null, ui: 'both', setupSeen: 0, share: false, home: null, shareWindows: null, deviceId: null }

/** @returns {{ features: string[], autostart: boolean, setupDone: boolean, workspaceRoot: string | null, firstRun: boolean }} */
export function loadSettings(dir) {
  const file = join(dir, 'settings.json')
  if (!existsSync(file)) return { ...DEFAULTS, firstRun: true }
  let raw = {}
  try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch { /* unreadable: defaults */ }
  return {
    features: Array.isArray(raw.features) ? raw.features.filter((f) => KNOWN_FEATURES.includes(f)) : DEFAULTS.features,
    autostart: typeof raw.autostart === 'boolean' ? raw.autostart : DEFAULTS.autostart,
    setupDone: raw.setupDone === true,
    workspaceRoot: typeof raw.workspaceRoot === 'string' && raw.workspaceRoot.trim() ? raw.workspaceRoot : null,
    workspaceGranted: typeof raw.workspaceGranted === 'string' ? raw.workspaceGranted : null,
    setupSeen: Number.isInteger(raw.setupSeen) ? raw.setupSeen : 0,
    share: raw.share === true,
    // Which Agentry does the work: `local`, or the id of a saved server; null until setup asked. Older versions only had this computer.
    home: 'home' in raw ? (typeof raw.home === 'string' && raw.home ? raw.home : null) : 'local',
    // The server this computer's windows are shared with, and this computer's name for servers (share-windows.mjs).
    shareWindows: typeof raw.shareWindows === 'string' && raw.shareWindows ? raw.shareWindows : null,
    deviceId: typeof raw.deviceId === 'string' && /^[\w-]{8,64}$/.test(raw.deviceId) ? raw.deviceId : null,
    ui: UI_SCOPES.includes(raw.ui) ? raw.ui : DEFAULTS.ui,
    sandboxUrl: typeof raw.sandboxUrl === 'string' && raw.sandboxUrl.trim() ? raw.sandboxUrl : null,
    // Set once E2B or Daytona is connected (hosted-sandboxes.mjs).
    hostedPort: Number.isInteger(raw.hostedPort) && raw.hostedPort > 0 && raw.hostedPort < 65536 ? raw.hostedPort : null,
    firstRun: false,
  }
}

export function saveSettings(dir, settings) {
  mkdirSync(dir, { recursive: true })
  const { firstRun: _firstRun, ...stored } = settings
  const file = join(dir, 'settings.json')
  const partial = `${file}.${process.pid}.tmp`
  writeFileSync(partial, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 })
  renameSync(partial, file)
  try { chmodSync(file, 0o600) } catch { /* not supported */ }
}
