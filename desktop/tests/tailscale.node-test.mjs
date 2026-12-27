import assert from 'node:assert/strict'
import { test } from 'node:test'
import { probeTailscale, serveApi } from '../tailscale.mjs'

const answer = (code, stdout = '', stderr = '') => async () => ({ code, stdout, stderr })

test('says what is wrong with Tailscale, in the order a person fixes it', async () => {
  assert.deepEqual(await probeTailscale({ platform: 'linux', exec: answer(-1) }), { state: 'not-installed' })
  assert.deepEqual(await probeTailscale({ platform: 'linux', exec: answer(0, JSON.stringify({ BackendState: 'Stopped' })) }), { state: 'stopped' })
  assert.deepEqual(await probeTailscale({ platform: 'linux', exec: answer(0, JSON.stringify({ BackendState: 'NeedsLogin' })) }), { state: 'signed-out' })
  assert.deepEqual(await probeTailscale({ platform: 'linux', exec: answer(0, JSON.stringify({ BackendState: 'Running', Self: {} })) }), { state: 'no-name' })
  assert.deepEqual(await probeTailscale({ platform: 'linux', exec: answer(0, JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'box.tail1234.ts.net.' } })) }), { state: 'ok', file: 'tailscale', dnsName: 'box.tail1234.ts.net' })
})

test('on the Mac the app bundle is tried when the command is not on the PATH', async () => {
  const tried = []
  const exec = async (file) => { tried.push(file); return file.startsWith('/Applications') ? { code: 0, stdout: JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'm.ts.net.' } }), stderr: '' } : { code: -1, stdout: '', stderr: '' } }
  assert.equal((await probeTailscale({ platform: 'darwin', exec })).state, 'ok')
  assert.equal(tried.length, 2)
})

test('serve passes the API address and tells apart "HTTPS certificates are off"', async () => {
  const sent = []
  const exec = async (file, args) => { sent.push(args); return { code: 0, stdout: '', stderr: '' } }
  assert.deepEqual(await serveApi({ file: 'tailscale', port: 4000, on: true, exec }), { ok: true })
  await serveApi({ file: 'tailscale', port: 4000, on: false, exec })
  assert.deepEqual(sent, [['serve', '--bg', '--https=443', 'http://127.0.0.1:4000'], ['serve', '--https=443', 'off']])
  const off = await serveApi({ file: 'tailscale', port: 1, on: true, exec: answer(1, '', 'Serve is not enabled on your tailnet. HTTPS must be enabled') })
  assert.equal(off.error, 'https-off')
  assert.equal((await serveApi({ file: 'tailscale', port: 1, on: true, exec: answer(1, '', 'boom') })).error, 'failed')
})
