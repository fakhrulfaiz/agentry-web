import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { diffWorkbook } from '@/chat/sheet'
import { mergeSheetFileServer, readSheetFileServer } from '@/chat/sheet-import-server'

describe('saving a spreadsheet that is only partly shown', () => {
  it('changes the edited xlsx cell and nothing the browser could not hold', async () => {
    const book = new ExcelJS.Workbook()
    const ws = book.addWorksheet('S')
    const when = new Date(Date.UTC(2026, 0, 5, 14, 30))
    for (let i = 1; i <= 2500; i++) {
      ws.getCell(i, 1).value = i
      ws.getCell(i, 2).value = when
      ws.getCell(i, 80).value = 'far'
    }
    const original = new Uint8Array(await book.xlsx.writeBuffer() as ArrayBuffer)
    const shown = await readSheetFileServer('a.xlsx', original)
    const edited = structuredClone(shown.workbook)
    edited.sheets[0]!.cells.A2 = 999
    const out = new ExcelJS.Workbook()
    await out.xlsx.load(await mergeSheetFileServer('a.xlsx', original, shown.workbook, diffWorkbook(shown.workbook, edited)) as never)
    const saved = out.worksheets[0]!
    expect(saved.getCell('A2').value).toBe(999)
    expect(saved.getCell('B10').value).toEqual(when)
    expect(saved.getCell(10, 80).value).toBe('far')
    expect(saved.rowCount).toBe(2500)
  }, 30_000)

  it('bolds a column to the end of the file when it was bolded to the last shown row', async () => {
    const book = new ExcelJS.Workbook()
    const ws = book.addWorksheet('S')
    for (let i = 1; i <= 2500; i++) ws.getCell(i, 1).value = i
    const original = new Uint8Array(await book.xlsx.writeBuffer() as ArrayBuffer)
    const shown = await readSheetFileServer('a.xlsx', original)
    const last = Object.keys(shown.workbook.sheets[0]!.cells).length
    const edited = structuredClone(shown.workbook)
    edited.sheets[0]!.bold = [`A1:A${String(last)}`]
    const out = new ExcelJS.Workbook()
    await out.xlsx.load(await mergeSheetFileServer('a.xlsx', original, shown.workbook, diffWorkbook(shown.workbook, edited)) as never)
    expect(out.worksheets[0]!.getCell('A2500').font?.bold).toBe(true)
  }, 30_000)

  it('rewrites only the changed field of a CSV, in its own delimiter and line ending', async () => {
    const text = 'id;price;note\r\n1;1.50;"two\r\nlines"\r\n2;2.50;x\r\n'
    const original = new TextEncoder().encode(text)
    const shown = await readSheetFileServer('a.csv', original)
    const same = await mergeSheetFileServer('a.csv', original, shown.workbook, diffWorkbook(shown.workbook, shown.workbook))
    expect(new TextDecoder().decode(same)).toBe(text)
    const edited = structuredClone(shown.workbook)
    edited.sheets[0]!.cells.C3 = 'y;z'
    const out = await mergeSheetFileServer('a.csv', original, shown.workbook, diffWorkbook(shown.workbook, edited))
    expect(new TextDecoder().decode(out)).toBe(text.replace('2.50;x', '2.50;"y;z"'))
  })
})
