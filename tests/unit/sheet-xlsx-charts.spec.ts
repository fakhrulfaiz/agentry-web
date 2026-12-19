import { validate } from 'chartsheet'
import { describe, expect, it } from 'vitest'
import { workbookToXlsx, xlsxCharts } from '@/chat/sheet-xlsx'
import type { Sheet } from '@/chat/sheet'

const sheet: Sheet = {
  name: "Tom's sales",
  cells: { A1: 'Month', B1: 'Sales', C1: 'Costs', A2: 'Jan', B2: 5, C2: 3, A3: 'Feb', B3: 7, C3: 4 },
  charts: [{ type: 'bar', title: 'Both', range: 'A1:C3' }, { type: 'pie', title: 'Share', range: 'A1:C3' }, { type: 'line', title: 'Trend', range: 'A1:B3' }, { type: 'area', title: 'Area', range: 'A1:B3' }],
}

describe('charts in an Excel export', () => {
  it('points each chart at its cells', () => {
    expect(xlsxCharts(sheet)[0]).toMatchObject({ type: 'column', categories: "'Tom''s sales'!$A$2:$A$3", series: [{ nameRef: "'Tom''s sales'!$B$1", ref: "'Tom''s sales'!$B$2:$B$3" }, { ref: "'Tom''s sales'!$C$2:$C$3" }], anchor: { col: 4, row: 1 } })
    expect(xlsxCharts(sheet)[1]!.series).toHaveLength(1)
  })

  it('writes a package that passes the checker', async () => {
    expect(await validate(await workbookToXlsx({ sheets: [sheet] }))).toMatchObject({ valid: true, errors: [] })
  })
})
