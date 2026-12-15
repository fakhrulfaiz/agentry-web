/**
 * Opening an Excel or CSV file as a workbook of ours, in the browser (`exceljs` is loaded only for an .xlsx). What does
 * not fit the limits of `parseWorkbook` is cut and listed in `notices`; a file that cannot be read throws `ImportError`.
 * Formulas keep their text, widths, bold and frozen rows carry over, dates become `YYYY-MM-DD` text.
 */
import { boldRanges, columnLetters, MAX_BYTES, MAX_COLS, MAX_ROWS, MAX_SHEETS, refOf, stringifyWorkbook, type CellValue, type Sheet, type Workbook } from './sheet'

export class ImportError extends Error {}

export interface Imported { workbook: Workbook; notices: string[] }

/** Biggest file read at all (the result is cut to 256 KB of JSON). */
const MAX_FILE_BYTES = 8 * 1024 * 1024

/** Rows of values from CSV text: quotes, doubled quotes, commas or semicolons or tabs, CRLF. */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/u, '')
  const first = body.split(/\r\n|\r|\n/u, 1)[0] ?? ''
  const delimiter = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!
    if (quoted) {
      if (ch === '"') { if (body[i + 1] === '"') { field += '"'; i++ } else quoted = false } else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === delimiter) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
  return rows
}

/** Drops the last rows until the JSON fits; reports it. */
function fit(workbook: Workbook, notices: string[]): Workbook {
  if (stringifyWorkbook(workbook).length <= MAX_BYTES) return workbook
  const sheets = workbook.sheets.map((s) => ({ ...s, cells: { ...s.cells } }))
  let cut = false
  const rowOf = (ref: string) => Number(/\d+/u.exec(ref)![0])
  while (stringifyWorkbook({ sheets }).length > MAX_BYTES) {
    // The sheet with the most cells loses its last row.
    const big = sheets.reduce((a, b) => (Object.keys(b.cells).length > Object.keys(a.cells).length ? b : a))
    const refs = Object.keys(big.cells)
    if (refs.length === 0) break
    const last = Math.max(...refs.map(rowOf))
    for (const ref of refs) if (rowOf(ref) === last) delete big.cells[ref]
    cut = true
  }
  if (cut) notices.push('The file is larger than a spreadsheet here can be, so the last rows were left out.')
  return { sheets }
}

export function importCsv(text: string, name = 'Sheet1'): Imported {
  const notices: string[] = []
  const rows = parseCsv(text)
  const cells: Record<string, CellValue> = {}
  let rowsCut = false
  let colsCut = false
  rows.forEach((fields, r) => {
    if (r >= MAX_ROWS) { rowsCut = true; return }
    fields.forEach((raw, c) => {
      if (c >= MAX_COLS) { if (raw !== '') colsCut = true; return }
      if (raw === '') return
      const n = Number(raw)
      cells[refOf(r, c)] = raw.trim() !== '' && Number.isFinite(n) && !/^0\d/u.test(raw.trim()) ? n : raw
    })
  })
  if (rowsCut) notices.push(`Only the first ${String(MAX_ROWS)} rows were kept.`)
  if (colsCut) notices.push(`Only the first ${String(MAX_COLS)} columns were kept.`)
  const sheet: Sheet = { name: name.trim() === '' ? 'Sheet1' : name.slice(0, 31), cells }
  return { workbook: fit({ sheets: [sheet] }, notices), notices }
}

/** A cell's value from exceljs: its formula as text, dates as text, rich text joined, errors skipped. */
function valueOf(v: unknown): CellValue | undefined {
  if (v === null || v === undefined) return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v === 'string') return v === '' ? undefined : v
  if (typeof v === 'boolean') return v
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as { formula?: string; sharedFormula?: string; result?: unknown; richText?: Array<{ text: string }>; text?: string; error?: string }
    if (typeof o.formula === 'string' && o.formula !== '') return `=${o.formula}`
    if (o.sharedFormula !== undefined) return valueOf(o.result)
    if (Array.isArray(o.richText)) { const t = o.richText.map((p) => p.text).join(''); return t === '' ? undefined : t }
    if (typeof o.text === 'string') return o.text === '' ? undefined : o.text
    if (o.error !== undefined) return undefined
  }
  return undefined
}

export async function importXlsx(bytes: ArrayBuffer): Promise<Imported> {
  const head = new Uint8Array(bytes.slice(0, 4))
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) throw new ImportError('This file is password protected or an old .xls file. Save it as .xlsx without a password and try again.')
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new ImportError('This is not a spreadsheet.')
  const ExcelJS = await import('exceljs')
  const book = new ExcelJS.Workbook()
  try { await book.xlsx.load(bytes) } catch { throw new ImportError('This is not a spreadsheet, or it is damaged.') }
  const notices: string[] = []
  const sheets: Sheet[] = []
  const used = new Set<string>()
  if (book.worksheets.length > MAX_SHEETS) notices.push(`Only the first ${String(MAX_SHEETS)} sheets were kept (${String(book.worksheets.length - MAX_SHEETS)} left out).`)
  let rowsCut = false
  let colsCut = false
  for (const ws of book.worksheets.slice(0, MAX_SHEETS)) {
    let name = ws.name.trim() === '' ? `Sheet${String(sheets.length + 1)}` : ws.name
    for (let n = 2; used.has(name); n++) name = `${ws.name} ${String(n)}`
    used.add(name)
    const cells: Record<string, CellValue> = {}
    const bold: Array<{ row: number; col: number }> = []
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > MAX_ROWS) { rowsCut = true; return }
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (colNumber > MAX_COLS) { colsCut = true; return }
        const value = valueOf(cell.value)
        if (value === undefined) return
        cells[refOf(rowNumber - 1, colNumber - 1)] = value
        if (cell.font?.bold === true) bold.push({ row: rowNumber - 1, col: colNumber - 1 })
      })
    })
    const sheet: Sheet = { name, cells }
    const widths: Record<string, number> = {}
    for (let c = 1; c <= Math.min(MAX_COLS, ws.columnCount); c++) {
      const w = ws.getColumn(c).width
      if (typeof w === 'number' && w > 0) widths[columnLetters(c - 1)] = Math.round(w * 7)
    }
    if (Object.keys(widths).length > 0) sheet.colWidths = widths
    const view = ws.views[0] as { state?: string; ySplit?: number } | undefined
    if (view?.state === 'frozen' && typeof view.ySplit === 'number' && view.ySplit > 0) sheet.frozenRows = Math.min(MAX_ROWS, view.ySplit)
    if (bold.length > 0) sheet.bold = boldRanges(bold)
    sheets.push(sheet)
  }
  if (sheets.length === 0) throw new ImportError('This file has no sheets.')
  if (rowsCut) notices.push(`Only the first ${String(MAX_ROWS)} rows of a sheet were kept.`)
  if (colsCut) notices.push(`Only the first ${String(MAX_COLS)} columns of a sheet were kept.`)
  return { workbook: fit({ sheets }, notices), notices }
}

/** Reads an .xlsx or .csv file the person picked. */
export async function importFile(file: File): Promise<Imported> {
  if (file.size > MAX_FILE_BYTES) throw new ImportError('This file is too big to open here.')
  const isCsv = /\.(csv|tsv|txt)$/iu.test(file.name) || file.type === 'text/csv'
  if (isCsv) return importCsv(await file.text(), file.name.replace(/\.[^.]*$/u, ''))
  return importXlsx(await file.arrayBuffer())
}
