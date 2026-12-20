// The PATH a person's own login shell has. An app started from a menu or dock gets a short PATH and would not see
// tools installed in the person's folders (~/.local/bin, nvm, cargo); the login shell's PATH has them.
import { execFileSync } from 'node:child_process'

/**
 * @param {NodeJS.Platform} platform
 * @param {{ shell?: string, run?: (shell: string, args: string[]) => string }} [opts]
 * @returns {string | undefined} undefined on Windows or when the shell does not answer in time
 */
export function loginShellPath(platform, { shell = process.env.SHELL, run } = {}) {
  if (platform === 'win32' || !shell) return undefined
  const exec = run ?? ((sh, args) => execFileSync(sh, args, { timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  try {
    // Markers keep a shell's start-up chatter out of the value.
    const out = exec(shell, ['-ilc', 'printf "__P__%s__P__" "$PATH"'])
    const m = /__P__(.*?)__P__/s.exec(out)
    return m && m[1] ? m[1] : undefined
  } catch {
    return undefined
  }
}

/** The shell's PATH first, then anything the app already had, without repeats. */
export function mergePaths(shellPath, current, sep = ':') {
  const seen = new Set()
  return [...(shellPath ?? '').split(sep), ...(current ?? '').split(sep)].filter((p) => p && !seen.has(p) && seen.add(p)).join(sep)
}
