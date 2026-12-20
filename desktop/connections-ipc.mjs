import { sandboxMessage } from './sandbox-service.mjs'
// The calls of the manage-servers page. Only that page (the app's own file, by its exact address) may make them;
// the web app's pages and any other frame get `forbidden`. Keys come in here and go straight to the secrets store.
export const CHANNELS = {
  state: 'connections:state', add: 'connections:add', rekey: 'connections:rekey', remove: 'connections:remove',
  select: 'connections:select', close: 'connections:close',
}

/** True only for the connections page itself. */
export const isOwnPage = (url, pageUrl) => typeof url === 'string' && url.split(/[?#]/)[0] === pageUrl

/**
 * @param {{ ipcMain: any, pageUrl: string, manager: { state(): Promise<object>, add(i: object): Promise<object>, rekey(id: string, key: string): Promise<object>,
 *   remove(id: string): Promise<object>, select(id: string): Promise<object>, leave(): void } }} deps
 */
export function registerConnectionsIpc({ ipcMain, pageUrl, manager, sandbox }) {
  const guarded = (fn) => async (event, ...args) => {
    if (!isOwnPage(event.senderFrame?.url, pageUrl)) return { error: 'forbidden' }
    // A call that breaks is an answer too: the page always has something to say.
    try { return await fn(...args) } catch (error) {
      console.error(`connections: ${error?.code ?? error?.name ?? 'error'}`)
      return { error: 'failed', message: 'Something went wrong on this computer. Try again.' }
    }
  }
  const text = (v) => (typeof v === 'string' ? v : '')
  ipcMain.handle(CHANNELS.state, guarded(() => manager.state()))
  ipcMain.handle(CHANNELS.add, guarded((input) => manager.add({ name: text(input?.name), url: text(input?.url), key: text(input?.key), code: text(input?.code) })))
  ipcMain.handle(CHANNELS.rekey, guarded((id, key) => manager.rekey(text(id), text(key))))
  ipcMain.handle(CHANNELS.remove, guarded((id) => manager.remove(text(id))))
  ipcMain.handle(CHANNELS.select, guarded((id) => manager.select(text(id))))
  if (sandbox) {
    ipcMain.handle('sandbox:state', guarded(async () => {
      const saved = sandbox.service.get()
      const status = await sandbox.service.status()
      return { ...saved, state: status.state, message: status.error ? sandboxMessage(status.error) : '' }
    }))
    ipcMain.handle('sandbox:connect', guarded(async (input) => {
      const result = await sandbox.service.connect({ url: text(input?.url), key: text(input?.key) })
      if (!result.ok) return { error: result.error, message: sandboxMessage(result.error) }
      await sandbox.changed()
      return { ok: true }
    }))
    ipcMain.handle('sandbox:guide', guarded(() => { sandbox.guide?.(); return { ok: true } }))
    ipcMain.handle('sandbox:disconnect', guarded(async () => { sandbox.service.disconnect(); await sandbox.changed(); return { ok: true } }))
  }
  ipcMain.handle(CHANNELS.close, guarded(() => { manager.leave(); return { ok: true } }))
}
