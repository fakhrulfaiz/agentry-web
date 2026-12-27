// The tray icon and its menu: Open, Model key, Workspace folder, Start at login, Features, Quit.
export const FEATURE_LABELS = { bots: 'Bots' }

/**
 * The menu as a plain template (Electron's Menu.buildFromTemplate takes it as is).
 * @param {{ autostart: boolean, features: string[], known: string[], handlers: { open(): void, modelKey(): void, workspaceFolder(): void, selectConnection(id: string): void, manageConnections(): void, autostart(on: boolean): void, feature(id: string, on: boolean): void, quit(): void } }} s
 */
export function trayTemplate(s) {
  return [
    { label: 'Open', click: () => s.handlers.open() },
    { label: 'Model key', click: () => s.handlers.modelKey() },
    { label: 'Workspace folder...', click: () => s.handlers.workspaceFolder() },
    {
      label: `Server: ${(s.connections ?? []).find((c) => c.active)?.name ?? 'This computer'}`,
      submenu: [
        ...(s.connections ?? []).map((c) => ({ label: c.name, type: 'radio', checked: c.active, ...(c.icon ? { icon: c.icon } : {}), click: () => s.handlers.selectConnection(c.id) })),
        { type: 'separator' },
        { label: 'Add server...', click: () => s.handlers.manageConnections() },
        { label: 'Manage...', click: () => s.handlers.manageConnections() },
      ],
    },
    ...(s.ports ? [{ label: `Listening on 127.0.0.1: API ${s.ports.api}, web ${s.ports.web}`, enabled: false }] : []),
    ...(s.screen ? [
      ...(s.screen.busy && !s.screen.stopped ? [{ label: 'A bot is using your screen', enabled: false }] : []),
      { label: s.screen.stopped ? 'Let bots use the screen again' : 'Stop bots using the screen', click: () => s.handlers.screenStop(!s.screen.stopped) },
    ] : []),
    ...(s.windows ? [
      { type: 'separator' },
      ...(s.windows.list ? [{ label: 'Shared windows...', click: () => s.handlers.sharedWindows() }] : []),
      ...(s.windows.paused ? [{ label: 'Let agents go on', click: () => s.handlers.resumeSharing() }] : []),
      { label: s.windows.shared > 0 ? `Stop sharing (${s.windows.shared})` : 'Nothing is shared', enabled: s.windows.shared > 0, click: () => s.handlers.stopSharing() },
    ] : []),
    { type: 'separator' },
    ...(s.capture ? [{ label: `Capture the window in front with ${s.capture.keys}`, type: 'checkbox', checked: s.capture.on, click: (item) => s.handlers.capture(item.checked) }] : []),
    { label: 'Start at login', type: 'checkbox', checked: s.autostart, click: (item) => s.handlers.autostart(item.checked) },
    {
      label: 'Show',
      submenu: [['both', 'Chats and bots'], ['chat', 'Chats and agents only'], ['bots', 'Bots only']].map(([id, label]) => ({ label, type: 'radio', checked: (s.ui ?? 'both') === id, click: () => s.handlers.ui(id) })),
    },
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
  const build = (state) => {
    tray.setToolTip(state.windows?.paused ? 'Agentry: agents may not use this computer now' : state.windows?.busy ? 'Agentry: your home server is using this computer' : state.screen?.busy && !state.screen.stopped ? 'Agentry: a bot is using your screen' : (state.tooltip ?? 'Agentry'))
    tray.setContextMenu(Menu.buildFromTemplate(trayTemplate(state)))
  }
  build(s)
  tray.on('click', () => s.handlers.open())
  return { refresh: build, destroy: () => tray.destroy(), template }
}
