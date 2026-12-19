/**
 * Server-side sheet import: reads an .xlsx/.csv into our Workbook fast by
 * streaming rows and stopping at the row cap (the browser must not parse the
 * whole file). The xlsx row values/styles come from exceljs's streaming reader;
 * column widths, frozen rows and merges come from the sheet XML.
 */
import 'server-only'
import { Readable } from 'node:stream'
import ExcelJS from 'exceljs'
import { unzipSync, strFromU8 } from 'fflate'
import { compactStyles, fromExcelStyle, type CellStyle } from './sheet-style'
import { boldRanges, columnLetters, MAX_BYTES, MAX_COLS, MAX_ROWS, MAX_SHEETS, parseRef, refOf, stringifyWorkbook, type CellValue, type Sheet, type Workbook, type WorkbookPatch } from './sheet'

export class SheetImportError extends Error {}

export interface SheetFileResult { workbook: Workbook; locked: string | null; notices: string[]; editable: boolean; full?: { name: string; rows: number; csv: string } }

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

function sheetMeta(xml: string): { widths: Record<string, number>; frozenRows?: number; merges: string[] } {
  const widths: Record<string, number> = {}
  const head = xml.slice(0, Math.max(0, xml.indexOf('<sheetData')))
  const colRe = /<col\b([^/>]*?)\/?>/gu
  let m: RegExpExecArray | null
  while ((m = colRe.exec(head)) !== null) {
    const attrs = m[1] ?? ''
    const min = Number(/min="(\d+)"/u.exec(attrs)?.[1])
    const max = Number(/max="(\d+)"/u.exec(attrs)?.[1])
    const w = Number(/width="([0-9.]+)"/u.exec(attrs)?.[1])
    const custom = /customWidth="1"/u.test(attrs) || /customWidth="true"/u.test(attrs)
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(min)) continue
    if (!custom) continue
    const hi = Number.isFinite(max) ? max : min
    for (let c = min; c <= Math.min(hi, MAX_COLS); c++) widths[columnLetters(c - 1)] = Math.round(w * 7)
  }
  let frozenRows: number | undefined
  const pane = /<pane\b([^/>]*)/u.exec(head)?.[1]
  if (pane && /state="frozen"/u.test(pane)) {
    const y = Number(/ySplit="(\d+)"/u.exec(pane)?.[1])
    if (Number.isFinite(y) && y > 0) frozenRows = Math.min(MAX_ROWS, y)
  }
  const merges: string[] = []
  const mergeRe = /<mergeCell\b[^>]*ref="([A-Za-z0-9:]+)"/gu
  while ((m = mergeRe.exec(xml)) !== null) merges.push(m[1]!.toUpperCase())
  return { widths, frozenRows, merges }
}

function readMeta(bytes: Uint8Array): Map<string, { widths: Record<string, number>; frozenRows?: number; merges: string[] }> {
  const out = new Map<string, { widths: Record<string, number>; frozenRows?: number; merges: string[] }>()
  try {
    const files = unzipSync(bytes, { filter: (f) => /^xl\/worksheets\/sheet\d+\.xml$/u.test(f.name) })
    const entries = Object.keys(files).sort((a, b) => {
      const na = Number(/(\d+)/u.exec(a)?.[1] ?? 0)
      const nb = Number(/(\d+)/u.exec(b)?.[1] ?? 0)
      return na - nb
    })
    for (const name of entries) out.set(name, sheetMeta(strFromU8(files[name]!)))
  } catch { /* metadata is optional */ }
  return out
}

function fit(workbook: Workbook, notices: string[]): Workbook {
  const size = () => stringifyWorkbook(workbook).length
  if (size() <= MAX_BYTES) return workbook
  const sheets = workbook.sheets.map((s) => ({ ...s, cells: { ...s.cells } }))
  let cut = false
  const rowOf = (ref: string) => Number(/\d+/u.exec(ref)![0])
  const len = () => stringifyWorkbook({ sheets }).length
  while (len() > MAX_BYTES) {
    const big = sheets.reduce((a, b) => (Object.keys(b.cells).length > Object.keys(a.cells).length ? b : a))
    const refs = Object.keys(big.cells)
    if (refs.length === 0) break
    const last = refs.reduce((max, ref) => Math.max(max, rowOf(ref)), 0)
    const total = len()
    const over = total - MAX_BYTES
    const drop = Math.max(1, Math.floor(last * Math.min(0.5, over / total)))
    for (const ref of refs) if (rowOf(ref) > last - drop) delete big.cells[ref]
    cut = true
  }
  if (cut) notices.push('The file is larger than a spreadsheet here can be, so the last rows were left out.')
  return { sheets }
}

