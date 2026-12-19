// First run: ask for the model key once. The key goes to the OS keychain (secrets.mjs) and to the API child only.
import { WeakBackendError } from './secrets.mjs'

export const CHANNEL_SAVE = 'firstrun:save-key'
export const CHANNEL_LATER = 'firstrun:later'

/** Show the welcome page when there is no model key and the person has not chosen "Set up later". */
export function needsWelcome(settings, secrets) {
  return !settings.setupDone && !secrets.has('model-key')
}

/**
 * @param {{ ipcMain: any, secrets: any, isOurPage(url: string): boolean,
 *   onSaved(key: string): void | Promise<void>, onLater(): void }} deps
 */
export function registerFirstRunIpc({ ipcMain, secrets, isOurPage, onSaved, onLater }) {
  // Only the app's own local pages may call these, never the web app's pages.
  const trusted = (event) => isOurPage(event.senderFrame?.url ?? '')
  ipcMain.handle(CHANNEL_SAVE, async (event, value, force) => {
    if (!trusted(event)) return { error: 'forbidden' }
    const key = typeof value === 'string' ? value.trim() : ''
    if (!key) return { error: 'empty' }
    try {
      secrets.set('model-key', key, { force: force === true })
    } catch (error) {
      if (error instanceof WeakBackendError) return { error: 'weak', backend: error.backend }
      return { error: 'failed' }
    }
    await onSaved(key)
    return { ok: true }
  })
  ipcMain.handle(CHANNEL_LATER, (event) => {
    if (!trusted(event)) return { error: 'forbidden' }
    onLater()
    return { ok: true }
  })
}
