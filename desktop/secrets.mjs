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
export function createSecrets({ safeStorage, dir }) {
  const backend = () => safeStorage.getSelectedStorageBackend?.() ?? (safeStorage.isEncryptionAvailable() ? 'keychain' : 'unavailable')
  const weak = () => ['basic_text', 'unavailable'].includes(backend())
  const file = (name) => join(dir, `${name}.secret`)
  const plain = (name) => join(dir, `${name}.plain`) // no keychain at all: same protection as the local-key file (0600)
  const available = () => safeStorage.isEncryptionAvailable()
  return {
    backend,
    isWeak: weak,
    get(name) {
      try { return readFileSync(plain(name), 'utf8') } catch { /* encrypted, or none */ }
      let raw
      try { raw = readFileSync(file(name)) } catch { return undefined }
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
      rmSync(other, { force: true })
    },
    delete(name) { rmSync(file(name), { force: true }); rmSync(plain(name), { force: true }) },
    has(name) { return this.get(name) !== undefined },
  }
}
