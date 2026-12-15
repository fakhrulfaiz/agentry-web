import { describe, expect, it } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import type { MessageView } from '@/chat/reducer'
import { blankSheetJson, fromUniver, MAX_COLS, normalizeWorkbookJson, parseWorkbook, stringifyWorkbook, thumbGrid, toUniver, workbookToCsv } from '@/chat/sheet'
import { workbookToXlsx } from '@/chat/sheet-xlsx'

const BUDGET = JSON.stringify({ sheets: [{ name: 'Budget', cells: { A1: 'Item', B1: 'Price', A2: 'Tea', B2: 3.5, A3: 'Total', B3: '=SUM(B2:B2)', C2: true }, colWidths: { A: 160 }, frozenRows: 1, bold: ['A1:B1'] }] })

const parse = (json: string) => {
  const r = parseWorkbook(json)
  if (!r.ok) throw new Error(r.error)
  return r.workbook
}

describe('parseWorkbook', () => {
  it('reads a workbook with formulas, widths, frozen rows and bold', () => {
    const wb = parse(BUDGET)
    expect(wb.sheets[0]).toMatchObject({ name: 'Budget', frozenRows: 1, bold: ['A1:B1'], colWidths: { A: 160 } })
    expect(wb.sheets[0]!.cells.B3).toBe('=SUM(B2:B2)')
  })

  it('knows the blank sheet', () => {
    expect(parse(blankSheetJson()).sheets).toEqual([{ name: 'Sheet1', cells: {} }])
  })

  it.each([
    ['not json', '{', /not valid JSON/u],
    ['no sheets', '{"sheets":[]}', /no sheets/u],
    ['six sheets', JSON.stringify({ sheets: Array.from({ length: 6 }, (_, i) => ({ name: `S${String(i)}`, cells: {} })) }), /at most 5/u],
    ['twice the same name', '{"sheets":[{"name":"A","cells":{}},{"name":"A","cells":{}}]}', /Two sheets/u],
    ['a bad reference', '{"sheets":[{"name":"A","cells":{"1A":1}}]}', /1A/u],
    ['too many rows', '{"sheets":[{"name":"A","cells":{"A2001":1}}]}', /A2001/u],
    ['too many columns', `{"sheets":[{"name":"A","cells":{"${'BA'}1":1}}]}`, /BA1/u],
    ['an object as a value', '{"sheets":[{"name":"A","cells":{"A1":{"v":1}}}]}', /A1/u],
    ['bad bold', '{"sheets":[{"name":"A","cells":{},"bold":["nope"]}]}', /bold/u],
  ])('refuses %s', (_, json, message) => {
    const r = parseWorkbook(json)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(message)
  })

  it('refuses text over 256 KB', () => {
    expect(parseWorkbook(`{"sheets":[{"name":"A","cells":{"A1":"${'x'.repeat(260 * 1024)}"}}]}`).ok).toBe(false)
    expect(MAX_COLS).toBe(52)
  })

  it('writes the same data the same way', () => {
    const shuffled = '{"sheets":[{"bold":["a1:b1"],"cells":{"B3":"=SUM(B2:B2)","A1":"Item","B1":"Price","A2":"Tea","B2":3.5,"A3":"Total","C2":true},"name":"Budget","frozenRows":1,"colWidths":{"A":160}}]}'
    expect(normalizeWorkbookJson(shuffled)).toBe(normalizeWorkbookJson(BUDGET))
    expect(normalizeWorkbookJson('{')).toBeNull()
  })
})

