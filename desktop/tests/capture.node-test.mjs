import test from 'node:test'
import assert from 'node:assert/strict'
import { createCapture, pictureName } from '../capture.mjs'

const thumbnail = { isEmpty: () => false, toPNG: () => Buffer.from('png') }
function setup({ front, took = true, registers = true }) {
  const looks = { 1: { open: true, pid: 7, exe: 'Agentry.exe', title: 'Agentry', width: 800, height: 600 }, 2: { open: true, pid: 8, exe: 'EXCEL.EXE', title: 'Book1 - Excel', width: 4800, height: 2400 }, 3: { open: true, pid: 9, exe: 'notepad.exe', title: 'a', width: 300, height: 200 } }
  const seen = { sizes: [], scripts: [], copied: 0, said: [], shown: 0 }
  const capture = createCapture({
    platform: 'win32', dir: 'x', pid: 7, parts: async () => ({ look: (h) => looks[h] ?? { open: false }, front: () => front }),
    show: () => { seen.shown += 1 }, page: () => ({ executeJavaScript: async (code) => { seen.scripts.push(code); return took } }),
    electron: {
      desktopCapturer: { getSources: async ({ thumbnailSize }) => { seen.sizes.push(thumbnailSize); return [1, 2, 3].map((h) => ({ id: `window:${h}:0`, thumbnail })) } },
      globalShortcut: { isRegistered: () => false, unregister() {}, register: () => registers },
      clipboard: { writeImage: () => { seen.copied += 1 } }, Notification: class { constructor(o) { seen.said.push(o.body) } show() {} },
    },
  })
  return { capture, seen }
}

test('the window in front goes to the page, made smaller, with a name that says what it is', async () => {
  const { capture, seen } = setup({ front: 3 })
  await capture.run()
  assert.match(seen.scripts[0], /"name":"notepad - a\.png","data":"cG5n"/)
  assert.deepEqual([seen.shown, seen.copied], [1, 0])
})

test('with Agentry in front it takes the window behind it, and an older page gets it by paste', async () => {
  const { capture, seen } = setup({ front: 1, took: false })
  await capture.run()
  assert.deepEqual(seen.sizes[1], { width: 2400, height: 1200 })
  assert.equal(seen.copied, 1)
  assert.match(seen.said[0], /Paste/)
})

test('names and keys', () => {
  assert.equal(pictureName('EXCEL.EXE', 'a/b: "c"\u0007'), 'EXCEL - a b c.png')
  assert.equal(pictureName('', ''), 'Window.png')
  assert.equal(setup({ front: 3, registers: false }).capture.set(true), false)
})
