'use client'

/** One step: the data coming in on the left, its settings in the middle, what it gives out on the right. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { DocumentDuplicateIcon, PlayIcon, TrashIcon } from '@heroicons/react/24/outline'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useMemo, useRef, useState, type ComponentProps } from 'react'
import type { WorkflowGraph, WorkflowNode, WorkflowStep } from '@/api/types'
import { TemplateContext, type TemplateHandle } from '@/ui/shared/TemplateField'
import { canFail, isAnnotation, NODE_LABEL, triggerSample } from '@/workflows/graph'
import { fill, inWords, upstream } from '@/workflows/data'
import { missingBefore } from '@/workflows/test-run'
import { DataTree } from '@/ui/workflows/DataTree'
import { IconTile } from '@/ui/shared/IconTile'
import { NODE_HUE, NODE_ICON, STATUS, tookWords } from '@/ui/workflows/node-look'
import { StepSettings } from '@/ui/workflows/StepSettings'

const NARROW = '@media (max-width: 900px)'
const styles = stylex.create({
  columns: {
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0, 1fr) minmax(0, 1.3fr) minmax(0, 1fr)', [NARROW]: 'minmax(0, 1fr)' },
    gap: 12,
    height: { default: '70dvh', [NARROW]: 'auto' },
  },
  column: { minWidth: 0, minHeight: 0, overflowY: 'auto', padding: 12, borderRadius: radiusVars['--radius-container'] },
  data: { backgroundColor: colorVars['--color-background-muted'] },
})

const nameOf = (node: WorkflowNode): string => String(node.fields.stepName ?? node.id)
const isData = (value: string): boolean => /^\s*[[{]/.test(value)

export function StepDialog({ graph, settings, steps, testing, onRun, onDuplicate, onDelete, onClose }: {
  graph: WorkflowGraph
  settings: ComponentProps<typeof StepSettings>
  /** The newest result of each step, from a run or a test, by node id. */
  steps: ReadonlyMap<string, WorkflowStep>
  /** The node being run by “Run step”, this one or one before it. */
  testing: string | null
  onRun(sample?: string): void
  onDuplicate(): void
  onDelete(): void
  onClose(): void
}) {
  const { node } = settings
  const narrow = useMediaQuery('(max-width: 600px)')
  const [sample, setSample] = useState('')
  const [search, setSearch] = useState('')
  const [raw, setRaw] = useState(false)
  const field = useRef<TemplateHandle | null>(null)
  const form = useRef<HTMLDivElement>(null)
  const [wantsList, setWantsList] = useState(false)

  const before = upstream(graph, node.id)
  const have = new Map<string, string>()
  for (const item of before) {
    const step = steps.get(item.id)
    // A failed step’s error is data only when the step is set to hand it on.
    const handsOn = item.fields.onError === 'continue' || item.fields.errorPath === true
    const value = item.kind === 'prompt' ? String(item.fields.text ?? '') : item.kind === 'trigger' && triggerSample(item) !== '' ? triggerSample(item) : step?.status === 'failed' && handsOn ? step.error : step?.status === 'done' ? step.output : null
    if (value !== null && value !== undefined) have.set(item.id, value)
  }
  const byName = new Map(before.filter((item) => have.has(item.id)).map((item) => [nameOf(item), have.get(item.id)!]))
  const wired = graph.edges.filter((edge) => edge.to === node.id).map((edge) => have.get(edge.from) ?? '').filter(Boolean).join('\n\n')
  const own = steps.get(node.id)
  const input = sample !== '' ? sample : wired || (own?.input ?? '')
  const missing = missingBefore(graph, node.id, have)

  let item: string | undefined
  if (node.fields.each !== undefined) {
    try {
      const [first] = JSON.parse(fill(String(node.fields.each), { input, byName })) as unknown[]
      if (first !== undefined) item = typeof first === 'string' ? first : JSON.stringify(first)
    } catch { /* not a list yet */ }
  }
  const names = before.map(nameOf)
  const known = new Map(byName)
  if (item !== undefined) { known.set('item', item); known.set('index', '0') }

  const namesKey = names.join('\n')
  const preview = (value: string) => {
    const filled = fill(value, { input, byName: known })
    // Nothing to show until there is data for it.
    return filled === value || (input === '' && known.size === 0) ? null : inWords(filled)
  }
  const context = useMemo(
    () => ({ names: namesKey === '' ? [] : namesKey.split('\n'), preview, focused: (handle: TemplateHandle) => { field.current = handle; setWantsList(handle.wantsList) } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [namesKey, input, JSON.stringify([...known])],
  )

  const pick = (reference: string) => {
    // With no box chosen yet it goes into the first one.
    if (!field.current?.element.isConnected) form.current?.querySelector<HTMLElement>('[contenteditable=true]')?.focus()
    field.current?.insert(reference)
  }
  const groups = [
    ...(item === undefined ? [] : [{ name: 'item', title: 'Current item', icon: NODE_ICON.set, value: item }]),
    // Nearest first; a step that gave nothing has nothing to pick.
    ...[...before].reverse().filter((step) => (have.get(step.id) ?? '') !== '').map((step) => ({ name: nameOf(step), title: nameOf(step), icon: NODE_ICON[step.kind], value: have.get(step.id)! })),
  ]
  const runnable = canFail(node.kind) || node.kind === 'condition' || node.kind === 'switch'
  const annotation = isAnnotation(node.kind)
  const actsForReal = [...missing, node].some((n) => n.kind === 'app' || n.kind === 'addon' || n.kind === 'tool' || n.kind === 'output' || (n.kind === 'http' && n.fields.method !== 'GET'))
  // What stopped a test before it reached this step.
  const broke = before.find((item) => steps.get(item.id)?.status === 'failed' && item.fields.onError !== 'continue' && item.fields.errorPath !== true)
  const output = own?.status === 'failed' ? null : own?.output ?? null

  return (
    <Dialog isOpen onOpenChange={(isOpen) => { if (!isOpen) onClose() }} purpose="info" width={annotation ? 520 : 'min(1280px, 96vw)'} maxHeight="92dvh">
      <Layout
        header={
          <DialogHeader
            title={nameOf(node) === node.id ? NODE_LABEL[node.kind] : nameOf(node)}
            subtitle={node.kind === 'addon' && node.fields.addonName ? String(node.fields.addonName) : NODE_LABEL[node.kind]}
            startContent={<IconTile icon={NODE_ICON[node.kind]} hue={NODE_HUE[node.kind]} size="sm" />}
            onOpenChange={onClose}
            endContent={
              <HStack gap={2} vAlign="center">
                {narrow
                  ? <MoreMenu label="Step actions" size="sm" items={[{ label: 'Duplicate', onClick: onDuplicate }, { label: 'Delete step', onClick: onDelete }]} />
                  : (
                    <>
                      <IconButton label="Duplicate step" tooltip="Duplicate" size="sm" variant="ghost" icon={<Icon icon={DocumentDuplicateIcon} size="sm" />} onClick={onDuplicate} />
                      <IconButton label="Delete step" tooltip="Delete" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} onClick={onDelete} />
                    </>
                  )}
                {runnable && <Button label="Run step" isIconOnly={narrow} size="sm" variant="primary" icon={<Icon icon={PlayIcon} size="sm" />} isLoading={testing !== null} onClick={() => onRun(sample === '' ? undefined : sample)} />}
              </HStack>
            }
          />
        }
        content={
          <LayoutContent>
            <TemplateContext.Provider value={context}>
              {annotation ? <StepSettings {...settings} /> : (
                <div {...stylex.props(styles.columns)}>
                  <VStack gap={3} {...stylex.props(styles.column, styles.data)}>
                    <Heading level={3}>Input</Heading>
                    {groups.length > 0 && <TextInput label="Search fields" isLabelHidden placeholder="Search fields" value={search} onChange={setSearch} />}
                    {groups.map((group, index) => (
                      <Collapsible key={group.name} trigger={<HStack gap={2} vAlign="center"><Icon icon={group.icon} size="sm" color="secondary" /><Text weight="semibold">{group.title}</Text></HStack>} defaultIsOpen={index === 0 || (index === 1 && groups[0]?.name === 'item')}>
                        <DataTree name={group.name} value={group.value} search={search} onPick={pick} wantsList={wantsList} {...(group.name === 'item' ? { whole: 'Whole item' } : {})} />
                      </Collapsible>
                    ))}
                    {groups.length === 0 && (
                      <Text type="supporting" color="secondary">{before.length === 0 ? 'Nothing is wired into this step.' : 'No data yet. Run step runs the earlier ones first.'}</Text>
                    )}
                    {runnable && (
                      <Collapsible trigger="Sample input" defaultIsOpen={sample !== ''}>
                        <TextArea label="Sample input" isLabelHidden placeholder="Used instead of the wired input" rows={4} value={sample} onChange={setSample} />
                      </Collapsible>
                    )}
                  </VStack>
                  <VStack ref={form} gap={3} {...stylex.props(styles.column)}>
                    <Heading level={3}>Settings</Heading>
                    <StepSettings {...settings} />
                  </VStack>
                  <VStack gap={3} {...stylex.props(styles.column, styles.data)}>
                    <HStack gap={2} vAlign="center" hAlign="between">
                      <Heading level={3}>Output</Heading>
                      {output !== null && isData(output) && <Button label={raw ? 'Fields' : 'Raw'} size="sm" variant="ghost" onClick={() => setRaw(!raw)} />}
                    </HStack>
                    {testing !== null && <HStack gap={2} vAlign="center"><StatusDot variant="accent" label="Running" isPulsing /><Text>Running {nameOf(graph.nodes.find((n) => n.id === testing) ?? node)}…</Text></HStack>}
                    {testing === null && runnable && missing.length > 0 && <Text type="supporting" color="secondary">Also runs first: {missing.map(nameOf).join(', ')}</Text>}
                    {testing === null && runnable && actsForReal && <Banner status="warning" title="Running this acts for real: it sends or changes things." />}
                    {testing === null && broke && <Banner status="error" title={`${nameOf(broke)} failed`} description={steps.get(broke.id)?.error ?? ''} />}
                    {testing === null && own && own.status !== 'running' && (
                      <>
                        <HStack gap={2} vAlign="center">
                          <StatusDot variant={STATUS[own.status].variant} label={STATUS[own.status].words} />
                          <Text weight="medium">{STATUS[own.status].words}{tookWords(own, node) ? `, took “${tookWords(own, node)}”` : ''}</Text>
                        </HStack>
                        {own.error !== null && <Banner status="error" title={own.error} />}
                        {output !== null && output !== '' && (isData(output) && !raw
                          ? <DataTree name={nameOf(node)} value={output} />
                          : <Text type={raw ? 'code' : 'body'} wordBreak="break-word">{output}</Text>)}
                      </>
                    )}
                    {testing === null && !own && <Text type="supporting" color="secondary">Not run yet.</Text>}
                  </VStack>
                </div>
              )}
            </TemplateContext.Provider>
          </LayoutContent>
        }
      />
    </Dialog>
  )
}