describe('Univer data', () => {
  it('round trips cells, formulas, booleans, bold, widths and frozen rows', () => {
    const wb = parse(BUDGET)
    expect(stringifyWorkbook(fromUniver(toUniver(wb)))).toBe(stringifyWorkbook(wb))
  })

  it('keeps the formula text and not the computed value', () => {
    const data = toUniver(parse(BUDGET))
    const cell = data.sheets['sheet-1']!.cellData!['2']!['1']!
    expect(cell.f).toBe('=SUM(B2:B2)')
    cell.v = 3.5 // what Univer stores after calculating
    expect(fromUniver(data).sheets[0]!.cells.B3).toBe('=SUM(B2:B2)')
  })

  it('reads a formula Univer stored without the equals sign, a rich-text cell and a number typed as text', () => {
    const data = toUniver(parse(blankSheetJson()))
    data.sheets['sheet-1']!.cellData = { 0: { 0: { f: 'A2+1' }, 1: { p: { body: { dataStream: 'Hello\r\n' } } }, 2: { v: 5, t: 1 } } }
    expect(fromUniver(data).sheets[0]!.cells).toEqual({ A1: '=A2+1', B1: 'Hello', C1: '5' })
  })

  it('leaves room around the data inside the limits', () => {
    const sheet = toUniver(parse('{"sheets":[{"name":"A","cells":{"AZ2000":1}}]}')).sheets['sheet-1']!
    expect(sheet.rowCount).toBe(2000)
    expect(sheet.columnCount).toBe(52)
  })
})

describe('export', () => {
  it('writes the first sheet as CSV with computed values and quoting', () => {
    const wb = parse('{"sheets":[{"name":"A","cells":{"A1":"a,b","B1":"say \\"hi\\"","A2":2,"B2":"=A2*2","C2":false}}]}')
    expect(workbookToCsv(wb, { A: { B2: 4 } })).toBe('"a,b","say ""hi""",\r\n2,4,FALSE\r\n')
    expect(workbookToCsv(wb)).toContain('2,=A2*2,FALSE')
  })

  it('keeps formulas as formulas in an xlsx file, with bold and frozen rows', async () => {
    const bytes = await workbookToXlsx(parse(BUDGET), { Budget: { B3: 3.5 } })
    const ExcelJS = await import('exceljs')
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(bytes as never)
    const ws = book.getWorksheet('Budget')!
    expect(ws.getCell('B3').value).toMatchObject({ formula: 'SUM(B2:B2)', result: 3.5 })
    expect(ws.getCell('B2').value).toBe(3.5)
    expect(ws.getCell('A1').font?.bold).toBe(true)
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
  })

  it('gives a thumbnail grid: first rows and columns, bold, numbers, widths from the sheet or the text', () => {
    const grid = thumbGrid(BUDGET, 3, 2)!
    expect(grid.rows.map((r) => r.map((c) => c.text))).toEqual([['Item', 'Price'], ['Tea', '3.5'], ['Total', '=SUM(B2:B2)']])
    expect(grid.rows[0]!.map((c) => c.bold)).toEqual([true, true])
    expect(grid.rows[1]![1]!.number).toBe(true)
    expect(grid.weights[0]).toBe(160)
    expect(grid.weights[1]).toBeGreaterThan(48 - 1)
    expect(thumbGrid('{')).toBeNull()
    expect(thumbGrid(blankSheetJson())).toBeNull()
  })
})

describe('edit_cells in the canvas', () => {
  it('counts a finished edit_cells call as a version of the sheet', () => {
    const first: MessageView = { kind: 'tool', id: 'a', callId: 'c1', name: 'show_app', status: 'done', args: { title: 'Budget', kind: 'sheet', html: BUDGET }, output: '{"app_id":"app_1"}' }
    const next = BUDGET.replace('3.5', '4')
    const edit: MessageView = { kind: 'tool', id: 'b', callId: 'c2', name: 'edit_cells', status: 'done', args: { app_id: 'app_1', cells: { B2: 4 } }, output: JSON.stringify({ app_id: 'app_1', title: 'Budget', kind: 'sheet', html: next }) }
    const [group] = canvasGroups([first, edit], [])
    expect(group).toMatchObject({ kind: 'sheet', appId: 'app_1' })
    expect(group!.versions.map((v) => v.html)).toEqual([BUDGET, next])
  })
})
