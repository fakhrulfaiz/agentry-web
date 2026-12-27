// Folders of this computer that agents of the home server may use. Everything is decided here, for each request, by the
// real path: a link, a junction, a short name or other letter case inside a folder never leads out of it. There is no
// delete, no move and no command. No Electron import here.
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import nodePath from 'node:path'
import ignore from 'ignore'

export const MOST_FILE = 20 * 1024 * 1024
const MOST_LISTED = 1000
const MOST_WALKED = 20_000
const MOST_FOUND = 100
const MOST_TEXT = 1024 * 1024
const SEARCH_MS = 10_000
const KEEP_MS = 7 * 24 * 3_600_000

/** Never listed, read or written, whatever the person shares: keys, sign-ins and git's own settings (which can run programs). */
const SECRET_DIRS = new Set(['.ssh', '.gnupg', '.git', '.aws', '.azure', '.kube', '.docker', '.password-store', '.mozilla', 'user data', 'firefox'])
const SECRET_FILES = /^(?:\.env.*|id_(?:rsa|dsa|ecdsa|ed25519).*|.*\.(?:pem|key|p12|pfx|jks|keystore|kdbx|ppk)|\.netrc|_netrc|\.npmrc|\.pypirc|\.git-credentials|credentials|authorized_keys|login data.*|cookies.*|web data.*|local state|logins\.json|key[34]\.db)$/iu
const SYSTEM = { win32: ['Windows', 'Program Files', 'Program Files (x86)', 'ProgramData', '$Recycle.Bin', 'System Volume Information'], other: ['bin', 'boot', 'dev', 'etc', 'lib', 'lib64', 'proc', 'root', 'run', 'sbin', 'sys', 'usr', 'var', 'System', 'Library', 'Applications', 'private'] }
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu

export const isSecret = (relative) => {
  const parts = relative.split(/[\\/]/).filter(Boolean)
  return parts.some((part) => SECRET_DIRS.has(part.toLowerCase())) || SECRET_FILES.test(parts.at(-1) ?? '')
}
/** Whether `path` is `root` or in it. */
export function isInside(root, path, p = nodePath) {
  const way = p.relative(root, path)
  return way === '' || (way !== '..' && !way.startsWith(`..${p.sep}`) && !p.isAbsolute(way))
}
/** Why a folder (its real path) cannot be shared, or undefined. */
export function refusal(real, { home = homedir(), platform = process.platform, own = [], p = platform === 'win32' ? nodePath.win32 : nodePath.posix } = {}) {
  const { root } = p.parse(real)
  if (p.relative(root, real) === '') return 'A whole drive cannot be shared. Choose a folder in it.'
  if (isInside(real, home, p)) return 'Your whole home folder cannot be shared. Choose a folder in it.'
  const [first] = p.relative(root, real).split(p.sep)
  // On Linux and macOS other disks are under /mnt, /media and /Volumes.
  if ((platform === 'win32' ? SYSTEM.win32 : SYSTEM.other).some((name) => (platform === 'win32' ? name.toLowerCase() === first.toLowerCase() : name === first))) return 'A system folder cannot be shared.'
  if (isInside(home, real, p)) {
    const [top] = p.relative(home, real).split(p.sep)
    if (top.startsWith('.') || (platform === 'win32' && top.toLowerCase() === 'appdata') || (platform === 'darwin' && top === 'Library')) return 'A folder with settings and sign-ins cannot be shared.'
  }
  if (isSecret(p.relative(root, real)) || own.some((dir) => isInside(real, dir, p) || isInside(dir, real, p))) return 'A folder with settings and sign-ins cannot be shared.'
  return undefined
}

class Refused extends Error { constructor(status, message) { super(message); this.status = status } }
const version = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16)

