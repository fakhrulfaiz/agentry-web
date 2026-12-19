import { expect, it } from 'vitest'
import { textSelection } from '@/chat/canvas-selection'

it('quotes selected document text without Univer control characters, and ignores an empty selection', () => {
  expect(textSelection('\r \r')).toBeNull()
  expect(textSelection('Lunch is at noon.\r\u001bSecond line\r')?.quote).toBe('> Selected in the document:\n> Lunch is at noon.\n> Second line')
})

it('keeps cell formatting through the editor and back', async () => {
  const { fromUniver, parseWorkbook, stringifyWorkbook, toUniver } = await import('@/chat/sheet')
  const json = JSON.stringify({ sheets: [{ name: 'S', cells: { A1: 'x', B2: 3 }, merged: ['A4:B4'], styles: [{ range: 'A1:B2', bg: '#ff0', numFmt: '0.00' }, { range: 'B2', bg: null, border: '#000000', align: 'right' }] }] })
  const parsed = parseWorkbook(json)
  if (!parsed.ok) throw new Error(parsed.error)
  const back = stringifyWorkbook(fromUniver(toUniver(parsed.workbook)))
  expect(back).toBe(stringifyWorkbook(parsed.workbook))
  expect(back).toContain('"bg":"#ffff00"')
})

it('keeps dropdowns, rules, notes, links, the filter and hidden columns through the editor and back', async () => {
  const { fromUniver, stringifyWorkbook, toUniver } = await import('@/chat/sheet')
  const workbook = { sheets: [{ name: 'S', cells: { A1: 'Food', B2: 3 }, conditional: [{ range: 'B2:B4', when: '>', value: 500, bg: '#ffcccc' }], validation: [{ range: 'C2:C4', list: ['yes', 'no'] }], filter: { range: 'A1:C4' }, notes: { A2: 'due on the 1st' }, links: { A1: 'https://example.com' }, rowHeights: { 2: 50 }, hiddenCols: ['D'], frozenCols: 1 }] }
  expect(stringifyWorkbook(fromUniver(toUniver(workbook)))).toBe(stringifyWorkbook(workbook))
})
