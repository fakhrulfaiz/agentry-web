import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fileAddress } from '../browser-files.mjs'
import { FOLDER_HEADER, startBrowserServer } from '../browser-mcp.mjs'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'agentry-files-')))
const home = join(root, 'home'); const work = join(home, 'work')
mkdirSync(join(work, '.hidden'), { recursive: true }); mkdirSync(join(home, 'worker'))
const put = (...parts) => { const path = join(...parts); writeFileSync(path, 'x'); return path }
const page = put(work, 'a page.html'); const key = put(home, 'key.txt')
put(work, '.env'); put(work, 'auth.json'); put(work, '.hidden', 'a.html'); put(home, 'worker', 'a.html')
symlinkSync(key, join(work, 'link.txt'))
test.after(() => rmSync(root, { recursive: true, force: true }))

test('a page of the chat\'s folder opens by its path or address', () => {
  for (const text of [page, pathToFileURL(page).href]) assert.equal(fileAddress(text, work, { home }), pathToFileURL(page).href)
})

test('nothing outside the folder, hidden, of another kind, linked out or on another computer', () => {
  for (const bad of [key, join(home, 'worker', 'a.html'), join(work, '.env'), join(work, 'auth.json'), join(work, '.hidden', 'a.html'), join(work, 'link.txt'), join(work, 'none.html'), `${work}/../key.txt`, pathToFileURL(work).href + '/%2e%2e/key.txt', 'file://other/share/a.html', '\\\\other\\share\\a.html', '//other/a.html', 'a page.html', work]) assert.equal(fileAddress(bad, work, { home }), undefined, bad)
  assert.equal(fileAddress(page, undefined, { home }), undefined)
  assert.equal(fileAddress(key, home, { home }), undefined, 'the home itself as the folder')
  assert.equal(fileAddress(page, root, { home }), undefined, 'a folder that holds the home')
})

test('the folder comes from the API\'s header, never from the call', async () => {
  const opened = []
  const server = await startBrowserServer({ page: (_id, _profile, folder) => ({ navigate: async (url) => { opened.push([url, folder]); return 'ok' } }) })
  const call = async (headers, args) => (await (await fetch(`${server.url}/b/c`, { method: 'POST', headers: { authorization: `Bearer ${server.token}`, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_navigate', arguments: args } }) })).json()).result
  try {
    assert.equal((await call({}, { url: page, folder: work })).isError, true)
    assert.equal((await call({ [FOLDER_HEADER]: encodeURIComponent(work) }, { url: key })).isError, true)
    assert.equal((await call({ [FOLDER_HEADER]: encodeURIComponent(work) }, { url: page })).content[0].text, 'ok')
    assert.deepEqual(opened, [[pathToFileURL(page).href, work]])
  } finally { await server.close() }
})
