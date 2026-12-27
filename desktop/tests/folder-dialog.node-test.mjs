import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHANNEL_CHOOSE_FOLDER, isLocalWebPage, registerFolderDialogIpc } from '../folder-dialog.mjs'

function setup({ answer = { canceled: false, filePaths: ['D:\\code\\app'] }, window = () => ({ id: 1 }) } = {}) {
  const handlers = new Map()
  const shown = []
  registerFolderDialogIpc({
    ipcMain: { handle: (c, fn) => handlers.set(c, fn) },
    dialog: { showOpenDialog: async (...args) => { shown.push(args); return answer } },
    window, webUrl: () => 'http://127.0.0.1:41000', defaultPath: () => '/home/u/work',
  })
  return { call: (url) => handlers.get(CHANNEL_CHOOSE_FOLDER)({ senderFrame: { url } }), shown }
}

test('only the local web server\'s pages may open the folder dialog', async () => {
  const { call, shown } = setup()
  assert.deepEqual(await call('https://agentry.example.com/chat'), { error: 'forbidden' })
  assert.deepEqual(await call('http://127.0.0.1:41999/x'), { error: 'forbidden' })
  assert.deepEqual(await call('file:///app/pages/connections.html'), { error: 'forbidden' })
  assert.deepEqual(await call(undefined), { error: 'forbidden' })
  assert.equal(shown.length, 0)
  assert.deepEqual(await call('http://127.0.0.1:41000/chat/abc'), { path: 'D:\\code\\app' })
})

test('the dialog opens a folder chooser over the window, and a cancel is not an error', async () => {
  const { call, shown } = setup({ answer: { canceled: true, filePaths: [] } })
  assert.deepEqual(await call('http://127.0.0.1:41000/'), { canceled: true })
  assert.equal(shown[0].length, 2)
  assert.deepEqual(shown[0][1].properties, ['openDirectory'])
  assert.equal(shown[0][1].defaultPath, '/home/u/work')
  const none = setup({ window: () => null })
  await none.call('http://127.0.0.1:41000/')
  assert.equal(none.shown[0].length, 1)
})

test('a second request while the dialog is open gets the same answer, not a second dialog', async () => {
  const { call, shown } = setup()
  const [a, b] = await Promise.all([call('http://127.0.0.1:41000/'), call('http://127.0.0.1:41000/')])
  assert.deepEqual(a, b)
  assert.equal(shown.length, 1)
})

test('isLocalWebPage compares origins, not prefixes', () => {
  assert.equal(isLocalWebPage('http://127.0.0.1:41000.evil.com/', 'http://127.0.0.1:41000'), false)
  assert.equal(isLocalWebPage('not a url', 'http://127.0.0.1:41000'), false)
})
