#!/usr/bin/env node
// Turns a pnpm `node_modules` (symlinks into `.pnpm/<id>/node_modules`) into a plain nested one with no links, which is
// what a Windows package needs (spike 2026-12-19: copying the symlinks breaks resolution, so siblings are placed beside
// each package). Each package goes to the top level; its dependencies go to the top level too unless another version is
// already there, in which case they nest inside it. Node's own resolution then finds everything.
// Usage: node scripts/desktop-flatten-modules.mjs <dir containing node_modules> [--drop <regex> ...]
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, renameSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

/** The packages in a `node_modules` folder: [name, real directory]. Scoped packages are two levels. */
function entries(modules) {
  const out = []
  for (const name of readdirSync(modules)) {
    if (name === '.bin' || name === '.pnpm' || name === '.modules.yaml') continue
    const full = join(modules, name)
    if (name.startsWith('@')) {
      for (const sub of readdirSync(full)) out.push([`${name}/${sub}`, realpathSync(join(full, sub))])
    } else out.push([name, realpathSync(full)])
  }
  return out
}

/** The folder holding a real package's siblings: `.../node_modules` (one level up, two for a scoped name). */
const modulesOf = (real, name) => (name.includes('/') ? dirname(dirname(real)) : dirname(real))

export function flatten(root, drop = []) {
  const modules = join(root, 'node_modules')
  const top = new Map() // name -> real source path placed at the top level
  const placed = []
  const queue = entries(modules).map(([name, real]) => ({ name, real, into: join(root, 'node_modules.flat'), parent: null }))
  const flat = join(root, 'node_modules.flat')
  rmSync(flat, { recursive: true, force: true })
  mkdirSync(flat)

  const place = ({ name, real, into }) => {
    if (drop.some((re) => re.test(name))) return
    const target = join(into, name)
    if (existsSync(target)) return
    mkdirSync(dirname(target), { recursive: true })
    cpSync(real, target, { recursive: true, dereference: true, filter: (src) => basename(src) !== 'node_modules' || src === real })
    if (into === flat) top.set(name, real)
    placed.push(target)
    // Dependencies of this package: the siblings pnpm linked beside it.
    for (const [depName, depReal] of entries(modulesOf(real, name))) {
      if (depName === name || drop.some((re) => re.test(depName))) continue
      if (!top.has(depName)) place({ name: depName, real: depReal, into: flat })
      else if (top.get(depName) !== depReal) place({ name: depName, real: depReal, into: join(target, 'node_modules') })
    }
  }
  for (const item of queue) place(item)
  rmSync(modules, { recursive: true, force: true })
  renameSync(flat, modules)
  return placed.length
}

function sizeOk(dir) { return existsSync(dir) && lstatSync(dir).isDirectory() }

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, ...rest] = process.argv.slice(2)
  if (!dir || !sizeOk(join(dir, 'node_modules'))) { console.error('usage: desktop-flatten-modules.mjs <dir with node_modules> [--drop <regex>...]'); process.exit(2) }
  const drop = []
  for (let i = 0; i < rest.length; i++) if (rest[i] === '--drop') drop.push(new RegExp(rest[++i]))
  console.log(`flattened ${flatten(dir, drop)} packages in ${dir}`)
}
