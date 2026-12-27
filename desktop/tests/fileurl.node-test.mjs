import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileUrl } from '../fileurl.mjs'

test('a Windows path becomes a file URL (the --import form Node accepts)', () => {
  assert.equal(fileUrl('C:\\Users\\Some Name\\AppData\\Local\\Programs\\Agentry\\resources\\guard.mjs', 'win32'),
    'file:///C:/Users/Some%20Name/AppData/Local/Programs/Agentry/resources/guard.mjs')
  assert.equal(fileUrl('D:\\Ünï\\guard.mjs', 'win32'), 'file:///D:/%C3%9Cn%C3%AF/guard.mjs')
})

test('a POSIX path becomes a file URL too', () => {
  assert.equal(fileUrl('/opt/Agentry app/guard.mjs', 'linux'), 'file:///opt/Agentry%20app/guard.mjs')
})
