// Node's `--import` and `--require` take a module specifier: an absolute Windows path (`C:\...\guard.mjs`) is read
// as a URL with the protocol `c:` and refused (ERR_UNSUPPORTED_ESM_URL_SCHEME), so the shell passes file URLs.
import { pathToFileURL } from 'node:url'

/**
 * A file URL for an absolute path.
 * @param {string} path absolute path
 * @param {NodeJS.Platform} [platform] whose path rules `path` follows (testable on any system)
 */
export function fileUrl(path, platform = process.platform) {
  return pathToFileURL(path, { windows: platform === 'win32' }).href
}
