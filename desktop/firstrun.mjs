// First run: ask for the model key once, then which brain new chats and bots start with, then the workspace folder. The key goes to the OS keychain (secrets.mjs) and to the API child only.
import { WeakBackendError } from './secrets.mjs'

export const CHANNEL_SAVE = 'firstrun:save-key'
export const CHANNEL_LATER = 'firstrun:later'
export const CHANNEL_BRAINS = 'firstrun:brains'
export const CHANNEL_SAVE_BRAIN = 'firstrun:save-brain'
export const CHANNEL_PROVIDERS = 'firstrun:providers'
export const CHANNEL_DISCOVER = 'firstrun:discover'
export const CHANNEL_SAVE_PROVIDER = 'firstrun:save-provider'
export const CHANNEL_SAVE_UI = 'firstrun:save-ui'
export const CHANNEL_AGENT = 'firstrun:agent'
export const CHANNEL_PICK_FOLDER = 'firstrun:pick-folder'
export const CHANNEL_FINISH = 'firstrun:finish'
export const CHANNEL_HOME = 'firstrun:home'

/** One call for everything a page may do with an agent (`agent-setup.mjs`); only these names do anything. */
export function agentAction(agents, action, id, value) {
  const name = String(id ?? '')
  switch (action) {
    case 'state': return agents.state()
    case 'install': return agents.install(name)
    case 'versions': return agents.versions()
    case 'update': return agents.update(name)
    case 'sign-in': return agents.signIn(name)
    case 'open-link': return agents.openLink(name)
    case 'code': return agents.giveCode(name, typeof value === 'string' ? value : '')
    case 'cancel': return agents.cancel(name)
    default: return { error: 'unknown' }
  }
}

/** What a person typed as the key of a server: a key, or the one-time code the other computer shows. */
export const keyOrCode = (text) => { const given = String(text ?? '').trim(); return /^[A-HJKMNP-Z2-9]{12}$/i.test(given.replace(/[\s-]/g, '')) ? { code: given, key: '' } : { key: given, code: '' } }

/** Show the welcome page when there is no model key and the person has not chosen "Set up later". */
export function needsWelcome(settings, secrets) {
  return !settings.setupDone && !secrets.has('model-key')
}

/**
 * @param {{ ipcMain: any, secrets: any, isOurPage(url: string): boolean,
 *   onSaved(key: string): void | Promise<void>, onLater(): void,
 *   ui?: { save(scope: string): Promise<object> },
 *   brain?: { list(): Promise<object[]>, save(brain: { tool: string } | null): Promise<object> },
 *   agents?: { state(): object, install(id: string): Promise<object>, signIn(id: string): Promise<object>, openLink(id: string): object, giveCode(id: string, code: string): object, cancel(id: string): object },
 *   folder?: { pick(): Promise<object>, finish(path: string | null): Promise<object> } }} deps
 *   `folder` is the workspace step: `pick` the native folder dialog (run
 *   here, in the main process), `finish` saves the choice (null = the default) and leaves the welcome page.
 */
export function registerFirstRunIpc({ ipcMain, secrets, isOurPage, onSaved, onLater, folder, brain, ui, models, agents, home }) {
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
  if (home) {
    // null: this computer. Otherwise a server's address and its key or code.
    ipcMain.handle(CHANNEL_HOME, async (event, input) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return home(input === null ? null : { url: String(input?.url ?? ''), ...keyOrCode(input?.secret) })
    })
  }
  if (models) {
    ipcMain.handle(CHANNEL_PROVIDERS, async (event) => (trusted(event) ? { providers: await models.list() } : { error: 'forbidden' }))
    ipcMain.handle(CHANNEL_DISCOVER, async (event, id, key) => (trusted(event) ? models.discover(String(id), String(key)) : { error: 'forbidden' }))
    ipcMain.handle(CHANNEL_SAVE_PROVIDER, async (event, id, key, chosen) => {
      if (!trusted(event)) return { error: 'forbidden' }
      const result = await models.save(String(id), String(key), Array.isArray(chosen) ? chosen.map(String) : [])
      if (result.ok) onLater()
      return result
    })
  }
  if (ui) {
    ipcMain.handle(CHANNEL_SAVE_UI, async (event, value) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return ui.save(typeof value === 'string' ? value : '')
    })
  }
  if (brain) {
    ipcMain.handle(CHANNEL_BRAINS, async (event) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return { agents: await brain.list() }
    })
    ipcMain.handle(CHANNEL_SAVE_BRAIN, async (event, value) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return brain.save(value === null ? null : { tool: typeof value?.tool === 'string' ? value.tool : '' })
    })
  }
  if (agents) {
    ipcMain.handle(CHANNEL_AGENT, (event, action, id, value) => (trusted(event) ? agentAction(agents, action, id, value) : { error: 'forbidden' }))
  }
  if (folder) {
    ipcMain.handle(CHANNEL_PICK_FOLDER, async (event) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return folder.pick()
    })
    ipcMain.handle(CHANNEL_FINISH, async (event, value) => {
      if (!trusted(event)) return { error: 'forbidden' }
      return folder.finish(typeof value === 'string' && value.trim() ? value : null)
    })
  }
}
