// Tailscale, as far as sharing this computer goes: what state it is in and turning `tailscale serve` on or off for the
// local API. The app never installs, starts or signs in to Tailscale; it only reads its status and says what is wrong.
import { execFile } from 'node:child_process'

/** Where the command is on each system when it is not on the PATH. */
export const TAILSCALE_COMMANDS = {
  darwin: ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'],
  win32: ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe'],
  linux: ['tailscale'],
}

/** @returns {Promise<{ code: number, stdout: string, stderr: string }>} code -1 when the program is not there */
export const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: 15_000, windowsHide: true }, (error, stdout, stderr) => {
    if (!error) return resolve({ code: 0, stdout: String(stdout), stderr: String(stderr) })
    resolve({ code: error.code === 'ENOENT' ? -1 : typeof error.code === 'number' ? error.code : 1, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
  })
})

/**
 * @param {{ platform?: string, exec?: typeof run }} [deps]
 * @returns {Promise<{ state: 'ok', file: string, dnsName: string } | { state: 'not-installed' | 'stopped' | 'signed-out' | 'no-name' }>}
 */
export async function probeTailscale({ platform = process.platform, exec = run } = {}) {
  for (const file of TAILSCALE_COMMANDS[platform] ?? ['tailscale']) {
    const answer = await exec(file, ['status', '--json'])
    if (answer.code === -1) continue
    let status
    try { status = JSON.parse(answer.stdout) } catch { return { state: 'stopped' } }
    if (status.BackendState === 'NeedsLogin' || status.BackendState === 'NeedsMachineAuth') return { state: 'signed-out' }
    if (status.BackendState !== 'Running') return { state: 'stopped' }
    const dnsName = String(status.Self?.DNSName ?? '').replace(/\.$/u, '')
    return dnsName ? { state: 'ok', file, dnsName } : { state: 'no-name' }
  }
  return { state: 'not-installed' }
}

/**
 * Puts the local API on the tailnet (`https://<name>.ts.net`) or takes it off again.
 * @returns {Promise<{ ok: true } | { error: 'https-off' | 'failed', message: string }>}
 */
export async function serveApi({ file, port, on, exec = run }) {
  const args = on ? ['serve', '--bg', '--https=443', `http://127.0.0.1:${port}`] : ['serve', '--https=443', 'off']
  const answer = await exec(file, args)
  if (answer.code === 0) return { ok: true }
  const text = `${answer.stderr}\n${answer.stdout}`.trim()
  return { error: /https|certificate/iu.test(text) && /enable|disabled|not enabled/iu.test(text) ? 'https-off' : 'failed', message: text.slice(0, 400) }
}
