'use client'

/** One workflow: the toolbar, the canvas, and beside it the selected step or the runs. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowLeftIcon, ArrowUturnLeftIcon, ArrowUturnRightIcon, ClockIcon, PlayIcon, PlusIcon, RocketLaunchIcon, Squares2X2Icon, StopIcon } from '@heroicons/react/24/outline'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { api } from '@/api/client'
import type { WorkflowGraph, Addon, AddonNode, OAIAgent, WorkflowNode, WorkflowNodeKind, WorkflowStep, WorkflowVersion } from '@/api/types'
import { addonFields, COLUMN, connect, duplicate, edit, newNode, NODE_LABEL, remove, ROW, stepName, tidy, triggerSample, ways } from '@/workflows/graph'
import { PUBLISH_WORDS, publishState } from '@/workflows/publish'
import { testMessage } from '@/workflows/graph'
import { FormDialog } from '@/ui/shared/FormDialog'
import { DEFAULT_AGENT, NODE_ICON } from '@/ui/workflows/node-look'
import { explain, useWorkflow, useWorkflowRuns } from '@/ui/workflows/use-workflow'
import { WorkflowCanvas } from '@/ui/workflows/WorkflowCanvas'
import { WorkflowSteps } from '@/ui/workflows/WorkflowSteps'
import { stepGroups } from '@/workflows/step-list'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { WorkflowRuns } from '@/ui/workflows/WorkflowRuns'
import { StepDialog } from '@/ui/workflows/StepDialog'
import { testStep } from '@/workflows/test-run'

const ADDABLE: WorkflowNodeKind[] = ['trigger', 'prompt', 'agent', 'llm', 'code', 'http', 'app', 'tool', 'set', 'condition', 'switch', 'wait', 'approval', 'output', 'note']
const SAVE_WORDS = { saved: 'Saved', saving: 'Saving…', error: 'Not saved', conflict: 'Not saved' }
const NARROW = '@media (max-width: 800px)'

const styles = stylex.create({
  look: { flexShrink: 0 },
  page: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
  body: { display: 'flex', flexDirection: { default: 'row', [NARROW]: 'column' }, flexGrow: 1, minHeight: 0 },
  canvas: { flexGrow: 1, minWidth: 0, minHeight: { default: 0, [NARROW]: 320 } },
  side: {
    width: { default: 320, [NARROW]: 'auto' },
    maxHeight: { default: 'none', [NARROW]: '45%' },
    flexShrink: 0,
    overflowY: 'auto',
    padding: 16,
    // Room for the Ask Agentry button under the last row.
    paddingBlockEnd: 72,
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
  const [addons, setAddons] = useState<Addon[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [showRuns, setShowRuns] = useState(false)
  // A canvas is hard to use on a small screen, so the steps are a list there; the canvas stays one tap away.
  const isNarrow = useMediaQuery('(max-width: 800px)')
  const [look, setLook] = useStoredChoice<'steps' | 'canvas'>('workflow-look', 'steps', ['steps', 'canvas'])
  const isList = isNarrow && look === 'steps'
  // What the last Run ran: on a phone its result stays on the steps until they are edited.
  const [ranGraph, setRanGraph] = useState<WorkflowGraph | null>(null)
  const [clearKey, setClearKey] = useState(0)
  /** The last run of each step on its own, by node id. */
  const [solos, setSolos] = useState<Record<string, WorkflowStep>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [testing, setTesting] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const [versions, setVersions] = useState<WorkflowVersion[] | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { api.listAgents().then((page) => setAgents(page.data)).catch(() => {}) }, [])
  // Without the add-ons the other steps still work.
  useEffect(() => { api.listAddons().then((page) => setAddons(page.data)).catch(() => {}) }, [])

  // A step run on its own has no run to poll, so it is read until it ends.
  const ranSteps = useMemo(
    () => new Map<string, WorkflowStep>((runs.detail?.steps ?? []).map((step) => [step.node_id, step])),
    [runs.detail],
  )
  /** The step picked in the run's picture. */
  const [focus, setFocus] = useState<{ nodeId: string } | null>(null)
  const { act } = runs
  const decide = useCallback((step: WorkflowStep, approved: boolean) => {
    if (step.run_id === null) return
    void act(() => api.decideWorkflowStep(id, step.run_id!, step.id, approved), approved ? 'Could not approve.' : 'Could not decline.')
  }, [act, id])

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
  const state = publishState(detail.workflow)
  const publish = (published: boolean) => void editor.flush().then((ok) => ok ? api.publishWorkflow(id, published).then(editor.adopt) : undefined).catch(fail(published ? 'Could not publish.' : 'Could not unpublish.'))
  const running = runs.active
  const watched = showRuns || runs.active || (isNarrow && ranGraph === graph) ? runs.detail?.run ?? null : null

  const add = (kind: WorkflowNodeKind, from?: { addon: Addon; step: AddonNode }) => {
    // Right of the selected step, else right of everything, on the first free row. In the list it goes under the last one.
    const before = node ?? (isList ? stepGroups(graph).at(-1)?.at(-1)?.node ?? null : null)
    const x = before ? before.at.x + COLUMN : graph.nodes.length === 0 ? 0 : Math.max(...graph.nodes.map((n) => n.at.x)) + COLUMN
    let y = before?.at.y ?? 0
    while (graph.nodes.some((n) => Math.abs(n.at.x - x) < COLUMN - 40 && Math.abs(n.at.y - y) < ROW - 20)) y += ROW
    const made = newNode(kind, { x, y }, { agentId: DEFAULT_AGENT })
    if (from) made.fields = addonFields(from.addon, from.step)
    if (kind !== 'note') made.fields.stepName = stepName(graph, kind, from?.step.title)
    const next = { ...graph, nodes: [...graph.nodes, made] }
    // Added from a step, it follows that step (which way out of several is the owner's choice).
    change({ graph: before && ways(before).length === 1 ? connect(next, before.id, made.id) : next })
  }

  // The panel beside the canvas holds one thing, so showing the runs lets go of the selected step.
  const openRuns = () => {
    setShowRuns(true)
    setSelected(null)
    setClearKey((key) => key + 1)
  }

  const toggleRuns = () => { if (showRuns) setShowRuns(false); else openRuns() }

  const run = (input?: string) => void (async () => {
    setError(null)
    // The run takes the saved graph, so what is on screen goes first.
    if (!await editor.flush()) return
    try {
      const started = await api.startWorkflowRun(id, crypto.randomUUID(), input)
      runs.choose(started.id)
      setRanGraph(graph)
      // On a phone the steps themselves show the run; the panel would cover half of them.
      if (!isNarrow) openRuns()
    } catch (e) {
      setError(explain(e, 'Could not start the run.'))
    }
  })()

  // The newest result of each step, whether it came from a run or a test.
  const latest = new Map<string, WorkflowStep>((runs.detail?.steps ?? []).map((step) => [step.node_id, step]))
  for (const [nodeId, step] of Object.entries(solos)) {
    const fromRun = latest.get(nodeId)
    if (!fromRun || (step.started_at ?? 0) >= (fromRun.started_at ?? 0)) latest.set(nodeId, step)
  }

  const runStep = (nodeId: string, sample?: string) => void (async () => {
    if (testing !== null || !await editor.flush()) return
    setError(null)
    setTesting(nodeId)
    // A trigger's own test data is what the person chose, so it wins over what the last run began with.
    const have = new Map([
      ...[...latest].filter(([, step]) => step.status === 'done').map(([key, step]) => [key, step.output ?? ''] as const),
      ...graph.nodes.filter((n) => n.kind === 'trigger').map((n) => [n.id, triggerSample(n)] as const).filter(([, sample]) => sample !== ''),
    ])
    try {
      await testStep({
        graph, nodeId, have, ...(sample === undefined ? {} : { sample }),
        run: async (target, input, results) => {
          setTesting(target.id)
          let step = await api.runWorkflowNode(id, target.id, crypto.randomUUID(), input, results)
          while (alive.current) {
            const current = step
            setSolos((before) => ({ ...before, [target.id]: current }))
            if (step.status !== 'running') break
            await new Promise((done) => setTimeout(done, 1000))
            step = await api.getWorkflowStep(id, step.id)
          }
          return step
        },
      })
    } catch (e) {
      setError(explain(e, 'Could not run the step.'))
    } finally {
      setTesting(null)
    }
  })()

  const settingsFor = (chosen: WorkflowNode) => ({
    node: chosen,
    agents,
    addons,
    workflowId: id,
    nextDue: detail.triggers.find((t) => t.node_id === chosen.id)?.next_due_at ?? null,
    hookUrl: detail.triggers.find((t) => t.node_id === chosen.id)?.hook_url,
    onNewHook: () => void editor.flush().then(async (ok) => { if (ok) editor.setTriggers((await api.resetWorkflowHook(id, chosen.id)).triggers) }).catch(fail('Could not make a new address.')),
    onChange: (next: WorkflowNode, key: string) => change({ graph: edit(graph, next) }, key),
  })
  const opened = graph.nodes.find((n) => n.id === open) ?? null

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || typing(event.target)) return
    event.preventDefault()
    if (event.shiftKey) editor.redo()
    else editor.undo()
  }

  // The toolbar's parts: one row on a wide screen, two short ones on a phone.
  const addStep = (
        <DropdownMenu
      hasChevron={!isNarrow}
          menuMaxHeight={640}
          button={{ label: 'Add step', size: 'sm', variant: 'secondary', isIconOnly: isNarrow, icon: <Icon icon={PlusIcon} size="sm" /> }}
          items={[
            ...ADDABLE.map((kind) => ({ label: NODE_LABEL[kind], icon: NODE_ICON[kind], onClick: () => add(kind) })),
            ...addons.filter((addon) => addon.enabled && addon.manifest.nodes.length > 0).map((addon) => ({
              type: 'section' as const,
              title: addon.manifest.name,
              items: addon.manifest.nodes.map((step) => ({ label: step.title, icon: NODE_ICON.addon, onClick: () => add('addon', { addon, step }) })),
            })),
          ]}
        />
  )
  const undo = <IconButton label="Undo" tooltip="Undo" variant="ghost" size="sm" isDisabled={!editor.canUndo} icon={<Icon icon={ArrowUturnLeftIcon} size="sm" />} onClick={editor.undo} />
  const status = <Text type="supporting" color="secondary" maxLines={1}>{SAVE_WORDS[editor.save.state]} · {paused ? 'Paused' : PUBLISH_WORDS[state]}</Text>
  const back = <IconButton label="All workflows" tooltip="All workflows" variant="ghost" size="sm" icon={<Icon icon={ArrowLeftIcon} size="sm" />} onClick={() => router.push('/workflows')} />
  const title = <TextInput label="Workflow name" isLabelHidden size="sm" value={doc.title} onChange={(title) => { if (title.trim() !== '') change({ title }, 'title') }} />
  const more = (
        <MoreMenu
          label="More options"
          size="sm"
          alignment="end"
          items={[
            ...(isNarrow ? [
              { label: 'Redo', isDisabled: !editor.canRedo, onClick: editor.redo },
              ...(isList ? [] : [{ label: 'Tidy layout', onClick: () => change({ graph: tidy(graph) }) }]),
            ] : []),
            ...(state === 'draft' && !paused ? [] : [{ label: 'Unpublish', onClick: () => publish(false) }]),
            { label: 'Versions', onClick: () => void api.listWorkflowVersions(id).then((page) => setVersions(page.data)).catch(fail('Could not load versions.')) },
            { type: 'divider' },
            { label: 'Delete', variant: 'destructive', onClick: () => setDeleting(true) },
          ]}
        />
  )
  const runOrStop = running
      ? <Button label="Stop" size="sm" variant="secondary" icon={<Icon icon={StopIcon} size="sm" />} onClick={() => void runs.act(() => api.cancelWorkflowRun(id, runs.detail!.run.id), 'Could not stop the run.')} />
      : <Button label="Run" size="sm" variant="secondary" icon={<Icon icon={PlayIcon} size="sm" />} isDisabled={paused || graph.nodes.length === 0} onClick={() => run(testMessage(graph))} />
  const publishButton = (state !== 'published' || paused) && <Button label={state === 'changed' ? 'Publish changes' : 'Publish'} isIconOnly={isNarrow} size="sm" variant="primary" icon={<Icon icon={RocketLaunchIcon} size="sm" />} isDisabled={graph.nodes.length === 0} onClick={() => publish(true)} />

  return (
    <div {...stylex.props(styles.page)} onKeyDown={onKeyDown}>
      <VStack gap={2} paddingInline={3} paddingBlock={2}>
        {isNarrow ? (
          <>
            <HStack gap={2} vAlign="center">{back}<StackItem size="fill">{title}</StackItem>{more}{runOrStop}{publishButton}</HStack>
            <HStack gap={2} vAlign="center">
              <SegmentedControl label="View" size="sm" xstyle={styles.look} value={look} onChange={(next) => { setLook(next === 'canvas' ? 'canvas' : 'steps') }}>
                <SegmentedControlItem value="steps" label="Steps" />
                <SegmentedControlItem value="canvas" label="Canvas" />
              </SegmentedControl>
              <StackItem size="fill">{status}</StackItem>
              {undo}
              <IconButton label="Runs" tooltip="Runs" variant="ghost" size="sm" icon={<Icon icon={ClockIcon} size="sm" />} onClick={toggleRuns} />
              {addStep}
            </HStack>
          </>
        ) : (
          <HStack gap={2} vAlign="center" wrap="wrap">
            {back}{title}{status}
            <StackItem size="fill" />
            {addStep}
            <IconButton label="Tidy layout" tooltip="Tidy layout" variant="ghost" size="sm" icon={<Icon icon={Squares2X2Icon} size="sm" />} onClick={() => change({ graph: tidy(graph) })} />
            {undo}
            <IconButton label="Redo" tooltip="Redo" variant="ghost" size="sm" isDisabled={!editor.canRedo} icon={<Icon icon={ArrowUturnRightIcon} size="sm" />} onClick={editor.redo} />
            <Button label="Runs" size="sm" variant="ghost" icon={<Icon icon={ClockIcon} size="sm" />} onClick={toggleRuns} />
            {more}{runOrStop}{publishButton}
          </HStack>
        )}
        {editor.save.state === 'conflict' && <Banner status="warning" title="This workflow was changed somewhere else. Your latest edits are not saved." endContent={<Button label="Reload" size="sm" onClick={() => void editor.load()} />} />}
        {editor.save.state === 'error' && <Banner status="error" title={editor.save.message ?? 'Could not save.'} />}
        {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      </VStack>
      <div {...stylex.props(styles.body)}>
        <div {...stylex.props(styles.canvas)}>
          {isList ? <WorkflowSteps graph={graph} agents={agents} steps={ranSteps} run={watched} focus={focus} onOpen={setOpen} onDecide={decide} /> : <WorkflowCanvas graph={graph} agents={agents} steps={ranSteps} run={watched} focus={focus} onDecide={decide} clearKey={clearKey} onChange={(next) => change({ graph: next })} onSelect={setSelected} onOpen={setOpen} isLocked={opened !== null} />}
        </div>
        {showRuns && (
          <div {...stylex.props(styles.side)}>
            <WorkflowRuns workflowId={id} graph={graph} state={runs} onDecide={decide} onFocus={(nodeId) => { setFocus({ nodeId }) }} />
          </div>
        )}
      </div>
      {opened !== null && (
        <StepDialog
          key={opened.id}
          graph={graph}
          settings={settingsFor(opened)}
          steps={latest}
          testing={testing}
          onRun={(sample) => runStep(opened.id, sample)}
          onDuplicate={() => { const copy = duplicate(graph, opened.id); change({ graph: copy.graph }); setOpen(copy.id) }}
          onDelete={() => { change({ graph: remove(graph, [opened.id], []) }); setSelected(null); setOpen(null) }}
          onClose={() => setOpen(null)}
        />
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
