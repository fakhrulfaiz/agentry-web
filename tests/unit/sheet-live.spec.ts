import { expect, test } from 'vitest'
import { cellKey, cellsWritten, changedCells, nextBlock } from '@/chat/sheet-live'

test('reads the finished cells of a workbook that is still being written', () => {
  const cut = '{"sheets":[{"name":"Sales","charts":[{"type":"bar","range":"A1:B2"}],"bold":["A1:B1"],"cells":{"A1":"Month","B1":"=SUM(B2:B3)","B2":42,"B3":4'
  expect(cellsWritten(cut)).toEqual([
    { sheet: 'Sales', ref: 'A1', value: 'Month' },
    { sheet: 'Sales', ref: 'B1', value: '=SUM(B2:B3)' },
    { sheet: 'Sales', ref: 'B2', value: 42 },
  ])
})

test('plays only what the grid does not already show', () => {
  const next = cellsWritten('{"sheets":[{"name":"S","cells":{"A1":"x","A2":2}}]}')
  expect(changedCells(next, new Map([[cellKey(next[0]!), 'x']]))).toEqual([next[1]])
})

test('fills a block of neighbouring rows of one sheet at a time', () => {
  const cells = cellsWritten('{"sheets":[{"name":"S","cells":{"A1":1,"B1":2,"A2":3,"A9":4}}]}')
  expect(nextBlock(cells)).toMatchObject({ sheet: 'S', range: 'A1:B2', cells: cells.slice(0, 3) })
})
