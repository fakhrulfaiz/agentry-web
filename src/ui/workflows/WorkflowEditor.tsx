'use client'

/** One workflow: the toolbar, the canvas, and beside it the selected step or the runs. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowLeftIcon, ArrowUturnLeftIcon, ArrowUturnRightIcon, ClockIcon, PlayIcon, PlusIcon, Squares2X2Icon, StopIcon } from '@heroicons/react/24/outline'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { api } from '@/api/client'
import type { OAIAgent, WorkflowNode, WorkflowNodeKind, WorkflowStep, WorkflowStepStatus, WorkflowVersion } from '@/api/types'
import { COLUMN, connect, duplicate, edit, newNode, NODE_LABEL, remove, ROW, stepName, tidy } from '@/workflows/graph'
import { FormDialog } from '@/ui/shared/FormDialog'
import { DEFAULT_AGENT, NODE_ICON } from '@/ui/workflows/node-look'
import { explain, useWorkflow, useWorkflowRuns } from '@/ui/workflows/use-workflow'
import { WorkflowCanvas } from '@/ui/workflows/WorkflowCanvas'
import { WorkflowInspector } from '@/ui/workflows/WorkflowInspector'
import { WorkflowRuns } from '@/ui/workflows/WorkflowRuns'
import { StepDialog } from '@/ui/workflows/StepDialog'

const ADDABLE: WorkflowNodeKind[] = ['trigger', 'prompt', 'agent', 'llm', 'code', 'http', 'app', 'set', 'condition', 'switch', 'wait', 'approval', 'output', 'note']
const SAVE_WORDS = { saved: 'Saved', saving: 'Saving…', error: 'Not saved', conflict: 'Not saved' }
const NARROW = '@media (max-width: 800px)'

const styles = stylex.create({
  page: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
  body: { display: 'flex', flexDirection: { default: 'row', [NARROW]: 'column' }, flexGrow: 1, minHeight: 0 },
  canvas: { flexGrow: 1, minWidth: 0, minHeight: { default: 0, [NARROW]: 320 } },
  side: {
    width: { default: 320, [NARROW]: 'auto' },
    maxHeight: { default: 'none', [NARROW]: '45%' },
    flexShrink: 0,
    overflowY: 'auto',
    padding: 16,
    borderInlineStartWidth: { default: 1, [NARROW]: 0 },
    borderBlockStartWidth: { default: 0, [NARROW]: 1 },
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
  },
})

const typing = (target: EventTarget) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName))

export function WorkflowEditor({ id }: { id: string }) {
  const router = useRouter()
  const editor = useWorkflow(id)
  const runs = useWorkflowRuns(id)
  const { doc, detail, change } = editor
  const [agents, setAgents] = useState<OAIAgent[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [showRuns, setShowRuns] = useState(false)
  const [clearKey, setClearKey] = useState(0)
  /** The last run of each step on its own, by node id. */
  const [solos, setSolos] = useState<Record<string, WorkflowStep>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [versions, setVersions] = useState<WorkflowVersion[] | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { api.listAgents().then((page) => setAgents(page.data)).catch(() => {}) }, [])

  // A step run on its own has no run to poll, so it is read until it ends.
  useEffect(() => {
    const going = Object.entries(solos).filter(([, step]) => step.status === 'running')
    if (going.length === 0) return
    const timer = setInterval(() => {
      for (const [node, step] of going) api.getWorkflowStep(id, step.id).then((next) => setSolos((before) => ({ ...before, [node]: next }))).catch(() => {})
    }, 2000)
    return () => clearInterval(timer)
  }, [id, solos])

  const statuses = useMemo(
    () => new Map<string, WorkflowStepStatus>((runs.detail?.steps ?? []).map((step) => [step.node_id, step.status])),
    [runs.detail],
  )

  const fail = (fallback: string) => (e: unknown) => setError(explain(e, fallback))

  if (!doc || !detail) {
    return (
      <Center axis="both" height="100%">
        {editor.error !== null ? <Banner status="error" title={editor.error} endContent={<Button label="Retry" size="sm" onClick={() => void editor.load()} />} /> : <Spinner label="Loading workflow" />}
      </Center>
    )
  }

  const { graph } = doc
  const node = graph.nodes.find((n) => n.id === selected) ?? null
  const paused = detail.workflow.paused === true
  const running = runs.active

  const add = (kind: WorkflowNodeKind) => {
    // Right of the selected step, else right of everything, on the first free row.
    const x = node ? node.at.x + COLUMN : graph.nodes.length === 0 ? 0 : Math.max(...graph.nodes.map((n) => n.at.x)) + COLUMN
    let y = node?.at.y ?? 0
    while (graph.nodes.some((n) => Math.abs(n.at.x - x) < COLUMN - 40 && Math.abs(n.at.y - y) < ROW - 20)) y += ROW
    const made = newNode(kind, { x, y }, { agentId: DEFAULT_AGENT })
    if (kind !== 'note') made.fields.stepName = stepName(graph, kind)
    const next = { ...graph, nodes: [...graph.nodes, made] }
    // Added from a step, it follows that step (a condition's branch is the owner's choice).
    change({ graph: node && node.kind !== 'condition' && node.kind !== 'switch' ? connect(next, node.id, made.id) : next })
  }

  // The panel beside the canvas holds one thing, so showing the runs lets go of the selected step.
  const openRuns = () => {
    setShowRuns(true)
    setSelected(null)
    setClearKey((key) => key + 1)
  }

  const run = () => void (async () => {
    setError(null)
    // The run takes the saved graph, so what is on screen goes first.
    if (!await editor.flush()) return
    try {
      const started = await api.startWorkflowRun(id, crypto.randomUUID())
      runs.choose(started.id)
      openRuns()
    } catch (e) {
      setError(explain(e, 'Could not start the run.'))
    }
  })()

  const runStep = (nodeId: string, sample?: string) => void (async () => {
    if (!await editor.flush()) return
    api.runWorkflowNode(id, nodeId, crypto.randomUUID(), sample).then((step) => setSolos((before) => ({ ...before, [nodeId]: step }))).catch(fail('Could not run the step.'))
  })()

  /** What the side panel and the dialog both give the step's fields. */
  const fieldsFor = (chosen: WorkflowNode) => ({
    node: chosen,
    agents,
    workflowId: id,
    nextDue: detail.triggers.find((t) => t.node_id === chosen.id)?.next_due_at ?? null,
    hookUrl: detail.triggers.find((t) => t.node_id === chosen.id)?.hook_url,
    onNewHook: () => void editor.flush().then(async (ok) => { if (ok) editor.setTriggers((await api.resetWorkflowHook(id, chosen.id)).triggers) }).catch(fail('Could not make a new address.')),
    solo: solos[chosen.id] ?? null,
    onChange: (next: WorkflowNode, key: string) => change({ graph: edit(graph, next) }, key),
    onDelete: () => { change({ graph: remove(graph, [chosen.id], []) }); setSelected(null); setOpen(null) },
    onRunStep: () => runStep(chosen.id),
    onDuplicate: () => change({ graph: duplicate(graph, chosen.id).graph }),
  })
  const opened = graph.nodes.find((n) => n.id === open) ?? null

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || typing(event.target)) return
    event.preventDefault()
    if (event.shiftKey) editor.redo()
    else editor.undo()
  }

  return (
    <div {...stylex.props(styles.page)} onKeyDown={onKeyDown}>
      <VStack gap={2} paddingInline={3} paddingBlock={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <IconButton label="All workflows" tooltip="All workflows" variant="ghost" size="sm" icon={<Icon icon={ArrowLeftIcon} size="sm" />} onClick={() => router.push('/workflows')} />
          <TextInput label="Workflow name" isLabelHidden size="sm" value={doc.title} onChange={(title) => { if (title.trim() !== '') change({ title }, 'title') }} />
          <Text type="supporting" color="secondary">{SAVE_WORDS[editor.save.state]}{paused ? ' · Paused' : ''}</Text>
          <StackItem size="fill" />
          <DropdownMenu
            button={{ label: 'Add step', size: 'sm', variant: 'secondary', icon: <Icon icon={PlusIcon} size="sm" /> }}
            items={ADDABLE.map((kind) => ({ label: NODE_LABEL[kind], icon: NODE_ICON[kind], onClick: () => add(kind) }))}
          />
          <IconButton label="Tidy layout" tooltip="Tidy layout" variant="ghost" size="sm" icon={<Icon icon={Squares2X2Icon} size="sm" />} onClick={() => change({ graph: tidy(graph) })} />
          <IconButton label="Undo" tooltip="Undo" variant="ghost" size="sm" isDisabled={!editor.canUndo} icon={<Icon icon={ArrowUturnLeftIcon} size="sm" />} onClick={editor.undo} />
          <IconButton label="Redo" tooltip="Redo" variant="ghost" size="sm" isDisabled={!editor.canRedo} icon={<Icon icon={ArrowUturnRightIcon} size="sm" />} onClick={editor.redo} />
          <Button label="Runs" size="sm" variant="ghost" icon={<Icon icon={ClockIcon} size="sm" />} onClick={() => { if (showRuns && node === null) setShowRuns(false); else openRuns() }} />
          <MoreMenu
            label="More options"
            size="sm"
            alignment="end"
            items={[
              { label: paused ? 'Resume schedule' : 'Pause', onClick: () => void editor.flush().then((ok) => ok ? api.pauseWorkflow(id, !paused).then(editor.adopt) : undefined).catch(fail('Could not change the pause.')) },
              { label: 'Versions', onClick: () => void api.listWorkflowVersions(id).then((page) => setVersions(page.data)).catch(fail('Could not load versions.')) },
              { type: 'divider' },
              { label: 'Delete', variant: 'destructive', onClick: () => setDeleting(true) },
            ]}
          />
          {running
            ? <Button label="Stop" size="sm" variant="secondary" icon={<Icon icon={StopIcon} size="sm" />} onClick={() => void runs.act(() => api.cancelWorkflowRun(id, runs.detail!.run.id), 'Could not stop the run.')} />
            : <Button label="Run" size="sm" variant="primary" icon={<Icon icon={PlayIcon} size="sm" />} isDisabled={paused || graph.nodes.length === 0} onClick={run} />}
        </HStack>
        {editor.save.state === 'conflict' && <Banner status="warning" title="This workflow was changed somewhere else. Your latest edits are not saved." endContent={<Button label="Reload" size="sm" onClick={() => void editor.load()} />} />}
        {editor.save.state === 'error' && <Banner status="error" title={editor.save.message ?? 'Could not save.'} />}
        {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      </VStack>
      <div {...stylex.props(styles.body)}>
        <div {...stylex.props(styles.canvas)}>
          <WorkflowCanvas graph={graph} agents={agents} statuses={statuses} clearKey={clearKey} onChange={(next) => change({ graph: next })} onSelect={setSelected} onOpen={setOpen} />
        </div>
        {(node !== null || showRuns) && (
          <div {...stylex.props(styles.side)}>
            {node !== null ? (
              <WorkflowInspector key={node.id} {...fieldsFor(node)} onOpen={() => setOpen(node.id)} />
            ) : (
              <WorkflowRuns workflowId={id} graph={graph} state={runs} />
            )}
          </div>
        )}
      </div>
      {opened !== null && (
        <StepDialog key={opened.id} graph={graph} fields={fieldsFor(opened)} run={runs.detail} onTest={(sample) => runStep(opened.id, sample)} onClose={() => setOpen(null)} />
      )}
      <FormDialog isOpen={versions !== null} onClose={() => setVersions(null)} title="Versions" hideCancel action={{ label: 'Close', onClick: () => setVersions(null) }}>
        {(versions ?? []).map((version) => (
          <HStack key={version.id} gap={2} vAlign="center">
            <StackItem size="fill"><Text>{new Date(version.at * 1000).toLocaleString()}</Text></StackItem>
            <Button label="Restore" size="sm" variant="secondary" onClick={() => void editor.flush().then(() => api.restoreWorkflowVersion(id, version.id)).then((next) => { editor.adopt(next); setVersions(null) }).catch((e: unknown) => { setVersions(null); fail('Could not restore.')(e) })} />
          </HStack>
        ))}
      </FormDialog>
      <FormDialog
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete “${doc.title}”?`}
        note="Its runs are deleted too."
        action={{ label: 'Delete', variant: 'destructive', onClick: () => void api.deleteWorkflow(id).then(() => router.push('/workflows')).catch((e: unknown) => { setDeleting(false); fail('Could not delete.')(e) }) }}
      >
        {null}
      </FormDialog>
    </div>
  )
}
