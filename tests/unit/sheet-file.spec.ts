import { describe, expect, it } from 'vitest'
import { readSheetFile, writeSheetFile } from '@/chat/sheet-file'

const read = (text: string) => readSheetFile('a.csv', new TextEncoder().encode(text).buffer)

describe('a csv saved back', () => {
  it('keeps what was not edited exactly as it was', async () => {
    const text = 'id,price,note\n007,1.50,"a, b"\n2,3,\n'
    const file = await read(text)
    expect(file.locked).toBeNull()
    expect(new TextDecoder().decode(await writeSheetFile('a.csv', file.workbook))).toBe(text)
  })

  it('cannot be edited when the sheet shows only part of the file', async () => {
    const text = ['n', ...Array.from({ length: 2500 }, (_, i) => String(i))].join('\n')
    expect((await read(text)).locked).toContain('of 2,500 rows')
  })
})
