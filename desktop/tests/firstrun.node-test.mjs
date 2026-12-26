import { test } from 'node:test'
import assert from 'node:assert/strict'
import { needsWelcome, registerFirstRunIpc, CHANNEL_SAVE, CHANNEL_LATER, CHANNEL_PICK_FOLDER, CHANNEL_FINISH } from '../firstrun.mjs'
import { WeakBackendError } from '../secrets.mjs'

const secretsWith = (store, weak = false) => ({
  has: (n) => store.has(n),
  set: (n, v, o = {}) => { if (weak && !o.force) throw new WeakBackendError('basic_text'); store.set(n, v) },
})

function setup({ weak = false } = {}) {
  const store = new Map()
  const handlers = new Map()
  const calls = []
  registerFirstRunIpc({
    ipcMain: { handle: (c, fn) => handlers.set(c, fn) },
    secrets: secretsWith(store, weak),
    isOurPage: (u) => u.startsWith('file://'),
    onSaved: (k) => calls.push(['saved', k]),
    onLater: () => calls.push(['later']),
  })
  const ours = { senderFrame: { url: 'file:///app/firstrun/index.html' } }
  return { store, handlers, calls, ours }
}

test('first run with no model key shows the welcome page; Set up later and a saved key end it', () => {
  const secrets = secretsWith(new Map())
  assert.equal(needsWelcome({ setupDone: false }, secrets), true)
  assert.equal(needsWelcome({ setupDone: true }, secrets), false)
  assert.equal(needsWelcome({ setupDone: false }, secretsWith(new Map([['model-key', 'k']]))), false)
})

test('Set up later calls back, and only from the app\'s own page', async () => {
  const { handlers, calls, ours } = setup()
  assert.deepEqual(await handlers.get(CHANNEL_LATER)({ senderFrame: { url: 'http://127.0.0.1:1/x' } }), { error: 'forbidden' })
  assert.deepEqual(calls, [])
  assert.deepEqual(await handlers.get(CHANNEL_LATER)(ours), { ok: true })
  assert.deepEqual(calls, [['later']])
})

test('the key is stored and handed on; a weak keychain asks first', async () => {
  const strong = setup()
  assert.deepEqual(await strong.handlers.get(CHANNEL_SAVE)(strong.ours, '  sk-1 ', false), { ok: true })
  assert.equal(strong.store.get('model-key'), 'sk-1')
  assert.deepEqual(strong.calls, [['saved', 'sk-1']])
  assert.deepEqual(await strong.handlers.get(CHANNEL_SAVE)(strong.ours, '   ', false), { error: 'empty' })

  const weak = setup({ weak: true })
  assert.equal((await weak.handlers.get(CHANNEL_SAVE)(weak.ours, 'sk-2', false)).error, 'weak')
  assert.equal(weak.store.has('model-key'), false)
  assert.deepEqual(await weak.handlers.get(CHANNEL_SAVE)(weak.ours, 'sk-2', true), { ok: true })
})

test('the folder step: pick and finish run in the main process and only for the app\'s own page', async () => {
  const handlers = new Map()
  const finished = []
  registerFirstRunIpc({
    ipcMain: { handle: (c, fn) => handlers.set(c, fn) }, secrets: secretsWith(new Map()), isOurPage: (u) => u.startsWith('file://'),
    onSaved: () => {}, onLater: () => {},
    folder: { pick: async () => ({ path: '/home/me/Documents/Agentry' }), finish: async (p) => { finished.push(p); return { ok: true } } },
  })
  const web = { senderFrame: { url: 'http://127.0.0.1:3000/' } }
  const ours = { senderFrame: { url: 'file:///app/firstrun/index.html' } }
  assert.deepEqual(await handlers.get(CHANNEL_PICK_FOLDER)(web), { error: 'forbidden' })
  assert.deepEqual(await handlers.get(CHANNEL_FINISH)(web, '/x'), { error: 'forbidden' })
  assert.deepEqual(await handlers.get(CHANNEL_PICK_FOLDER)(ours), { path: '/home/me/Documents/Agentry' })
  await handlers.get(CHANNEL_FINISH)(ours, '  ')
  await handlers.get(CHANNEL_FINISH)(ours, '/home/me/W')
  await handlers.get(CHANNEL_FINISH)(ours, { path: '/evil' })
  assert.deepEqual(finished, [null, '/home/me/W', null])
})
