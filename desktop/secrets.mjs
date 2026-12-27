// Secrets in the OS keychain through Electron's safeStorage (Keychain, DPAPI, libsecret/kwallet). Each value is one
// encrypted file (0600). On Linux without a keyring the backend is "basic_text": the model key is then refused unless
// the person confirms (`force`), and other values (random keys of this app) are stored, encrypted as far as it goes.
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export class WeakBackendError extends Error {
  constructor(backend) {
    super(`The system keychain is not available (${backend}); the key would be stored without real protection`)
    this.name = 'WeakBackendError'
    this.backend = backend
  }
}

/** Names that need a real keychain (or an explicit yes). */
export const GUARDED = ['model-key']

/**
 * @param {{ safeStorage: any, dir: string }} deps
 */
export function createSecrets({ safeStorage, dir, platform = process.platform }) {
  const backend = () => safeStorage.getSelectedStorageBackend?.() ?? (safeStorage.isEncryptionAvailable() ? 'keychain' : 'unavailable')
  const weak = () => ['basic_text', 'unavailable'].includes(backend())
  // A server's key is called `connection:<id>`. Windows takes a colon in a file name for something else and cannot rename
  // such a file, so saving one failed there: the file's name has a dash. Files with the old name are still read (not on Windows).
  const safe = (name) => String(name).replaceAll(/[^A-Za-z0-9_-]/gu, '-')
  const file = (name) => join(dir, `${safe(name)}.secret`)
  const plain = (name) => join(dir, `${safe(name)}.plain`) // no keychain at all: same protection as the local-key file (0600)
  const before = (name, end) => (platform !== 'win32' && safe(name) !== name ? join(dir, `${name}.${end}`) : undefined)
  const read = (path, encoding) => { try { return path === undefined ? undefined : readFileSync(path, encoding) } catch { return undefined } }
  // What a failed try left on Windows: an empty file called `connection`.
  if (platform === 'win32') rmSync(join(dir, 'connection'), { force: true })
  const available = () => safeStorage.isEncryptionAvailable()
  return {
    backend,
    isWeak: weak,
    get(name) {
      const text = read(plain(name), 'utf8') ?? read(before(name, 'plain'), 'utf8')
      if (text !== undefined) return text
      const raw = read(file(name)) ?? read(before(name, 'secret'))
      if (raw === undefined) return undefined
      try { return safeStorage.decryptString(raw) } catch { return undefined }
    },
    set(name, value, { force = false } = {}) {
      if (GUARDED.includes(name) && weak() && !force) throw new WeakBackendError(backend())
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      const [target, other, data] = available()
        ? [file(name), plain(name), safeStorage.encryptString(value)]
        : [plain(name), file(name), value]
      const partial = `${target}.${process.pid}.tmp`
      writeFileSync(partial, data, { mode: 0o600 })
      renameSync(partial, target)
      try { chmodSync(target, 0o600) } catch { /* not supported */ }
      for (const path of [other, before(name, 'secret'), before(name, 'plain')]) if (path !== undefined) rmSync(path, { force: true })
    },
    delete(name) { for (const path of [file(name), plain(name), before(name, 'secret'), before(name, 'plain')]) if (path !== undefined) rmSync(path, { force: true }) },
    has(name) { return this.get(name) !== undefined },
  }
}
