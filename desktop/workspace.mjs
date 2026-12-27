// The workspace folder: where the agent's chats keep their files. It is the person's folder (default
// `<Documents>/Agentry`), never inside the app data folder (SQLite, local key, secrets), and never around it.
// Path rules are pure functions that take the platform, so Windows paths (drive letters, backslashes, UNC) are
// tested on any machine with `path.win32`.
import nodeFs from 'node:fs'
import path from 'node:path'

const MESSAGES = {
  empty: 'Choose a folder',
  relative: 'Use a full path (a drive letter or a network share on Windows)',
  invalid: 'This folder name is not allowed',
  root: 'Choose a folder, not a whole drive',
  'is-data': 'That is Agentry\'s own data folder',
  'inside-data': 'That is inside Agentry\'s own data folder',
  'contains-data': 'That folder contains Agentry\'s own data folder',
  'not-directory': 'That is not a folder',
  'not-writable': 'Agentry cannot write to that folder',
  'cannot-create': 'That folder cannot be created',
}

/** Plain words for an error code of this module. */
export const workspaceMessage = (code) => MESSAGES[code] ?? MESSAGES.invalid

const apiFor = (platform) => (platform === 'win32' ? path.win32 : path.posix)
/** Case-insensitive file systems: Windows always, macOS by default. */
const foldCase = (platform) => platform === 'win32' || platform === 'darwin'

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const BAD_CHARS = /[<>:"|?*\u0000-\u001f]/

/**
 * Reads what the person typed or picked into one absolute, normalised folder path.
 * @param {unknown} input
 * @param {NodeJS.Platform} [platform]
 * @returns {{ path: string } | { error: string }}
 */
export function parseFolder(input, platform = process.platform) {
  if (typeof input !== 'string') return { error: 'empty' }
  let text = input.trim()
  if (text.length > 1 && text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1).trim()
  if (!text) return { error: 'empty' }
  if (text.includes('\0')) return { error: 'invalid' }
  const api = apiFor(platform)
  if (platform === 'win32') {
    const flat = text.replaceAll('/', '\\')
    if (/^\\\\[?.]\\/.test(flat)) return { error: 'invalid' } // device and \\?\ paths
    const drive = /^[A-Za-z]:[\\]/.test(flat)
    const unc = /^\\\\[^\\]+\\[^\\]+/.test(flat)
    if (!drive && !unc) return { error: 'relative' }
    const root = api.parse(api.normalize(flat)).root
    const rest = api.normalize(flat).slice(root.length)
    for (const segment of rest.split('\\').filter(Boolean)) {
      if (BAD_CHARS.test(segment) || RESERVED.test(segment) || /[. ]$/.test(segment)) return { error: 'invalid' }
    }
    if (unc && /[<>"|?*\u0000-\u001f]/.test(root)) return { error: 'invalid' }
    return finish(api.normalize(flat), api)
  }
  if (!text.startsWith('/')) return { error: 'relative' }
  return finish(api.normalize(text), api)
}

function finish(normal, api) {
  const parsed = api.parse(normal)
  let out = normal
  while (out.length > parsed.root.length && (out.endsWith(api.sep))) out = out.slice(0, -1)
  if (out === parsed.root || out === parsed.root.replace(/[\\/]+$/, '')) return { error: 'root' }
  return { path: out }
}

/**
 * How `a` lies to `b`: 'same', 'inside' (a is within b), 'contains' (b is within a) or 'none'.
 * Both must be absolute paths from `parseFolder`.
 */
export function relation(a, b, platform = process.platform) {
  const api = apiFor(platform)
  const fold = (p) => (foldCase(platform) ? p.toLowerCase() : p)
  const within = (child, parent) => {
    const rel = api.relative(fold(parent), fold(child))
    if (rel === '') return 'same'
    if (rel === '..' || rel.startsWith(`..${api.sep}`) || api.isAbsolute(rel)) return null
    return 'inside'
  }
  if (within(a, b) === 'same') return 'same'
  if (within(a, b) === 'inside') return 'inside'
  if (within(b, a) === 'inside') return 'contains'
  return 'none'
}

/**
 * Checks a chosen folder against the app data folder without touching the disk.
 * @returns {{ path: string } | { error: string }}
 */
export function checkChoice(chosen, dataDir, platform = process.platform) {
  const folder = parseFolder(chosen, platform)
  if ('error' in folder) return folder
  const data = parseFolder(dataDir, platform)
  if ('error' in data) return { error: 'invalid' }
  const how = relation(folder.path, data.path, platform)
  if (how === 'same') return { error: 'is-data' }
  if (how === 'inside') return { error: 'inside-data' }
  if (how === 'contains') return { error: 'contains-data' }
  return folder
}

/** `<Documents>/Agentry`. */
export function defaultWorkspace(documentsDir, platform = process.platform) {
  return apiFor(platform).join(documentsDir, 'Agentry')
}

/** The deepest existing ancestor made real (symlinks resolved), plus the part that does not exist yet. */
function realTarget(target, fs, api) {
  let existing = target
  const missing = []
  for (;;) {
    try { return api.join(fs.realpathSync(existing), ...missing.reverse()) } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
    }
    const parent = api.dirname(existing)
    if (parent === existing) return target
    missing.push(api.basename(existing))
    existing = parent
  }
}

/**
 * Checks the choice, creates the folder when missing and proves it is writable. Symlinks are resolved first, so a
 * link into the data folder is refused as well.
 * @param {{ chosen: string, dataDir: string, platform?: NodeJS.Platform, fs?: typeof nodeFs }} opts
 * @returns {{ path: string } | { error: string }}
 */
export function prepareWorkspace({ chosen, dataDir, platform = process.platform, fs = nodeFs }) {
  const first = checkChoice(chosen, dataDir, platform)
  if ('error' in first) return first
  const api = apiFor(platform)
  let real
  let realData
  try {
    real = realTarget(first.path, fs, api)
    realData = realTarget(dataDir, fs, api)
  } catch {
    return { error: 'cannot-create' }
  }
  const second = checkChoice(real, realData, platform)
  if ('error' in second) return second
  try {
    fs.mkdirSync(first.path, { recursive: true })
  } catch (error) {
    return { error: error.code === 'ENOTDIR' || error.code === 'EEXIST' ? 'not-directory' : 'cannot-create' }
  }
  try {
    if (!fs.statSync(first.path).isDirectory()) return { error: 'not-directory' }
  } catch {
    return { error: 'cannot-create' }
  }
  const probe = api.join(first.path, `.agentry-write-test-${process.pid}`)
  try {
    fs.writeFileSync(probe, '')
    fs.rmSync(probe, { force: true })
  } catch {
    return { error: 'not-writable' }
  }
  return { path: first.path }
}
