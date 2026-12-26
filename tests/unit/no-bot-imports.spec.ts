import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')

/** Files outside the bot folders that may import bot modules; each needs its reason. */
const ALLOWED = new Set([
  // Bot mode's roster is the sidebar's body; the import is only rendered when the `bots` feature is on.
  'src/ui/shell/Sidebar.tsx',
  // Picks Bot mode's own panel beside the rail, as it picks every other section's.
  'src/ui/shell/Shell.tsx',
])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (/\.tsx?$/.test(name)) out.push(path)
  }
  return out
}

describe('bot modules stay separate (AGENTS.md, 2026-12-04)', () => {
  it('nothing outside the bot folders imports @/ui/bots', () => {
    const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'app'))]
      .map((file) => relative(ROOT, file).split('\\').join('/'))
      .filter((file) => !file.startsWith('src/ui/bots/') && !file.startsWith('app/(app)/bots/'))
    const offenders = files.filter((file) => {
      if (ALLOWED.has(file)) return false
      return /from\s+['"](@\/ui\/bots|(\.\.?\/)+bots)(\/|['"])/.test(readFileSync(join(ROOT, file), 'utf8'))
    })
    expect(offenders).toEqual([])
  })
})
