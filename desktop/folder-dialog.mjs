// The system folder dialog for the web app's own pages ("This computer" folders: a chat, a project or a bot works in
// the folder the person picks). Only the local web server's pages may ask (checked here by address, below the page's
// JavaScript); a hosted server's pages and any other frame get `forbidden`. The dialog's answer is a raw path: the
// Agentry API applies the folder rules (drive, home, system and data folders) and answers with the reason.
export const CHANNEL_CHOOSE_FOLDER = 'host:choose-folder'

/** True for an address on the local web server's origin (and only that origin). */
export const isLocalWebPage = (url, webUrl) => {
  if (typeof url !== 'string' || typeof webUrl !== 'string') return false
  try { return new URL(url).origin === new URL(webUrl).origin } catch { return false }
}

/**
 * @param {{ ipcMain: any, dialog: { showOpenDialog(...args: any[]): Promise<{ canceled: boolean, filePaths: string[] }> },
 *   window(): any, webUrl(): string, defaultPath(): string | undefined }} deps
 */
export function registerFolderDialogIpc({ ipcMain, dialog, window, webUrl, defaultPath, actions, calls }) {
  // Settings in the web app opens the app's own windows by name (a local page asks; only these names do anything).
  ipcMain.handle('host:action', (event, name) => {
    if (!isLocalWebPage(event.senderFrame?.url, webUrl())) return { error: 'forbidden' }
    const run = actions && Object.hasOwn(actions, name) ? actions[name] : undefined
    if (!run) return { error: 'unknown' }
    run()
    return { ok: true }
  })
  // The same for the few settings that answer with data (the sharing switch's state).
  ipcMain.handle('host:call', async (event, name, arg) => {
    if (!isLocalWebPage(event.senderFrame?.url, webUrl())) return { error: 'forbidden' }
    const run = calls && Object.hasOwn(calls, name) ? calls[name] : undefined
    if (!run) return { error: 'unknown' }
    try { return await run(arg) } catch { return { error: 'failed' } }
  })
  let open = null // one dialog at a time
  ipcMain.handle(CHANNEL_CHOOSE_FOLDER, async (event) => {
    if (!isLocalWebPage(event.senderFrame?.url, webUrl())) return { error: 'forbidden' }
    if (open) return open
    open = (async () => {
      try {
        const parent = window()
        const options = { title: 'Choose a folder', properties: ['openDirectory'], ...(defaultPath() ? { defaultPath: defaultPath() } : {}) }
        const picked = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options))
        if (picked.canceled || !picked.filePaths[0]) return { canceled: true }
        return { path: picked.filePaths[0] }
      } finally { open = null }
    })()
    return open
  })
}
