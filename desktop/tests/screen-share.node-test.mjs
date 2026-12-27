import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessionGuard } from '../sessions.mjs'

function fakeSession() {
  const s = { handler: null, webRequest: { onBeforeRequest() {}, onBeforeSendHeaders() {} } }
  s.setPermissionRequestHandler = (fn) => { s.request = fn }
  s.setPermissionCheckHandler = (fn) => { s.check = fn }
  s.setDisplayMediaRequestHandler = (fn) => { s.handler = fn }
  return s
}
function guarded() {
  const all = new Map()
  const session = { fromPartition: (name) => all.get(name) ?? all.set(name, fakeSession()).get(name) }
  const desktopCapturer = { getSources: async () => [{ id: 'screen:0', name: 'Screen' }] }
  return createSessionGuard({ app: { on() {} }, session, ports: [3100, 3101], token: 't', share: { partition: 'persist:conn-local', desktopCapturer } })
}
const ask = (sess, request) => new Promise((resolve) => sess.handler(request, resolve))
const OURS = { securityOrigin: 'http://127.0.0.1:3100/', userGesture: true, videoRequested: true, audioRequested: false }
// Electron 44 asks for a screen as `media` with no media types; a camera or microphone names its type.
const granted = (sess, origin, mediaTypes = []) => { let ok; sess.request(null, 'media', (value) => { ok = value }, { requestingUrl: origin, mediaTypes }); return ok }

test('this computer\'s own page may show the screen, after a click and without sound', async () => {
  const sess = guarded().own('persist:conn-local')
  assert.deepEqual(await ask(sess, OURS), { video: { id: 'screen:0', name: 'Screen' } })
  assert.equal(granted(sess, 'http://127.0.0.1:3100/bots'), true)
  for (const other of [{ securityOrigin: 'http://127.0.0.1:3101/' }, { securityOrigin: 'https://example.com/' }, { securityOrigin: 'null' }, { userGesture: false }, { audioRequested: true }]) {
    assert.deepEqual(await ask(sess, { ...OURS, ...other }), {}, JSON.stringify(other))
  }
  assert.equal(granted(sess, 'https://example.com/'), false)
  assert.equal(granted(sess, 'http://127.0.0.1:3100/', ['video']), false, 'camera')
})

test('Agentry\'s own page may use the microphone, in every connection\'s window; no other page, no page inside it, never with the camera', () => {
  for (const partition of ['persist:conn-local', 'persist:conn-nas']) {
    const sess = guarded().own(partition)
    const asks = (requestingUrl, mediaTypes, isMainFrame = true) => { let ok; sess.request(null, 'media', (value) => { ok = value }, { requestingUrl, mediaTypes, isMainFrame }); return ok }
    assert.equal(asks('http://127.0.0.1:3100/c/1', ['audio']), true)
    assert.equal(sess.check(null, 'media', 'http://127.0.0.1:3100/', { mediaType: 'audio', isMainFrame: true }), true)
    assert.equal(asks('http://127.0.0.1:3100/app-frame.html', ['audio'], false), false, 'a page inside it')
    assert.equal(asks('http://127.0.0.1:3100/', ['audio', 'video']), false, 'with the camera')
    assert.equal(asks('https://example.com/', ['audio']), false)
    assert.equal(sess.check(null, 'media', 'https://example.com/', { mediaType: 'audio', isMainFrame: true }), false)
    assert.equal(sess.check(null, 'media', 'http://127.0.0.1:3100/', { mediaType: 'video', isMainFrame: true }), false)
  }
})

test('a connected server\'s window gets no screen', () => {
  const sess = guarded().own('persist:conn-nas')
  assert.equal(sess.handler, null)
  assert.equal(granted(sess, 'http://127.0.0.1:3100/'), false)
})
