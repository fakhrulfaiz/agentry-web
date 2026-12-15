/**
 * A spreadsheet as an Excel file (`exceljs`, loaded only when asked): formulas stay formulas, with the computed value
 * as their cached result when it is known; bold, column widths and frozen rows carry over.
 */
import { columnIndex, parseRef, type ComputedValues, type Workbook } from './sheet'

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
  }
  return new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)
}
