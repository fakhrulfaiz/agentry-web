import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSecrets, WeakBackendError } from '../secrets.mjs'

// A stand-in for safeStorage: reversible, but not plaintext on disk.
const fakeSafeStorage = (backend) => ({
  getSelectedStorageBackend: () => backend,
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64').split('').reverse().join('')),
  decryptString: (b) => Buffer.from(b.toString().split('').reverse().join(''), 'base64').toString(),
})

test('set then get returns the value and the file is not plaintext', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-sec-'))
  const secrets = createSecrets({ safeStorage: fakeSafeStorage('gnome_libsecret'), dir })
  secrets.set('model-key', 'sk-very-secret')
  assert.equal(secrets.get('model-key'), 'sk-very-secret')
  assert.equal(readFileSync(join(dir, 'model-key.secret')).toString().includes('sk-very-secret'), false)
  assert.equal(statSync(join(dir, 'model-key.secret')).mode & 0o777, 0o600)
  assert.equal(secrets.get('missing'), undefined)
})

test('basic_text backend refuses to store the model key without force', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-sec-'))
  const secrets = createSecrets({ safeStorage: fakeSafeStorage('basic_text'), dir })
  assert.throws(() => secrets.set('model-key', 'k'), WeakBackendError)
  assert.equal(secrets.get('model-key'), undefined)
  secrets.set('model-key', 'k', { force: true })
  assert.equal(secrets.get('model-key'), 'k')
  secrets.set('session-secret', 'abc') // random keys of this app are not refused
  assert.equal(secrets.get('session-secret'), 'abc')
})

test('with no encryption at all the model key needs force and random keys fall back to a 0600 file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-sec-'))
  const none = { ...fakeSafeStorage('basic_text'), isEncryptionAvailable: () => false, getSelectedStorageBackend: undefined, encryptString: () => { throw new Error('Encryption is not available') } }
  const secrets = createSecrets({ safeStorage: none, dir })
  assert.equal(secrets.backend(), 'unavailable')
  assert.throws(() => secrets.set('model-key', 'k'), WeakBackendError)
  secrets.set('secrets-key', 'abc')
  assert.equal(secrets.get('secrets-key'), 'abc')
  assert.equal(statSync(join(dir, 'secrets-key.plain')).mode & 0o777, 0o600)
})
