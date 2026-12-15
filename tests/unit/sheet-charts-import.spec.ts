import { describe, expect, it } from 'vitest'
import { chartData, parseWorkbook, stringifyWorkbook, type Sheet } from '@/chat/sheet'
import { importCsv, importXlsx, ImportError, parseCsv } from '@/chat/sheet-import'
import { workbookToXlsx } from '@/chat/sheet-xlsx'

const sheet = (charts: unknown) => JSON.stringify({ sheets: [{ name: 'S', cells: { A1: 'Item', B1: 'Cost', A2: 'Tea', B2: 3 }, charts }] })

describe('charts in the workbook', () => {
  it('keeps valid charts through parse and stringify', () => {
    const r = parseWorkbook(sheet([{ type: 'bar', title: 'Spending', range: 'a1:b2' }]))
    expect(r.ok && r.workbook.sheets[0]!.charts).toEqual([{ type: 'bar', title: 'Spending', range: 'A1:B2' }])
    expect(stringifyWorkbook((r as { ok: true; workbook: never }).workbook)).toContain('"charts":[{"type":"bar","title":"Spending","range":"A1:B2"}]')
  })

  it.each([
    ['unknown type', [{ type: 'radar', title: '', range: 'A1:B2' }], /type must be one of/u],
    ['long title', [{ type: 'bar', title: 'x'.repeat(81), range: 'A1:B2' }], /longer than 80/u],
    ['single cell', [{ type: 'bar', title: '', range: 'A1' }], /range must be a range/u],
    ['too far', [{ type: 'bar', title: '', range: 'A1:A2001' }], /range must be a range/u],
    ['seven', Array.from({ length: 7 }, () => ({ type: 'bar', title: '', range: 'A1:B2' })), /at most 6/u],
    ['not a list', {}, /must be a list/u],
  ])('refuses %s', (_n, charts, message) => {
    const r = parseWorkbook(sheet(charts))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(message)
  })
})

describe('chartData', () => {
  const s: Sheet = { name: 'S', cells: { A1: 'Item', B1: 'Cost', C1: 'Tax', A2: 'Tea', B2: 3, C2: '=B2*2', A3: 'Milk', B3: '=SUM(B2:B2)', C3: 'x' } }
  it('reads names from the first row, labels from the first column and computed values', () => {
    const d = chartData(s, { S: { C2: 6, B3: 3 } }, { type: 'bar', title: '', range: 'A1:C3' })
    expect(d.labels).toEqual(['Tea', 'Milk'])
    expect(d.series).toEqual([{ name: 'Cost', values: [3, 3] }, { name: 'Tax', values: [6, null] }])
  })
  it('a pie keeps the first series, a formula not yet computed is a gap', () => {
    const d = chartData(s, undefined, { type: 'pie', title: '', range: 'A1:C3' })
    expect(d.series).toEqual([{ name: 'Cost', values: [3, null] }])
  })
})

describe('import', () => {
  it('reads CSV with quotes, numbers and semicolons', () => {
    expect(parseCsv('a;b\r\n"x;y";2\r\n')).toEqual([['a', 'b'], ['x;y', '2']])
    const { workbook } = importCsv('Item,Price\n"Tea, green",3.5\n', 'menu')
    expect(workbook.sheets[0]).toMatchObject({ name: 'menu', cells: { A1: 'Item', B1: 'Price', A2: 'Tea, green', B2: 3.5 } })
  })

  it('cuts rows and columns past the limits and says so', () => {
    const rows = Array.from({ length: 2005 }, (_, i) => `${String(i)},1`).join('\n')
    const r = importCsv(rows)
    expect(r.notices.join(' ')).toMatch(/first 2000 rows/u)
    expect(r.workbook.sheets[0]!.cells.A2001).toBeUndefined()
  })

  it('reads an xlsx with a formula, bold and a frozen row', async () => {
    const bytes = await workbookToXlsx({ sheets: [{ name: 'Budget', cells: { A1: 'Item', B1: 'Cost', A2: 'Tea', B2: 3, B3: '=SUM(B2:B2)' }, bold: ['A1:B1'], frozenRows: 1, colWidths: { A: 140 } }] }, { Budget: { B3: 3 } })
    const { workbook } = await importXlsx(bytes.buffer)
    expect(workbook.sheets[0]).toMatchObject({ name: 'Budget', cells: { A1: 'Item', B2: 3, B3: '=SUM(B2:B2)' }, bold: ['A1:B1'], frozenRows: 1, colWidths: { A: 140 } })
  })

  it('refuses a file that is not a spreadsheet and an old password-protected one', async () => {
    await expect(importXlsx(new TextEncoder().encode('hello world').buffer as ArrayBuffer)).rejects.toThrow(ImportError)
    const cfb = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])
    await expect(importXlsx(cfb.buffer)).rejects.toThrow(/password/u)
  })
})
