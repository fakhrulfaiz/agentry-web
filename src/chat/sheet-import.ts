/**
 * Opening an Excel or CSV file as a workbook of ours, in the browser (`exceljs` is loaded only for an .xlsx). What does
 * not fit the limits of `parseWorkbook` is cut and listed in `notices`; a file that cannot be read throws `ImportError`.
 * Formulas keep their text, widths, bold and frozen rows carry over, dates become `YYYY-MM-DD` text.
 */
import { compactStyles, fromExcelStyle, type CellStyle } from './sheet-style'
import { boldRanges, columnLetters, MAX_BYTES, MAX_COLS, MAX_ROWS, MAX_SHEETS, refOf, stringifyWorkbook, type CellValue, type Sheet, type Workbook } from './sheet'

export class ImportError extends Error {}

/** The whole of a file with more rows than a sheet holds: kept beside the sheet for the agent to compute on. */
export interface FullFile { name: string; rows: number; csv: string }

export interface Imported { workbook: Workbook; notices: string[]; full?: FullFile }

/** Biggest file read at all. */
const MAX_FILE_BYTES = 64 * 1024 * 1024

const csvField = (value: CellValue | undefined): string => {
  const text = value === undefined ? '' : String(value)
  return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text
}

/** What to say about a sheet that shows less than its file. */
export function shownOf(workbook: Workbook, rows: number): string {
  const refs = Object.keys(workbook.sheets[0]?.cells ?? {})
  const shown = Math.max(0, refs.reduce((max, ref) => Math.max(max, Number(/\d+/u.exec(ref)![0])), 0) - 1)
  return `${shown.toLocaleString('en-US')} of ${rows.toLocaleString('en-US')} rows`
}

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
    const last = refs.reduce((max, ref) => Math.max(max, rowOf(ref)), 0)
    // In steps of about what is over, so a long file is not measured once a row.
    const over = stringifyWorkbook({ sheets }).length - MAX_BYTES
    const drop = Math.max(1, Math.floor(last * Math.min(0.5, over / stringifyWorkbook({ sheets }).length)))
    for (const ref of refs) if (rowOf(ref) > last - drop) delete big.cells[ref]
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
  if (colsCut) notices.push(`Only the first ${String(MAX_COLS)} columns were kept.`)
  const sheet: Sheet = { name: name.trim() === '' ? 'Sheet1' : name.slice(0, 31), cells }
  const cut: string[] = []
  const workbook = fit({ sheets: [sheet] }, cut)
  if (!rowsCut && cut.length === 0) return { workbook, notices }
  const full = { name: sheet.name, rows: Math.max(0, rows.length - 1), csv: rows.map((fields) => fields.map(csvField).join(',')).join('\n') }
  return { workbook, notices, full }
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
    const styled = new Map<string, CellStyle>()
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > MAX_ROWS) { rowsCut = true; return }
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (colNumber > MAX_COLS) { colsCut = true; return }
        const style = fromExcelStyle(cell as never)
        if (Object.keys(style).length > 0) styled.set(refOf(rowNumber - 1, colNumber - 1), style)
        const value = valueOf(cell.value)
        if (value === undefined) return
        cells[refOf(rowNumber - 1, colNumber - 1)] = value
        if (cell.font?.bold === true) bold.push({ row: rowNumber - 1, col: colNumber - 1 })
      })
    })
    const sheet: Sheet = { name, cells }
    if (styled.size > 0) sheet.styles = compactStyles(styled)
    const merged = ((ws.model as { merges?: string[] }).merges ?? [])
    if (merged.length > 0) sheet.merged = [...merged].sort()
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
  if (colsCut) notices.push(`Only the first ${String(MAX_COLS)} columns of a sheet were kept.`)
  const cut: string[] = []
  const workbook = fit({ sheets }, cut)
  if (!rowsCut && cut.length === 0) return { workbook, notices }
  // The first worksheet, whole.
  const first = book.worksheets[0]!
  const lines: string[] = []
  first.eachRow({ includeEmpty: false }, (row) => {
    const fields: string[] = []
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const v = valueOf(cell.value)
      fields[col - 1] = csvField(typeof v === 'string' && v.startsWith('=') ? valueOf((cell.value as { result?: unknown }).result) : v)
    })
    lines.push(Array.from(fields, (field) => field ?? '').join(','))
  })
  const full = { name: first.name, rows: Math.max(0, lines.length - 1), csv: lines.join('\n') }
  return { workbook, notices, full }
}

/** Reads an .xlsx or .csv file the person picked. */
export async function importFile(file: File): Promise<Imported> {
  if (file.size > MAX_FILE_BYTES) throw new ImportError('This file is too big to open here.')
  const isCsv = /\.(csv|tsv|txt)$/iu.test(file.name) || file.type === 'text/csv'
  if (isCsv) return importCsv(await file.text(), file.name.replace(/\.[^.]*$/u, ''))
  return importXlsx(await file.arrayBuffer())
}
