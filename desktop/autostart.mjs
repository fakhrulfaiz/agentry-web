// Start at login. Windows and macOS use Electron's login item; Linux writes an XDG autostart entry.
import { join } from 'node:path'

export const AUTOSTART_FILE = 'agentry.desktop'

/**
 * @param {boolean} enabled
 * @param {NodeJS.Platform} platform
 * @param {{ app: { setLoginItemSettings(s: object): void }, fs: typeof import('node:fs'), home: string, exec?: string }} io
 */
export function setAutostart(enabled, platform, io) {
  if (platform === 'win32' || platform === 'darwin') {
    io.app.setLoginItemSettings({ openAtLogin: enabled, openAsHidden: enabled, args: enabled ? ['--hidden'] : [] })
    return
  }
  const dir = join(io.home, '.config', 'autostart')
  const file = join(dir, AUTOSTART_FILE)
  if (!enabled) {
    io.fs.rmSync(file, { force: true })
    return
  }
  io.fs.mkdirSync(dir, { recursive: true })
  const exec = io.exec ?? process.execPath
  io.fs.writeFileSync(file, [
    '[Desktop Entry]', 'Type=Application', 'Name=Agentry', `Exec="${exec}" --hidden`,
    'X-GNOME-Autostart-enabled=true', 'Terminal=false', '',
  ].join('\n'))
}
