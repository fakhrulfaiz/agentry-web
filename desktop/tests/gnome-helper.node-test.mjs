import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGnomeHelper } from '../gnome-helper.mjs'

const GNOME = { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }
const make = ({ version = '49.8', env = GNOME, driver = '/app/cua/cua-driver', old = 0 } = {}) => {
  const ran = []
  let installed = old, loaded = old
  const helper = createGnomeHelper({
    driver, env, home: '/home/me', read: (file) => JSON.stringify({ version: file.startsWith('/app') ? 13 : installed }),
    run: async (file, args) => {
      if (file === 'bash') { ran.push(args[0]); installed = 13; return '' }
      if (args.includes('ShellVersion')) return `(<'${version}'>,)\n`
      if (!loaded) throw new Error('no such name')
      return `(uint32 ${loaded},)\n`
    },
  })
  return { helper, ran, load: () => { loaded = installed } }
}

test('the extension is set up once, and is ready after the next sign-in', async () => {
  const { helper, ran, load } = make()
  assert.deepEqual(await helper.state(), { state: 'missing' })
  assert.deepEqual(await helper.setUp(), { state: 'sign-in' })
  assert.deepEqual(await helper.setUp(), { state: 'sign-in' })
  load()
  assert.deepEqual(await helper.state(), { state: 'ready' })
  assert.deepEqual(ran, ['/app/cua/wayland-helper/install.sh'])
})

test('an update of the app brings its newer one', async () => {
  const { helper, ran, load } = make({ old: 12 })
  assert.deepEqual(await helper.state(), { state: 'missing' })
  assert.deepEqual(await helper.setUp(), { state: 'sign-in' })
  load()
  assert.deepEqual(await helper.state(), { state: 'ready' })
  assert.equal(ran.length, 1)
})

test('it is never put into a GNOME it can crash, and not asked for where it is not needed', async () => {
  const fifty = make({ version: '50.1' })
  assert.deepEqual(await fifty.helper.setUp(), { state: 'unsupported', version: '50' })
  assert.deepEqual(fifty.ran, [])
  for (const o of [{ env: { XDG_SESSION_TYPE: 'x11', XDG_CURRENT_DESKTOP: 'GNOME' } }, { env: { XDG_SESSION_TYPE: 'wayland', XDG_CURRENT_DESKTOP: 'KDE' } }, { driver: '' }]) assert.deepEqual(await make(o).helper.state(), { state: 'none' })
})
