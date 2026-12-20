import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLifecycle } from '../lifecycle.mjs'
import { trayTemplate } from '../tray.mjs'

function setup() {
  const log = []
  const win = { hide: () => log.push('hide'), show: () => log.push('show'), focus: () => log.push('focus'), isMinimized: () => false }
  const lifecycle = createLifecycle({
    getWindow: () => win, createWindow: () => win,
    stopChildren: async () => { log.push('stopped') }, exit: (c) => log.push(`exit ${c}`),
  })
  return { log, lifecycle }
}

test('closing the window hides it and does not stop the children', () => {
  const { log, lifecycle } = setup()
  let prevented = false
  lifecycle.onWindowClose({ preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  assert.deepEqual(log, ['hide'])
})

test('quit stops both children and exits, and the window may then close', async () => {
  const { log, lifecycle } = setup()
  await lifecycle.quit()
  assert.deepEqual(log, ['stopped', 'exit 0'])
  let prevented = false
  lifecycle.onWindowClose({ preventDefault: () => { prevented = true } })
  assert.equal(prevented, false)
})

test('quit twice stops once', async () => {
  const { log, lifecycle } = setup()
  await Promise.all([lifecycle.quit(), lifecycle.quit()])
  assert.equal(log.filter((l) => l === 'stopped').length, 1)
})

test('a second instance focuses the window', () => {
  const { log, lifecycle } = setup()
  lifecycle.onSecondInstance()
  assert.deepEqual(log, ['show', 'focus'])
})

test('the tray menu has Open, Server, Sandbox service, Model key, Workspace folder, Start at login (checkbox), Features, Quit', () => {
  const calls = []
  const handlers = { selectConnection: (id) => calls.push(`select ${id}`), manageConnections: () => calls.push('manage'), modelKey: () => calls.push('modelKey'), workspaceFolder: () => calls.push('workspaceFolder'), open: () => calls.push('open'), autostart: (on) => calls.push(`autostart ${on}`), feature: (id, on) => calls.push(`${id} ${on}`), quit: () => calls.push('quit') }
  const menu = trayTemplate({ connections: [{ id: 'local', name: 'This computer', active: false }, { id: 'c1', name: 'Work', active: true }], autostart: true, features: ['bots'], known: ['bots'], handlers })
  const labels = menu.filter((m) => m.label).map((m) => m.label)
  assert.deepEqual(labels, ['Open', 'Model key', 'Workspace folder...', 'Server: Work', 'Sandbox service...', 'Start at login', 'Show', 'Features', 'Quit'])
  const login = menu.find((m) => m.label === 'Start at login')
  assert.equal(login.type, 'checkbox')
  assert.equal(login.checked, true)
  login.click({ checked: false })
  menu.find((m) => m.label === 'Features').submenu[0].click({ checked: false })
  const server = menu.find((m) => m.label === 'Server: Work').submenu
  assert.deepEqual(server.filter((m) => m.type === 'radio').map((m) => [m.label, m.checked]), [['This computer', false], ['Work', true]])
  server[0].click()
  server.find((m) => m.label === 'Add server...').click()
  menu.find((m) => m.label === 'Quit').click()
  assert.deepEqual(calls, ['autostart false', 'bots false', 'select local', 'manage', 'quit'])
})