function parseCsv(text: string): string[][] {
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

export function importCsvText(text: string, name = 'Sheet1'): SheetFileResult {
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
  if (!rowsCut && cut.length === 0) return { workbook, locked: null, notices, editable: true }
  // Total rows known from parsed rows.
  const totalRows = Math.max(0, rows.length - 1)
  const shown = Math.max(0, Object.keys(workbook.sheets[0]?.cells ?? {}).reduce((max, ref) => Math.max(max, Number(/\d+/u.exec(ref)![0])), 0) - 1)
  const fullCsv = rows.map((row) => row.map((raw) => (/[",\r\n]/u.test(raw) ? `"${raw.replace(/"/gu, '""')}"` : raw)).join(',')).join('\n')
  return { workbook, locked: `${shown.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')} rows (edits apply to the full file on save)`, notices, editable: true, full: { name: sheet.name, rows: totalRows, csv: fullCsv } }
}

export async function importXlsxServer(bytes: Uint8Array, opts?: { full?: boolean }): Promise<SheetFileResult> {
  const head = bytes.subarray(0, 4)
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) throw new SheetImportError('This file is password protected or an old .xls file. Save it as .xlsx without a password and try again.')
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new SheetImportError('This is not a spreadsheet.')

  const metaList = [...readMeta(bytes).values()]
  const notices: string[] = []
  const sheets: Sheet[] = []
  const used = new Set<string>()
  let rowsCut = false
  let colsCut = false
  let sheetIndex = 0
  let totalRowsFirst = 0
  let fullCsv: string[] | null = null
  let fullName = ''
  const wantFull = opts?.full === true

  try {
    const stream = Readable.from([Buffer.from(bytes)])
    const reader = new ExcelJS.stream.xlsx.WorkbookReader(stream, { entries: 'emit', sharedStrings: 'cache', styles: 'cache', hyperlinks: 'ignore', worksheets: 'emit' })
    for await (const ws of reader as unknown as AsyncIterable<any>) {
      if (sheets.length >= MAX_SHEETS) { break }
      const wsName = String((ws as { name?: string }).name ?? '')
      let name = wsName.trim() === '' ? `Sheet${String(sheets.length + 1)}` : wsName
      for (let n = 2; used.has(name); n++) name = `${wsName} ${String(n)}`
      used.add(name)
      const cells: Record<string, CellValue> = {}
      const bold: Array<{ row: number; col: number }> = []
      const styled = new Map<string, CellStyle>()
      const isFirst = sheetIndex === 0
      if (isFirst) { fullName = name; if (wantFull) fullCsv = [] }
      for await (const row of ws as unknown as AsyncIterable<any>) {
        const rowNumber = row.number
        if (isFirst) {
          totalRowsFirst = Math.max(totalRowsFirst, rowNumber)
          if (wantFull) {
            // build full CSV (values only) for the first sheet
            const fields: string[] = []
            row.eachCell({ includeEmpty: true }, (cell: any, colNumber: number) => {
              const v = valueOf(cell.value)
              const out = typeof v === 'string' && v.startsWith('=') ? valueOf((cell.value as { result?: unknown })?.result) : v
              const text = out === undefined ? '' : String(out)
              fields[colNumber - 1] = /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text
            })
            fullCsv!.push(Array.from(fields, (f) => f ?? '').join(','))
          } else if (rowNumber > MAX_ROWS) {
            // No full CSV needed: stop scanning after the shown window for speed.
            rowsCut = true
            break
          }
        }
        if (rowNumber > MAX_ROWS) {
          rowsCut = true
          if (wantFull) continue
          break
        }
        row.eachCell({ includeEmpty: false }, (cell: any, colNumber: number) => {
          if (colNumber > MAX_COLS) { colsCut = true; return }
          const style = fromExcelStyle(cell as never)
          if (Object.keys(style).length > 0) styled.set(refOf(rowNumber - 1, colNumber - 1), style)
          const value = valueOf(cell.value)
          if (value === undefined) return
          cells[refOf(rowNumber - 1, colNumber - 1)] = value
          if (cell.font?.bold === true) bold.push({ row: rowNumber - 1, col: colNumber - 1 })
        })
      }
      const sheet: Sheet = { name, cells }
      if (styled.size > 0) sheet.styles = compactStyles(styled)
      const meta = metaList[sheetIndex]
      if (meta?.merges.length) sheet.merged = [...meta.merges].sort()
      if (meta && Object.keys(meta.widths).length > 0) sheet.colWidths = meta.widths
      if (meta?.frozenRows !== undefined) sheet.frozenRows = meta.frozenRows
      if (bold.length > 0) sheet.bold = boldRanges(bold)
      sheets.push(sheet)
      sheetIndex++
      if (sheetIndex >= MAX_SHEETS) break
    }
  } catch (e) {
    if (e instanceof SheetImportError) throw e
    throw new SheetImportError('This is not a spreadsheet, or it is damaged.')
  }

  if (sheets.length === 0) throw new SheetImportError('This file has no sheets.')
  if (colsCut) notices.push(`Only the first ${String(MAX_COLS)} columns of a sheet were kept.`)
  if (sheetIndex >= MAX_SHEETS) notices.push(`Only the first ${String(MAX_SHEETS)} sheets were kept.`)
  const cut: string[] = []
  const workbook = fit({ sheets }, cut)
  if (!rowsCut && cut.length === 0) return { workbook, locked: null, notices, editable: true }
  const shown = Math.max(0, Object.keys(workbook.sheets[0]?.cells ?? {}).reduce((max, ref) => Math.max(max, Number(/\d+/u.exec(ref)![0])), 0) - 1)
  const locked = `${shown.toLocaleString('en-US')} rows shown (file is larger; edits apply to the full file on save)`
  const full = fullCsv ? { name: fullName, rows: Math.max(0, totalRowsFirst - 1), csv: fullCsv.join('\n') } : undefined
  return { workbook, locked, notices, editable: true, ...(full ? { full } : {}) }
}

function hasUnsupportedParts(bytes: Uint8Array): boolean {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return /xl\/(charts|drawings|pivotTables|media|tables)\/|vbaProject/u.test(text)
}

export async function readSheetFileServer(path: string, bytes: Uint8Array, opts?: { full?: boolean }): Promise<SheetFileResult> {
  if (/\.xlsx$/iu.test(path)) {
    const parsed = await importXlsxServer(bytes, opts)
    // Before the truncation check: exceljs drops these parts when it writes the file back, however long it is.
    if (hasUnsupportedParts(bytes)) return { ...parsed, locked: parsed.locked ?? 'View only', editable: false }
    if (parsed.locked !== null) return parsed
    if (parsed.notices.length > 0) return { ...parsed, locked: 'View only', editable: false }
    return parsed
  }
  const text = new TextDecoder().decode(bytes)
  return importCsvText(text, path.split('/').pop()?.replace(/\.csv$/iu, '') || 'Sheet1')
}

function columnLettersIndex(letters: string): number {
  let n = 0
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function cellsOf(ranges: readonly string[]): Set<string> {
  const out = new Set<string>()
  for (const range of ranges) {
    const m = /^([A-Z]{1,2})(\d+)(?::([A-Z]{1,2})(\d+))?$/u.exec(range.toUpperCase())
    if (!m) continue
    const c1 = columnLettersIndex(m[1]!), c2 = columnLettersIndex(m[3] ?? m[1]!)
    const r1 = Number(m[2]), r2 = Math.min(Number(m[4] ?? m[2]), MAX_ROWS)
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= Math.min(c2, MAX_COLS - 1); c++) out.add(refOf(r - 1, c))
  }
  return out
}

/** Sets bold on the cells that changed; a column changed from its top to the last shown row is changed to the end of the file. */
function applyBoldChange(ws: ExcelJS.Worksheet, cells: string[], bold: boolean, lastShownRow: number): void {
  const byColumn = new Map<string, Set<number>>()
  for (const ref of cells) {
    const m = /^([A-Z]+)(\d+)$/u.exec(ref)!
    const rows = byColumn.get(m[1]!) ?? new Set<number>()
    rows.add(Number(m[2]))
    byColumn.set(m[1]!, rows)
  }
  for (const [letters, rows] of byColumn) {
    let whole = lastShownRow > 2
    for (let r = 2; whole && r <= lastShownRow; r++) whole = rows.has(r)
    if (whole) for (let r = lastShownRow + 1; r <= ws.rowCount; r++) rows.add(r)
    for (const r of rows) {
      const cell = ws.getCell(`${letters}${String(r)}`)
      // A new object: exceljs shares one style between the cells that had it.
      cell.style = { ...cell.style, font: { ...cell.font, bold } }
    }
  }
}

interface CsvField { start: number; end: number }

/** Where each field of each record sits in the text, quotes included. */
function csvSpans(text: string, delimiter: string): CsvField[][] {
  const records: CsvField[][] = []
  let fields: CsvField[] = []
  const first = text.startsWith('\ufeff') ? 1 : 0
  let start = first
  let quoted = false
  for (let i = first; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') i++; else quoted = false }
    } else if (ch === '"' && i === start) quoted = true
    else if (ch === delimiter) { fields.push({ start, end: i }); start = i + 1 }
    else if (ch === '\n' || ch === '\r') {
      fields.push({ start, end: i }); records.push(fields); fields = []
      if (ch === '\r' && text[i + 1] === '\n') i++
      start = i + 1
    }
  }
  if (start < text.length || fields.length > 0) { fields.push({ start, end: text.length }); records.push(fields) }
  return records
}

function mergeCsv(original: Uint8Array, patch: WorkbookPatch): Uint8Array<ArrayBuffer> {
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(original)
  const firstLine = text.replace(/^\ufeff/u, '').split(/\r\n|\r|\n/u, 1)[0] ?? ''
  const delimiter = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const newline = /\r\n|\r|\n/u.exec(text)?.[0] ?? '\n'
  const records = csvSpans(text, delimiter)
  const sheet = patch.sheets[0]
  const changes = new Map<number, Map<number, string>>()
  const put = (ref: string, value: string) => {
    const at = parseRef(ref)
    if (at === null) return
    const row = changes.get(at.row) ?? new Map<number, string>()
    row.set(at.col, /["\r\n]/u.test(value) || value.includes(delimiter) ? `"${value.replace(/"/gu, '""')}"` : value)
    changes.set(at.row, row)
  }
  for (const ref of sheet?.clear ?? []) put(ref, '')
  for (const [ref, value] of Object.entries(sheet?.set ?? {})) put(ref, String(value))

  const edits: { start: number; end: number; with: string }[] = []
  const appended: string[] = []
  for (const [row, cols] of [...changes].sort((a, b) => a[0] - b[0])) {
    const fields = records[row]
    if (fields === undefined) {
      while (records.length + appended.length < row) appended.push('')
      appended.push(Array.from({ length: Math.max(...cols.keys()) + 1 }, (_, c) => cols.get(c) ?? '').join(delimiter))
      continue
    }
    for (const [col, value] of cols) {
      const field = fields[col]
      if (field !== undefined) edits.push({ ...field, with: value })
    }
    const extra = [...cols.keys()].filter((c) => c >= fields.length)
    if (extra.length > 0) {
      const end = fields[fields.length - 1]!.end
      edits.push({ start: end, end, with: Array.from({ length: Math.max(...extra) + 1 - fields.length }, (_, i) => `${delimiter}${cols.get(fields.length + i) ?? ''}`).join('') })
    }
  }
  edits.sort((a, b) => a.start - b.start || a.end - b.end)
  let out = ''
  let at = 0
  for (const edit of edits) { out += text.slice(at, edit.start) + edit.with; at = edit.end }
  out += text.slice(at)
  if (appended.length > 0) out += `${out === '' || /[\r\n]$/u.test(out) ? '' : newline}${appended.join(newline)}${newline}`
  return new TextEncoder().encode(out)
}

/**
 * Writes a person's changes into the original file. Only what the patch names is touched: the workbook the browser
 * holds is capped and simplified (dates as text, 52 columns), so writing it back whole would damage the file.
 * @param base - the workbook the patch was made against, as `readSheetFileServer` reads the original.
 */
export async function mergeSheetFileServer(path: string, original: Uint8Array, base: Workbook, patch: WorkbookPatch): Promise<Uint8Array<ArrayBuffer>> {
  if (!/\.xlsx$/iu.test(path)) return mergeCsv(original, patch)
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(Buffer.from(original) as any)
  for (const change of patch.sheets) {
    const index = base.sheets.findIndex((s) => s.name === change.name)
    const before = base.sheets[index]
    const ws = book.worksheets[index]
    if (before === undefined || ws === undefined) continue
    for (const ref of change.clear) if (parseRef(ref) !== null) ws.getCell(ref).value = null
    for (const [ref, value] of Object.entries(change.set)) {
      if (parseRef(ref) === null) continue
      ws.getCell(ref).value = typeof value === 'string' && value.startsWith('=') ? { formula: value.slice(1) } as any : value
    }
    if (change.bold !== undefined) {
      const was = cellsOf(before.bold ?? []), now = cellsOf(change.bold)
      const lastShownRow = Object.keys(before.cells).reduce((max, ref) => Math.max(max, Number(/\d+/u.exec(ref)![0])), 0)
      applyBoldChange(ws, [...now].filter((ref) => !was.has(ref)), true, lastShownRow)
      applyBoldChange(ws, [...was].filter((ref) => !now.has(ref)), false, lastShownRow)
    }
    for (const [letters, width] of Object.entries(change.colWidths ?? {})) {
      if (before.colWidths?.[letters] !== width) ws.getColumn(letters.toUpperCase()).width = width / 7
    }
    if (change.frozenRows) ws.views = [{ state: 'frozen', ySplit: change.frozenRows, topLeftCell: `A${String(change.frozenRows + 1)}`, activeCell: 'A1' }]
  }
  return new Uint8Array(await book.xlsx.writeBuffer() as ArrayBuffer)
}
