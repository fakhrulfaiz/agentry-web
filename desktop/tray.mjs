// The tray icon and its menu: Open, Model key, Workspace folder, Start at login, Features, Quit.
export const FEATURE_LABELS = { bots: 'Bots' }

/**
 * The menu as a plain template (Electron's Menu.buildFromTemplate takes it as is).
 * @param {{ autostart: boolean, features: string[], known: string[], handlers: { open(): void, modelKey(): void, workspaceFolder(): void, autostart(on: boolean): void, feature(id: string, on: boolean): void, quit(): void } }} s
 */
export function trayTemplate(s) {
  return [
    { label: 'Open', click: () => s.handlers.open() },
    { label: 'Model key', click: () => s.handlers.modelKey() },
    { label: 'Workspace folder...', click: () => s.handlers.workspaceFolder() },
    { type: 'separator' },
    { label: 'Start at login', type: 'checkbox', checked: s.autostart, click: (item) => s.handlers.autostart(item.checked) },
    {
      label: 'Features',
      submenu: s.known.map((id) => ({
        label: FEATURE_LABELS[id] ?? id, type: 'checkbox', checked: s.features.includes(id),
        click: (item) => s.handlers.feature(id, item.checked),
      })),
    },
    { type: 'separator' },
    { label: 'Quit', click: () => s.handlers.quit() },
  ]
}

/** @returns {{ refresh(s: object): void, destroy(): void }} */
export function createTray({ Tray, Menu, nativeImage, icon, template }, s) {
  const image = nativeImage.createFromPath(icon)
  if (process.platform === 'darwin') image.setTemplateImage(true)
  const tray = new Tray(image)
  tray.setToolTip('Agentry')
  const build = (state) => tray.setContextMenu(Menu.buildFromTemplate(trayTemplate(state)))
  build(s)
  tray.on('click', () => s.handlers.open())
  return { refresh: build, destroy: () => tray.destroy(), template }
}
