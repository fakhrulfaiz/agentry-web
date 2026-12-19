/**
 * Live filling of a spreadsheet: the cells of a workbook, also of one still being written, and which of them differ from
 * what the grid shows. The editor plays those in one by one.
 */
import { parseRef, rangeText, type CellValue } from './sheet'

export interface LiveCell { sheet: string; ref: string; value: CellValue | null }

// A sheet's name, or one cell whose value is complete (its terminator has arrived). No other key looks like a cell.
const PIECE = /"name"\s*:\s*"((?:\\.|[^"\\])*)"|"([A-Z]{1,2}[0-9]+)"\s*:\s*("(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?=\s*[,}])/gu

/** The cells written so far in a workbook's JSON, whole or cut off, in the order written. */
export function cellsWritten(json: string): LiveCell[] {
  const cells: LiveCell[] = []
  let sheet: string | null = null
  for (const [, name, ref, value] of json.matchAll(PIECE)) {
    try {
      if (name !== undefined) sheet = JSON.parse(`"${name}"`) as string
      else if (sheet !== null) cells.push({ sheet, ref: ref!, value: JSON.parse(value!) as CellValue | null })
    } catch {
      // A piece that is not valid JSON is left for the finished workbook.
    }
  }
  return cells
}

export const cellKey = (cell: { sheet: string; ref: string }): string => `${cell.sheet}!${cell.ref}`

/** The cells of `next` that the grid (`shown`, by `cellKey`) does not already hold. */
export const changedCells = (next: readonly LiveCell[], shown: ReadonlyMap<string, CellValue | null>): LiveCell[] =>
  next.filter((cell) => (shown.get(cellKey(cell)) ?? null) !== cell.value)

/** Rows one block may hold, so filling a long sheet still shows where it is. */
const BLOCK_ROWS = 4

/**
 * The next block to write: the first waiting cell's sheet, its row and the waiting rows right after it (at most four),
 * with the range that covers them, to be selected before it is filled.
 */
export function nextBlock(waiting: Iterable<LiveCell>): { sheet: string; range: string; cells: LiveCell[] } | null {
  const cells: LiveCell[] = []
  let top = 0, bottom = 0, left = 0, right = 0
  for (const cell of waiting) {
    const at = parseRef(cell.ref)
    if (at === null) continue
    if (cells.length === 0) { top = bottom = at.row; left = right = at.col }
    else if (cell.sheet !== cells[0]!.sheet || at.row < top || at.row > bottom + 1 || at.row >= top + BLOCK_ROWS) break
    bottom = Math.max(bottom, at.row)
    left = Math.min(left, at.col)
    right = Math.max(right, at.col)
    cells.push(cell)
  }
  return cells.length === 0 ? null : { sheet: cells[0]!.sheet, range: rangeText(top, left, bottom, right), cells }
}
