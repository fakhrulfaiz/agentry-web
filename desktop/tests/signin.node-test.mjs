import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSetCookie, signIn } from '../signin.mjs'

test('a Set-Cookie line becomes a cookie for the window', () => {
  assert.deepEqual(parseSetCookie('agentry_session=abc.def; Path=/; HttpOnly; SameSite=Lax'), {
    name: 'agentry_session', value: 'abc.def', httpOnly: true, secure: false, path: '/', sameSite: 'lax',
  })
  assert.equal(parseSetCookie('garbage'), null)
})

test('signIn posts the key from the web origin and copies the cookies', async () => {
  const set = []
  const seen = []
  const fakeFetch = async (url, init) => {
    seen.push([url, init.headers.origin, JSON.parse(init.body).key])
    return { status: 303, headers: new Headers([['set-cookie', 'agentry_session=v; Path=/; HttpOnly']]) }
  }
  await signIn({ webUrl: 'http://127.0.0.1:5', key: 'agk_x', cookies: { set: async (c) => set.push(c) }, fetch: fakeFetch })
  assert.deepEqual(seen, [['http://127.0.0.1:5/api/auth/apikey', 'http://127.0.0.1:5', 'agk_x']])
  assert.equal(set[0].url, 'http://127.0.0.1:5')
  assert.equal(set[0].httpOnly, true)
  await assert.rejects(signIn({ webUrl: 'http://x', key: 'k', cookies: {}, fetch: async () => ({ status: 401, headers: new Headers() }) }), /401/)
})
