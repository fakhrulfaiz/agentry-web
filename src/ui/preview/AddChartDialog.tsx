'use client'

/** The small form that adds a chart to a sheet: a type, the range it draws (pre-filled from the selection) and a title. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { CHART_TYPES, MAX_CHART_TITLE, MAX_COLS, MAX_ROWS, parseRef, type Chart, type ChartType } from '@/chat/sheet'
import { FormDialog } from '@/ui/shared/FormDialog'

const TYPE_WORDS: Record<ChartType, string> = { bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie' }

/** The reason a range cannot be charted, or null. */
export function rangeProblem(text: string): string | null {
  const [a, b, extra] = text.trim().split(':')
  const from = a === undefined ? null : parseRef(a)
  const to = b === undefined ? null : parseRef(b)
  if (b === undefined || extra !== undefined || from === null || to === null) return `Use a range like A1:C6 inside ${String(MAX_ROWS)} rows and ${String(MAX_COLS)} columns.`
  if (Math.abs(to.row - from.row) < 1 || Math.abs(to.col - from.col) < 1) return 'Pick at least two rows and two columns.'
  return null
}

export function AddChartDialog({ isOpen, initialRange, onClose, onAdd }: {
  isOpen: boolean
  /** The selection in the grid, when there is one. */
  initialRange: string
  onClose: () => void
  onAdd: (chart: Chart) => void
}) {
  const [type, setType] = useState<ChartType>('bar')
  const [range, setRange] = useState(initialRange)
  const [title, setTitle] = useState('')
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    if (isOpen) { setRange(initialRange); setTitle(''); setTouched(false) }
  }, [isOpen, initialRange])
  const problem = rangeProblem(range)
  const submit = () => {
    setTouched(true)
    if (problem !== null) return
    onAdd({ type, title: title.trim().slice(0, MAX_CHART_TITLE), range: range.trim().toUpperCase() })
  }
  return (
    <FormDialog isOpen={isOpen} onClose={onClose} title="Add chart" width={440} action={{ label: 'Add chart' }} onSubmit={(e) => { e.preventDefault(); submit() }}>
      <VStack gap={1}>
        <Text weight="medium">Type</Text>
        <HStack gap={1} wrap="wrap" role="group" aria-label="Chart type">
          {CHART_TYPES.map((t) => <Button key={t} label={TYPE_WORDS[t]} size="sm" variant={t === type ? 'secondary' : 'ghost'} aria-pressed={t === type} onClick={() => setType(t)} />)}
        </HStack>
      </VStack>
      <TextInput label="Range" value={range} onChange={setRange} placeholder="A1:C6" status={touched && problem !== null ? { type: 'error', message: problem } : undefined} />
      <TextInput label="Title" value={title} onChange={(v) => setTitle(v.slice(0, MAX_CHART_TITLE))} isOptional />
    </FormDialog>
  )
}
