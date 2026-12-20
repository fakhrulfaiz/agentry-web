// The application menu: the Mac menu bar (an Agentry menu with Settings on Cmd+, , Edit, View, Window) and the same
// pieces as File / Edit / View / Window elsewhere. Servers, sandbox service, model key and workspace folder live here too,
// so they do not depend on the tray icon being visible. A plain template for Menu.buildFromTemplate.

/** @param {{ platform: string, handlers: { servers(): void, modelKey(): void, workspaceFolder(): void, quit(): void } }} s */
export function appMenuTemplate({ platform, handlers }) {
  const mac = platform === 'darwin'
  const mine = [
    { label: 'Servers and Sandbox...', ...(mac ? { accelerator: 'Cmd+,' } : {}), click: () => handlers.servers() },
    { label: 'Model key...', click: () => handlers.modelKey() },
    { label: 'Workspace folder...', click: () => handlers.workspaceFolder() },
  ]
  const quit = { label: mac ? 'Quit Agentry' : 'Quit', accelerator: mac ? 'Cmd+Q' : 'Ctrl+Q', click: () => handlers.quit() }
  return [
    mac
      ? { label: 'Agentry', submenu: [{ role: 'about' }, { type: 'separator' }, ...mine, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, quit] }
      : { label: 'File', submenu: [...mine, { type: 'separator' }, quit] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close' }] },
  ]
}
