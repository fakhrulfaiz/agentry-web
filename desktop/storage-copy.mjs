// DeepSeek Harness 0.4 rewrites two files at its first start, and an older version cannot read them after that. So the old
// ones are kept once, for a person who goes back to an older Agentry: stop the app, copy them back into `storages`.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const KEPT_FOLDER = 'storages-before-0.4'
const FILES = ['schedule.json', 'workspace.json']

/** @param {string} dshHome @returns {string[]} the files copied now */
export function keepOldStorages(dshHome) {
  return FILES.filter(name => {
    const file = join(dshHome, 'storages', name)
    const copy = join(dshHome, KEPT_FOLDER, name)
    if (!existsSync(file) || existsSync(copy)) return false
    let version
    try { version = JSON.parse(readFileSync(file, 'utf8')).unit?.version } catch { return false }
    if (typeof version !== 'number' || version > 2) return false
    mkdirSync(join(dshHome, KEPT_FOLDER), { recursive: true, mode: 0o700 })
    copyFileSync(file, copy)
    return true
  })
}
