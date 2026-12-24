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
export function registerConnectionsIpc({ ipcMain, pageUrl, manager }) {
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
  ipcMain.handle(CHANNELS.close, guarded(() => { manager.leave(); return { ok: true } }))
}
