import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appMenuTemplate } from '../app-menu.mjs'

const handlers = { servers() {}, modelKey() {}, workspaceFolder() {}, quit() {} }

test('on a Mac the first menu is Agentry with Settings on Cmd+, and the usual Edit, View, Window', () => {
  const menu = appMenuTemplate({ platform: 'darwin', handlers })
  assert.deepEqual(menu.map((m) => m.label), ['Agentry', 'Edit', 'View', 'Window'])
  assert.equal(menu[0].submenu.find((i) => i.label === 'Servers and Sandbox...').accelerator, 'Cmd+,')
})

test('elsewhere the same entries are under File, and Quit is the app\'s own', () => {
  const menu = appMenuTemplate({ platform: 'linux', handlers })
  assert.equal(menu[0].label, 'File')
  assert.deepEqual(menu[0].submenu.filter((i) => i.label).map((i) => i.label), ['Servers and Sandbox...', 'Model key...', 'Workspace folder...', 'Quit'])
})
