/**
 * A .csv or .xlsx of a chat's workspace as a workbook of ours, and back. `locked` says why it can only be looked at:
 * saving would drop rows or parts of the file.
 */
import { importCsv, importXlsx, parseCsv, shownOf } from './sheet-import'
import { parseRef, refOf, type CellValue, type Workbook } from './sheet'

export const isSheetFile = (path: string): boolean => /\.(csv|xlsx)$/iu.test(path)

export interface SheetFile {
  workbook: Workbook
  /** Short words for beside the title; null when edits can be saved. */
  locked: string | null
}

/** The same version string the API computes for a file's bytes. */
export function fileVersion(bytes: Uint8Array): string {
  let hash = 0x811c9dc5
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193)
  return `${String(bytes.byteLength)}-${(hash >>> 0).toString(16)}`
}

/** Parts of an .xlsx our workbook does not carry. Zip entry names are stored uncompressed, so they can be looked for. */
function hasUnsupportedParts(bytes: Uint8Array): boolean {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return /xl\/(charts|drawings|pivotTables|media|tables)\/|vbaProject/u.test(text)
}

export async function readSheetFile(path: string, bytes: ArrayBuffer): Promise<SheetFile> {
  if (/\.xlsx$/iu.test(path)) {
    const { workbook, notices, full } = await importXlsx(bytes)
    if (full !== undefined) return { workbook, locked: shownOf(workbook, full.rows) }
    if (notices.length > 0 || hasUnsupportedParts(new Uint8Array(bytes))) return { workbook, locked: 'View only' }
    return { workbook, locked: null }
  }
  const text = new TextDecoder().decode(bytes)
  const { workbook, notices, full } = importCsv(text)
  if (full !== undefined) return { workbook, locked: shownOf(workbook, full.rows) }
  // Cells keep the file's own text unless it is a number that writes back the same ("1.50" stays "1.50").
  const cells: Record<string, CellValue> = {}
  parseCsv(text).forEach((fields, row) => fields.forEach((raw, col) => {
    if (raw === '') return
    cells[refOf(row, col)] = String(Number(raw)) === raw ? Number(raw) : raw
  }))
  const first = text.split(/\r\n|\r|\n/u, 1)[0] ?? ''
  const commas = !/[;\t]/u.test(first) || first.includes(',')
  return { workbook: { sheets: [{ name: 'Sheet1', cells }] }, locked: notices.length > 0 || !commas ? 'View only' : null }
}

/** The bytes to save for `workbook`. A CSV holds the first sheet's cells as they are (a formula as its text). */
export async function writeSheetFile(path: string, workbook: Workbook): Promise<Uint8Array<ArrayBuffer>> {
  if (/\.xlsx$/iu.test(path)) return (await import('./sheet-xlsx')).workbookToXlsx(workbook)
  const rows: string[][] = []
  for (const [ref, value] of Object.entries(workbook.sheets[0]?.cells ?? {})) {
    const at = parseRef(ref)
    if (at === null) continue
    ;(rows[at.row] ??= [])[at.col] = String(value)
  }
  const width = rows.reduce((max, row) => Math.max(max, row?.length ?? 0), 0)
  const lines = Array.from(rows, (row) => Array.from({ length: width }, (_, col) => {
    const text = row?.[col] ?? ''
    return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text
  }).join(','))
  return new TextEncoder().encode(lines.length === 0 ? '' : `${lines.join('\n')}\n`)
}
