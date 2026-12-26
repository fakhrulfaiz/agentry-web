// Windows: the sandbox the agent's commands run in must change permissions on the folders it works in, which plain
// "Modify" (usual on a second drive) does not allow. The app gives the person full control of their workspace folder.
import { execFile } from 'node:child_process'
import { win32 } from 'node:path'

/** @returns {Promise<boolean>} whether the folder now grants it; never rejects. */
export function grantFolder(folder, { platform = process.platform, env = process.env, run = execFile } = {}) {
  const user = env.USERNAME
  if (platform !== 'win32' || !user || folder.startsWith('\\\\')) return Promise.resolve(false)
  const who = env.USERDOMAIN ? `${env.USERDOMAIN}\\${user}` : user
  const icacls = win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe')
  return new Promise((resolve) => {
    run(icacls, [folder, '/grant', `${who}:(OI)(CI)F`, '/C', '/Q'], { windowsHide: true, timeout: 120_000 }, (error) => {
      if (error) console.error(`Workspace folder permission: ${error.message}`)
      resolve(!error)
    })
  })
}
