// Which files the agent's browser may show: pages and what belongs to them, inside the folder the chat works in. The API
// names the folder with each request; an agent never does. The browser must not become a way around the fence that keeps
// agents from keys, so hidden files, other kinds of files and a folder that holds the person's home are all refused.
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, relative, sep, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const KINDS = new Set(['.html', '.htm', '.xhtml', '.css', '.js', '.mjs', '.map', '.wasm', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.mp3', '.wav', '.ogg', '.pdf', '.txt', '.md', '.csv'])

const inside = (folder, path) => { const way = relative(folder, path); return way === '' ? '' : way === '..' || way.startsWith(`..${sep}`) || isAbsolute(way) ? undefined : way }

/** A path or `file:` address as a path on this computer; `undefined` for anything else, also a file on another computer. */
function pathOf(text) {
  if (isAbsolute(text) && !/^[\\/]{2}/u.test(text)) return text
  try {
    const url = new URL(text)
    if (url.protocol !== 'file:' || url.host !== '') return undefined
    const path = fileURLToPath(url)
    return /^[\\/]{2}/u.test(path) ? undefined : path
  } catch { return undefined }
}

/** Whether `text` names a file at all (so a refusal can say why). */
export const isFileAddress = (text) => typeof text === 'string' && (/^file:/iu.test(text) || isAbsolute(text))

/** The `file:` address to open for `text`, or `undefined` when the browser may not show it. Links are followed first. */
export function fileAddress(text, folder, { home = homedir(), real = realpathSync } = {}) {
  if (typeof text !== 'string' || !folder || !isAbsolute(folder)) return undefined
  const path = pathOf(text)
  if (path === undefined) return undefined
  try {
    const base = real(folder)
    if (inside(base, real(home)) !== undefined) return undefined
    const way = inside(base, real(path))
    if (!way || way.split(sep).some((part) => part.startsWith('.')) || !KINDS.has(extname(way).toLowerCase())) return undefined
    return pathToFileURL(real(path)).href
  } catch { return undefined }
}
