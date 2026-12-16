import { describe, expect, it } from 'vitest'
import { isSheetAction, sheetActionLabel } from '@/chat/sheet-actions'

describe('sheet actions', () => {
  it('accepts select/fill/set/progress/done', () => {
    expect(isSheetAction({ type: 'select', sheet: 'Sheet1', range: 'A1:J10' })).toBe(true)
    expect(isSheetAction({ type: 'fill', sheet: 'Sheet1', range: 'A1:B2', values: [['a', 'b']] })).toBe(true)
    expect(isSheetAction({ type: 'set', sheet: 'Sheet1', cell: 'B2', value: 100 })).toBe(true)
    expect(isSheetAction({ type: 'progress', label: 'Filling rows' })).toBe(true)
    expect(isSheetAction({ type: 'done' })).toBe(true)
    expect(isSheetAction({ type: 'nope' })).toBe(false)
    expect(isSheetAction(null)).toBe(false)
  })

  it('describes actions for progress', () => {
    expect(sheetActionLabel({ type: 'select', sheet: 'Sheet1', range: 'A1:J10' })).toBe('Selecting A1:J10')
    expect(sheetActionLabel({ type: 'fill', sheet: 'Sheet1', range: 'A2:A11', values: [[1]] })).toBe('Filling A2:A11')
    expect(sheetActionLabel({ type: 'done' })).toBe('Done')
  })
})
