/**
 * A spreadsheet as an Excel file (`exceljs`, loaded only when asked): formulas stay formulas, with the computed value
 * as their cached result when it is known; bold, column widths and frozen rows carry over. `exceljs` cannot make charts, so
 * `chartsheet` (loaded only for a workbook with charts) adds them as native Excel charts beside each sheet's data.
 */
import { stylesByCell, toExcelStyle } from './sheet-style'
import { columnIndex, parseRange, parseRef, refOf, type ComputedValues, type Sheet, type Workbook } from './sheet'

const CHART_ROWS = 18

/** `'Name'!$B$2:$B$9`, as a chart refers to cells. */
function absolute(sheet: string, r1: number, c1: number, r2 = r1): string {
  const cell = (row: number) => refOf(row, c1).replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2')
  return `'${sheet.replace(/'/g, "''")}'!${cell(r1)}${r2 === r1 ? '' : `:${cell(r2)}`}`
}

/** A sheet's charts as `chartsheet` takes them, one under another to the right of the data. Same columns as `chartData`. */
export function xlsxCharts(sheet: Sheet) {
  const name = sheet.name.slice(0, 31)
  const used = Object.keys(sheet.cells).reduce((max, ref) => Math.max(max, parseRef(ref)?.col ?? 0), 0)
  return (sheet.charts ?? []).flatMap((chart, i) => {
    const r = parseRange(chart.range)
    if (r === null || r.r2 <= r.r1 || r.c2 <= r.c1) return []
    const last = chart.type === 'pie' ? r.c1 + 1 : r.c2
    return [{
      type: chart.type === 'bar' ? 'column' : chart.type,
      title: chart.title,
      sheet: name,
      categories: absolute(name, r.r1 + 1, r.c1, r.r2),
      series: Array.from({ length: last - r.c1 }, (_, n) => ({ nameRef: absolute(name, r.r1, r.c1 + 1 + n), ref: absolute(name, r.r1 + 1, r.c1 + 1 + n, r.r2) })),
      anchor: { col: used + 2, row: 1 + i * CHART_ROWS },
    }]
  })
}

export async function workbookToXlsx(workbook: Workbook, values?: ComputedValues): Promise<Uint8Array<ArrayBuffer>> {
  const ExcelJS = await import('exceljs')
  const book = new ExcelJS.Workbook()
  for (const sheet of workbook.sheets) {
    const ws = book.addWorksheet(sheet.name.slice(0, 31), sheet.frozenRows ? { views: [{ state: 'frozen', ySplit: sheet.frozenRows }] } : undefined)
    const computed = values?.[sheet.name] ?? {}
    for (const [ref, value] of Object.entries(sheet.cells)) {
      if (parseRef(ref) === null) continue
      const cell = ws.getCell(ref)
      if (typeof value === 'string' && value.startsWith('=')) {
        const result = computed[ref]
        cell.value = { formula: value.slice(1), ...(result === undefined ? {} : { result }) } as never
      } else cell.value = value
    }
    for (const [letters, width] of Object.entries(sheet.colWidths ?? {})) ws.getColumn(columnIndex(letters) + 1).width = Math.max(2, Math.round(width / 7))
    for (const range of sheet.bold ?? []) {
      const [a, b = a] = range.split(':') as [string, string?]
      const from = parseRef(a)
      const to = parseRef(b ?? a)
      if (from === null || to === null) continue
      for (let r = from.row; r <= to.row; r++) for (let c = from.col; c <= to.col; c++) ws.getCell(r + 1, c + 1).font = { bold: true }
    }
    for (const [ref, style] of stylesByCell(sheet.styles ?? [])) toExcelStyle(ws.getCell(ref) as never, style)
    for (const range of sheet.merged ?? []) ws.mergeCells(range)
    for (const [ref, note] of Object.entries(sheet.notes ?? {})) ws.getCell(ref).note = note
    for (const [ref, url] of Object.entries(sheet.links ?? {})) {
      const value = sheet.cells[ref]
      ws.getCell(ref).value = { text: value === undefined ? url : String(value), hyperlink: url }
    }
    for (const [row, height] of Object.entries(sheet.rowHeights ?? {})) ws.getRow(Number(row)).height = Math.round(height * 0.75)
    for (const row of sheet.hiddenRows ?? []) ws.getRow(row).hidden = true
    for (const col of sheet.hiddenCols ?? []) ws.getColumn(columnIndex(col) + 1).hidden = true
    if (sheet.filter) ws.autoFilter = sheet.filter.range
    for (const rule of sheet.validation ?? []) {
      const r = parseRange(rule.range)
      if (r === null || !rule.list) continue
      for (let y = r.r1; y <= r.r2; y++) for (let x = r.c1; x <= r.c2; x++) ws.getCell(y + 1, x + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${rule.list.join(',')}"`] }
    }
  }
  const bytes = new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)
  const charts = workbook.sheets.flatMap(xlsxCharts)
  if (charts.length === 0) return bytes
  const { addCharts } = await import('chartsheet')
  return new Uint8Array(await addCharts(bytes, charts))
}