/** @param {{ keptDir: string, own?: string[], home?: string, now?: () => number }} o `keptDir`: where old versions stay for 7 days. */
export function createFolders({ keptDir, own = [], home = homedir(), now = Date.now }) {
  /** A folder the person chose, ready for the settings; or why not. */
  async function add(path, taken = []) {
    const real = await realpath(path).catch(() => undefined)
    if (!real || !(await stat(real)).isDirectory()) return { error: 'This folder is not there.' }
    const why = refusal(real, { home, own: [...own, keptDir] })
    if (why) return { error: why }
    if (taken.some((f) => f.path === real)) return { error: 'This folder is in the list already.' }
    const base = nodePath.basename(real).slice(0, 60)
    let name = base
    for (let n = 2; taken.some((f) => f.name === name); n++) name = `${base} ${n}`
    return { folder: { id: randomUUID().slice(0, 8), name, path: real, write: false, on: true } }
  }

  /** The real path of `path` in the folder. `fresh`: it may not exist yet. */
  async function locate(shared, path, { fresh = false } = {}) {
    if (typeof path !== 'string' || path.includes('\0')) throw new Refused(400, 'path is required')
    const parts = path.split(process.platform === 'win32' ? /[\\/]/ : '/').filter((part) => part !== '' && part !== '.')
    if (parts.includes('..') || nodePath.isAbsolute(path)) throw new Refused(403, 'Paths are inside the folder, without "..".')
    if (process.platform === 'win32' && parts.some((part) => /[:<>"|?*]|[ .]$/u.test(part) || RESERVED.test(part))) throw new Refused(400, 'This name does not work on Windows.')
    // The folder itself may have been moved or replaced by a link since it was shared.
    const root = await realpath(shared.path).catch(() => { throw new Refused(404, 'The folder is not there now.') })
    const why = root === shared.path ? undefined : 'The folder is another one now. Share it again.'
    if (why) throw new Refused(409, why)
    let there = nodePath.join(root, ...parts)
    const missing = []
    for (;;) {
      const real = await realpath(there).catch((error) => { if (error.code === 'ENOENT') return undefined; throw new Refused(403, 'This cannot be opened.') })
      if (real) {
        const full = nodePath.join(real, ...missing)
        const relative = nodePath.relative(root, full).split(nodePath.sep).join('/')
        if (!isInside(root, real)) throw new Refused(403, 'This leads out of the folder.')
        if (isSecret(relative) || isSecret(parts.join('/'))) throw new Refused(403, 'Files with keys and sign-ins are never shared.')
        return { root, full, relative, exists: missing.length === 0 }
      }
      if (!fresh) throw new Refused(404, 'There is no such file.')
      missing.unshift(nodePath.basename(there))
      there = nodePath.dirname(there)
    }
  }

  /** Walks what may be seen: no secrets, nothing that leads out, and without `all` nothing that .gitignore leaves out. */
  async function* walk(shared, start, { depth = Infinity, signal } = {}) {
    const { root, full, relative } = await locate(shared, start)
    const rulesOf = async (dir) => { try { return ignore().add(await readFile(nodePath.join(dir, '.gitignore'), 'utf8')) } catch { return undefined } }
    // Rules of the folders above count too.
    const above = []
    for (let dir = root, rest = relative.split('/').filter(Boolean); ; dir = nodePath.join(dir, rest.shift())) {
      if (rest.length === 0) break
      const rules = await rulesOf(dir)
      if (rules) above.push([dir, rules])
    }
    let seen = 0
    const queue = [{ dir: full, level: 1, rules: above }]
    while (queue.length > 0) {
      const { dir, level, rules } = queue.shift()
      signal?.throwIfAborted()
      const mine = await rulesOf(dir)
      const all = mine ? [...rules, [dir, mine]] : rules
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        const path = nodePath.join(dir, entry.name)
        const way = nodePath.relative(root, path).split(nodePath.sep).join('/')
        // A link is left out: it is opened only by its own name, where it is checked.
        if (isSecret(way) || (!entry.isDirectory() && !entry.isFile())) continue
        if (!shared.all && all.some(([base, one]) => one.ignores(nodePath.relative(base, path).split(nodePath.sep).join('/') + (entry.isDirectory() ? '/' : '')))) continue
        if (++seen > MOST_WALKED) return
        yield { path: way, full: path, folder: entry.isDirectory() }
        if (entry.isDirectory() && level < depth) queue.push({ dir: path, level: level + 1, rules: all })
      }
    }
  }
  const ignored = async (shared, root, relative) => {
    if (shared.all) return false
    const parts = relative.split('/')
    for (let i = 0; i < parts.length; i++) {
      let rules
      try { rules = ignore().add(await readFile(nodePath.join(root, ...parts.slice(0, i), '.gitignore'), 'utf8')) } catch { continue }
      if (rules.ignores(parts.slice(i).join('/'))) return true
    }
    return false
  }

  const answer = (value) => ({ status: 200, body: JSON.stringify(value) })
  const actions = {
    async list(shared, { path = '', deep = false }, signal) {
      const entries = []
      for await (const one of walk(shared, path, { depth: deep === true ? Infinity : 1, signal })) {
        if (entries.length === MOST_LISTED * (deep === true ? 5 : 1)) return answer({ entries, more: true })
        const about = await stat(one.full).catch(() => undefined)
        if (about) entries.push(one.folder ? { path: one.path, folder: true } : { path: one.path, size: about.size, changed: about.mtime.toISOString() })
      }
      return answer({ entries, more: false })
    },
    async search(shared, { query, path = '', in_text: inText = false }, signal) {
      if (typeof query !== 'string' || query.trim() === '') throw new Refused(400, 'query is required')
      const wanted = query.toLowerCase()
      const end = now() + SEARCH_MS
      const found = []
      for await (const one of walk(shared, path, { signal })) {
        if (found.length >= MOST_FOUND || now() > end) return answer({ found, more: true })
        if (one.path.toLowerCase().includes(wanted)) found.push({ path: one.path, ...(one.folder ? { folder: true } : {}) })
        if (inText !== true || one.folder) continue
        const bytes = await stat(one.full).then((about) => (about.size <= MOST_TEXT ? readFile(one.full) : undefined)).catch(() => undefined)
        if (!bytes || bytes.subarray(0, 4096).includes(0)) continue
        for (const [i, line] of bytes.toString('utf8').split('\n').entries()) {
          if (found.length < MOST_FOUND && line.toLowerCase().includes(wanted)) found.push({ path: one.path, line: i + 1, text: line.trim().slice(0, 200) })
        }
      }
      return answer({ found, more: false })
    },
    async read(shared, { path }) {
      const { root, full, relative } = await locate(shared, path)
      if (await ignored(shared, root, relative)) throw new Refused(403, '.gitignore leaves this file out, and the person has not allowed such files.')
      // Not through a link that came in between.
      const file = await open(full, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)).catch(() => { throw new Refused(403, 'This file cannot be opened.') })
      try {
        const about = await file.stat()
        if (!about.isFile()) throw new Refused(400, 'This is not a file.')
        if (about.size > MOST_FILE) throw new Refused(413, `This file is over ${MOST_FILE / 1024 / 1024} MB.`)
        const bytes = await file.readFile()
        return { status: 200, body: [Buffer.from(`${JSON.stringify({ path: relative, version: version(bytes), size: bytes.length })}\n`), bytes] }
      } finally { await file.close() }
    },
    async write(shared, { path, version: before = null, content }) {
      if (!shared.write) throw new Refused(403, 'This folder is shared for reading only.')
      if (typeof content !== 'string') throw new Refused(400, 'content is required')
      const bytes = Buffer.from(content, 'base64')
      if (bytes.length > MOST_FILE) throw new Refused(413, `This is over ${MOST_FILE / 1024 / 1024} MB.`)
      const { root, full, relative, exists } = await locate(shared, path, { fresh: true })
      if (relative === '') throw new Refused(400, 'path is required')
      if (await ignored(shared, root, relative)) throw new Refused(403, '.gitignore leaves this file out, and the person has not allowed such files.')
      if (exists) {
        const about = await stat(full)
        if (!about.isFile()) throw new Refused(400, 'This is not a file.')
        const old = await readFile(full)
        if (version(old) !== before) throw new Refused(409, before === null ? 'This file is there already. Read it first.' : 'The file was changed since it was read. Read it again.')
        const dir = nodePath.join(keptDir, shared.id, new Date(now()).toISOString().replace(/[:.]/g, '-'))
        await mkdir(dir, { recursive: true, mode: 0o700 })
        await writeFile(nodePath.join(dir, nodePath.basename(full)), old, { mode: 0o600 })
      } else if (before !== null) throw new Refused(409, 'The file is not there any more.')
      const parent = nodePath.dirname(full)
      await mkdir(parent, { recursive: true })
      // Still the same place, now that it exists.
      if (!isInside(root, await realpath(parent))) throw new Refused(403, 'This leads out of the folder.')
      const partial = nodePath.join(parent, `.${randomUUID()}.tmp`)
      try {
        await writeFile(partial, bytes, { flag: 'wx', ...(exists ? { mode: (await stat(full)).mode & 0o777 } : {}) })
        await rename(partial, full)
      } catch (error) {
        await rm(partial, { force: true })
        throw error.code === 'EBUSY' || error.code === 'EPERM' ? new Refused(409, 'The file is open in another program. Close it there first.') : error
      }
      return answer({ path: relative, version: version(bytes), size: bytes.length })
    },
  }

  return {
    add,
    /** For share-direct.mjs. */
    async handle(shared, action, args, signal) {
      try {
        if (!Object.hasOwn(actions, action)) throw new Refused(400, 'This version of the desktop app does not know that.')
        return await actions[action](shared, args, signal)
      } catch (error) {
        const known = error instanceof Refused
        return { status: known ? error.status : 500, body: JSON.stringify({ error: { message: known ? error.message : 'This did not work on that computer.' } }) }
      }
    },
    /** Old versions go after 7 days. */
    async tidy() {
      for (const id of await readdir(keptDir).catch(() => [])) {
        const dir = nodePath.join(keptDir, id)
        for (const one of await readdir(dir).catch(() => [])) {
          const about = await stat(nodePath.join(dir, one)).catch(() => undefined)
          if (about && about.mtimeMs < now() - KEEP_MS) await rm(nodePath.join(dir, one), { recursive: true, force: true })
        }
      }
    },
  }
}
