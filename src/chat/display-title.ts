/**
 * The title an app is shown under. A document or spreadsheet nobody renamed keeps the stored title "Untitled document" /
 * "Untitled spreadsheet": it is shown as its own first text instead (a document's first heading or paragraph, a
 * spreadsheet's first cell with text), up to 60 characters. Entities written as HTML in a title are decoded.
 */
import { parseRef, parseWorkbook } from './sheet'
import { docHtml } from './doc'
import { deckTitle } from './slide-deck'
import { plainTitle } from './mini-app'

const TITLE_MAX = 60

export const clipTitle = (text: string): string => text.replace(/\s+/gu, ' ').trim().slice(0, TITLE_MAX).trim()

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }

/** The first line of text of a document's HTML (its first heading or paragraph), or null while it has none. */
export function docTitle(html: string): string | null {
  const text = docHtml(html)
    .replace(/<\/(p|h[1-6]|li|blockquote|pre|tr|div)>|<br\s*\/?>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/gu, (_m, name: string) => ENTITIES[name] ?? '')
  for (const line of text.split('\n')) {
    const title = clipTitle(line)
    if (title !== '') return title
  }
  return null
}

/** The first cell with text (a formula is not text), reading row by row, or null. */
export function sheetTitle(json: string): string | null {
  const parsed = parseWorkbook(json)
  if (!parsed.ok) return null
  const cells = Object.entries(parsed.workbook.sheets[0]?.cells ?? {})
    .map(([ref, value]) => ({ at: parseRef(ref), value }))
    .filter((c): c is { at: { row: number; col: number }; value: string | number | boolean } => c.at !== null)
    .sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col)
  for (const { value } of cells) {
    if (typeof value === 'string' && value.startsWith('=')) continue
    const title = clipTitle(String(value))
    if (title !== '') return title
  }
  return null
}

const PLACEHOLDER = /^untitled (document|spreadsheet|slides)$/iu

/** The title to show for a stored app. */
export function displayTitle(kind: string | undefined, title: string, html: string): string {
  const plain = plainTitle(title)
  if (!PLACEHOLDER.test(plain)) return plain
  const own = kind === 'doc' ? docTitle(html) : kind === 'sheet' ? sheetTitle(html) : kind === 'deck' ? deckTitle(html) : null
  return own ?? plain
}
