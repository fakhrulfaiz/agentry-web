// GNOME on Wayland tells no program about the windows of others, so the screen helper (cua-driver) needs a small extension
// of its own in GNOME (`resources/cua/wayland-helper`). The person sets it up once, with a button in the bot's settings;
// GNOME loads it at the next sign-in. Agentry Link uses the same extension, and a newer one stays.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

/** Newer ones are left out: the extension ended whole sessions on GNOME 50 (trycua/cua issue 3985). */
const OLDEST = 45
const NEWEST = 49
const EXTENSION = ['.local', 'share', 'gnome-shell', 'extensions', 'winrects@cua', 'metadata.json']

/**
 * @param {{ driver: string | undefined, env?: Record<string, string | undefined>, home?: string,
 *   run?: (file: string, args: string[]) => Promise<string>, exists?: (file: string) => boolean }} opts `driver`: the path of cua-driver, absent when this build has none.
 */
export function createGnomeHelper({ driver, env = process.env, home = homedir(), exists = existsSync, run = async (file, args) => (await promisify(execFile)(file, args, { timeout: 20_000 })).stdout }) {
  const ask = (...args) => run('gdbus', ['call', '--session', '--timeout', '3', ...args])
  /** @returns {Promise<{ state: 'none' | 'ready' | 'missing' | 'sign-in' | 'unsupported', version?: string }>} `none`: not needed here. */
  async function state() {
    if (!driver || env.XDG_SESSION_TYPE !== 'wayland' || !/gnome/i.test(env.XDG_CURRENT_DESKTOP ?? '')) return { state: 'none' }
    const shell = await ask('-d', 'org.gnome.Shell', '-o', '/org/gnome/Shell', '-m', 'org.freedesktop.DBus.Properties.Get', 'org.gnome.Shell', 'ShellVersion').catch(() => '')
    const version = /'(\d+)[^']*'/.exec(shell)?.[1]
    if (version !== undefined && (Number(version) < OLDEST || Number(version) > NEWEST)) return { state: 'unsupported', version }
    const ready = await ask('-d', 'org.cua.WinRects', '-o', '/org/cua/WinRects', '-m', 'org.cua.WinRects.GetVersion').then(() => true, () => false)
    if (ready) return { state: 'ready' }
    return { state: exists(join(home, ...EXTENSION)) ? 'sign-in' : 'missing' }
  }
  return {
    state,
    /** Installs and turns on the extension; it works after the next sign-in. */
    async setUp() {
      const now = await state()
      if (now.state !== 'missing') return now
      await run('bash', [join(driver, '..', 'wayland-helper', 'install.sh')])
      return state()
    },
  }
}
