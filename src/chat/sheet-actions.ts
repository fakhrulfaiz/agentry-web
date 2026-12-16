/**
 * Small, ordered actions for live sheet generation. The frontend can play these into Univer to show selection/fill
 * progress; the final saved result is still a normal workbook JSON.
 */
export type SheetAction =
  | { type: 'select'; sheet: string; range: string }
  | { type: 'fill'; sheet: string; range: string; values: (string | number | boolean | null)[][] }
  | { type: 'set'; sheet: string; cell: string; value: string | number | boolean | null }
  | { type: 'progress'; label: string }
  | { type: 'done' }

const isStr = (v: unknown): v is string => typeof v === 'string'
const isCellValue = (v: unknown): v is string | number | boolean | null =>
  v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'

export function isSheetAction(value: unknown): value is SheetAction {
  if (value === null || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  switch (v.type) {
    case 'select':
      return isStr(v.sheet) && isStr(v.range)
    case 'fill':
      return isStr(v.sheet) && isStr(v.range) && Array.isArray(v.values) && v.values.every((row) => Array.isArray(row) && row.every(isCellValue))
    case 'set':
      return isStr(v.sheet) && isStr(v.cell) && isCellValue(v.value)
    case 'progress':
      return isStr(v.label)
    case 'done':
      return true
    default:
      return false
  }
}

/** Short label for the progress card. */
export function sheetActionLabel(action: SheetAction): string {
  switch (action.type) {
    case 'select':
      return `Selecting ${action.range}`
    case 'fill':
      return `Filling ${action.range}`
    case 'set':
      return `Setting ${action.cell}`
    case 'progress':
      return action.label
    case 'done':
      return 'Done'
  }
}
