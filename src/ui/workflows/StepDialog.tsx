'use client'

/** One step, large: the data before it on the left, its fields in the middle, a test and its result on the right. */
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useRef, useState, type ComponentProps } from 'react'
import type { WorkflowGraph, WorkflowRunDetail } from '@/api/types'
import { canFail, NODE_LABEL } from '@/workflows/graph'
import { fill, rows, upstream, type DataRow } from '@/workflows/data'
import { STATUS } from '@/ui/workflows/node-look'
import { WorkflowInspector } from '@/ui/workflows/WorkflowInspector'

const NARROW = '@media (max-width: 900px)'
const styles = stylex.create({
  columns: { display: 'grid', gridTemplateColumns: { default: '260px minmax(0, 1fr) 300px', [NARROW]: 'minmax(0, 1fr)' }, gap: 16, alignItems: 'start' },
  column: { minWidth: 0, maxHeight: { default: '68dvh', [NARROW]: 'none' }, overflowY: 'auto', padding: 2 },
  indent: (depth: number) => ({ paddingInlineStart: depth * 12, cursor: 'grab' }),
})

/** The labels of the boxes that can hold `{{…}}`, for the preview. */
const FILLABLE: Record<string, string> = { text: 'Text', prompt: 'Prompt', system: 'System prompt', title: 'Title', message: 'Message', url: 'Address', headers: 'Headers', body: 'Body', values: 'Fields', args: 'Arguments', value: 'Value', each: 'For each' }

type Box = HTMLInputElement | HTMLTextAreaElement
const isBox = (target: unknown): target is Box => target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text')

/** Types `text` at the box's cursor, so the field hears it as typing. */
function typeInto(box: Box, text: string) {
  const prototype = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const start = box.selectionStart ?? box.value.length
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(box, box.value.slice(0, start) + text + box.value.slice(box.selectionEnd ?? start))
  box.dispatchEvent(new Event('input', { bubbles: true }))
  box.focus()
  box.setSelectionRange(start + text.length, start + text.length)
}

function Row({ row, onPick }: { row: DataRow; onPick(reference: string): void }) {
  return (
    <HStack gap={2} vAlign="center" draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', row.reference)} {...stylex.props(styles.indent(row.depth))}>
      <Button label={row.label} tooltip={`Insert ${row.reference}`} size="sm" variant="ghost" onClick={() => onPick(row.reference)} />
      <Text type="supporting" color="secondary" maxLines={1}>{row.value}</Text>
    </HStack>
  )
}

export function StepDialog({ graph, fields, run, onTest, onClose }: {
  graph: WorkflowGraph
  fields: ComponentProps<typeof WorkflowInspector>
  /** The run being looked at, whose results are the data. */
  run: WorkflowRunDetail | null
  onTest(sample?: string): void
  onClose(): void
}) {
  const { node, solo } = fields
  const [sample, setSample] = useState('')
  const form = useRef<HTMLDivElement>(null)
  const last = useRef<Box | null>(null)

  const latest = new Map((run?.steps ?? []).map((step) => [step.node_id, step]))
  const results = new Map<string, string>()
  const before = upstream(graph, node.id)
  for (const item of before) {
    const step = latest.get(item.id)
    const value = item.kind === 'prompt' ? String(item.fields.text ?? '') : step?.status === 'failed' ? step.error : step?.output
    if (value) results.set(String(item.fields.stepName ?? item.id), value)
  }
  const input = sample !== '' ? sample : solo?.input ?? latest.get(node.id)?.input ?? graph.edges.filter((e) => e.to === node.id).map((e) => { const from = graph.nodes.find((n) => n.id === e.from); return results.get(String(from?.fields.stepName ?? e.from)) ?? '' }).filter(Boolean).join('\n\n')
  const data = [...(input ? rows('input', input) : []), ...[...results].flatMap(([name, value]) => rows(name, value))]

  // `item` is the first of the list, which is what the preview shows.
  const byName = new Map(results)
  if (node.fields.each !== undefined) {
    try {
      const [first] = JSON.parse(fill(String(node.fields.each), { input, byName: results })) as unknown[]
      if (first !== undefined) { byName.set('item', typeof first === 'string' ? first : JSON.stringify(first)); byName.set('index', '0') }
    } catch { /* not a list yet */ }
  }
  const previews = Object.entries(FILLABLE).flatMap(([name, label]) => {
    const value = node.fields[name]
    return typeof value === 'string' && value.includes('{{') ? [{ label, text: fill(value, { input, byName }) }] : []
  })

  const pick = (reference: string) => {
    const box = last.current?.isConnected ? last.current : form.current?.querySelector('textarea') ?? null
    if (box) typeInto(box, reference)
  }
  const result = solo ?? latest.get(node.id) ?? null
  const testable = canFail(node.kind) || node.kind === 'condition' || node.kind === 'switch'

  return (
    <Dialog isOpen onOpenChange={(isOpen) => { if (!isOpen) onClose() }} purpose="info" width="min(1180px, 96vw)" maxHeight="90dvh">
      <Layout
        header={<DialogHeader title={String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]} subtitle={NODE_LABEL[node.kind]} onOpenChange={onClose} />}
        content={
          <LayoutContent>
            <div {...stylex.props(styles.columns)}>
              <VStack gap={1} {...stylex.props(styles.column)}>
                <Heading level={3}>Data</Heading>
                {data.length === 0 && <Text type="supporting" color="secondary">No results yet. Run the workflow once.</Text>}
                {data.map((row) => <Row key={row.reference} row={row} onPick={pick} />)}
              </VStack>
              <div ref={form} onFocus={(event) => { if (isBox(event.target)) last.current = event.target }} {...stylex.props(styles.column)}>
                <WorkflowInspector {...fields} wide />
              </div>
              <VStack gap={3} {...stylex.props(styles.column)}>
                <Heading level={3}>Test</Heading>
                {testable && (
                  <>
                    {node.kind === 'app' && <Text type="supporting">Testing runs the action for real.</Text>}
                    <TextArea label="Sample input" description="Empty uses the last run." rows={3} value={sample} onChange={setSample} />
                    <HStack><Button label="Test step" variant="primary" size="sm" isLoading={solo?.status === 'running'} onClick={() => onTest(sample === '' ? undefined : sample)} /></HStack>
                  </>
                )}
                {result && result.status !== 'running' && (
                  <VStack gap={1}>
                    <Text type="supporting" color="secondary">{STATUS[result.status].words}{result.branch ? `: ${result.branch}` : ''}</Text>
                    <Text type="code" wordBreak="break-word">{result.error ?? result.output}</Text>
                  </VStack>
                )}
                {previews.length > 0 && <Heading level={3}>Preview</Heading>}
                {previews.map((preview) => (
                  <VStack key={preview.label} gap={1}>
                    <Text type="supporting" color="secondary">{preview.label}</Text>
                    <Text type="code" wordBreak="break-word" maxLines={6}>{preview.text}</Text>
                  </VStack>
                ))}
              </VStack>
            </div>
          </LayoutContent>
        }
      />
    </Dialog>
  )
}
