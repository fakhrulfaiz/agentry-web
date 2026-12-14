'use client'

/** The fields of the selected step. Every change goes straight into the document (autosaved, undoable). */
import { Button } from '@astryxdesign/core/Button'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { TimeInput } from '@astryxdesign/core/TimeInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { OAIAgent, WorkflowNode, WorkflowSchedule, WorkflowStep } from '@/api/types'
import { NODE_LABEL, OPERATORS } from '@/workflows/graph'
import { agentName, DEFAULT_AGENT, STATUS } from '@/ui/workflows/node-look'

type Value = string | number | boolean
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const two = (n: number) => String(n).padStart(2, '0')
/** Epoch seconds as the local `YYYY-MM-DDTHH:MM` the date-time field takes. */
const localIso = (seconds: number) => {
  const d = new Date(seconds * 1000)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`
}

function ScheduleFields({ schedule, onChange }: { schedule: WorkflowSchedule; onChange(next: WorkflowSchedule): void }) {
  return (
    <>
      <Selector
        label="Repeats"
        value={schedule.kind}
        onChange={(kind) => onChange(kind === 'every' ? { kind: 'every', minutes: 60 } : kind === 'at' ? { kind: 'at', at: Math.floor(Date.now() / 1000) + 3600 } : { kind: 'daily', hour: 9, minute: 0, tz: zone() })}
        options={[{ value: 'every', label: 'Every few minutes' }, { value: 'daily', label: 'Daily' }, { value: 'at', label: 'Once' }]}
      />
      {schedule.kind === 'every' && <NumberInput label="Minutes between runs" value={schedule.minutes} min={1} onChange={(n) => { if (n !== null && Number.isInteger(n) && n >= 1) onChange({ kind: 'every', minutes: n }) }} />}
      {schedule.kind === 'daily' && (
        <TimeInput
          label={`Time (${schedule.tz ?? 'UTC'})`}
          value={`${two(schedule.hour)}:${two(schedule.minute)}` as never}
          onChange={(value) => { const [hour, minute] = String(value ?? '').split(':').map(Number); if (value) onChange({ ...schedule, hour: hour!, minute: minute! }) }}
        />
      )}
      {schedule.kind === 'at' && (
        <DateTimeInput
          label="At"
          value={localIso(schedule.at) as never}
          onChange={(value) => { if (value) onChange({ kind: 'at', at: Math.floor(new Date(value).getTime() / 1000) }) }}
        />
      )}
    </>
  )
}

/** A list loaded once for a select; empty until it arrives or when it fails. */
function useOptions(load: () => Promise<Array<{ value: string; label: string }>>, key: string) {
  const [options, setOptions] = useState<Array<{ value: string; label: string }>>([])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { let live = true; load().then((list) => { if (live) setOptions(list) }, () => {}); return () => { live = false } }, [key])
  return options
}

/** The chosen value stays listed even when the list no longer has it. */
const withChosen = (options: Array<{ value: string; label: string }>, value: string, label: string) =>
  value === '' || options.some((o) => o.value === value) ? options : [...options, { value, label }]

function WebhookFields({ url, onNew }: { url: string | undefined; onNew(): void }) {
  const [asking, setAsking] = useState(false)
  if (url === undefined) return <Text type="supporting" color="secondary">The address appears once saved.</Text>
  return (
    <>
      <HStack gap={1} vAlign="end">
        <TextInput label="Address (send a POST)" value={url} onChange={() => {}} />
        <CopyButton text={url} label="Copy address" />
      </HStack>
      <Text type="supporting" color="secondary">Anyone with this address can start the workflow.</Text>
      <HStack><Button label="New address" size="sm" variant="secondary" onClick={() => setAsking(true)} /></HStack>
      <FormDialog isOpen={asking} onClose={() => setAsking(false)} title="Make a new address?" note="The old address stops working." action={{ label: 'New address', variant: 'destructive', onClick: () => { setAsking(false); onNew() } }}>
        {null}
      </FormDialog>
    </>
  )
}

function MessageFields({ match, channel, set }: { match: string; channel: string; set(name: string, value: string): void }) {
  const channels = useOptions(async () => (await api.channelCatalog()).data.filter((c) => c.configured && c.can_receive_messages).map((c) => ({ value: c.id, label: c.name })), 'channels')
  return (
    <>
      <TextInput label="Message starts with" value={match} placeholder="deploy" onChange={(v) => set('match', v)} />
      <Selector label="Channel" value={channel === '' ? 'any' : channel} onChange={(v) => set('channel', v === 'any' || v === null ? '' : v)} options={[{ value: 'any', label: 'Any paired channel' }, ...withChosen(channels, channel, channel)]} />
    </>
  )
}

function FollowFields({ workflowId, followed, on, set }: { workflowId: string; followed: string; on: string; set(name: string, value: string): void }) {
  const workflows = useOptions(async () => (await api.listWorkflows()).data.filter((w) => w.id !== workflowId).map((w) => ({ value: w.id, label: w.title })), workflowId)
  return (
    <>
      <Selector label="Workflow" value={followed} placeholder="Choose a workflow" onChange={(v) => set('workflowId', v ?? '')} options={withChosen(workflows, followed, 'Missing workflow')} />
      <Selector label="When it" value={on} onChange={(v) => set('on', v ?? 'done')} options={[{ value: 'done', label: 'finishes' }, { value: 'failed', label: 'fails' }, { value: 'any', label: 'finishes or fails' }]} />
    </>
  )
}

function CodeFields({ node, set }: { node: WorkflowNode; set(name: string, value: string): void }) {
  const sandboxId = String(node.fields.sandboxId ?? '')
  const sandboxes = useOptions(async () => (await api.listSandboxEnvironments()).data.filter((e) => e.provider === 'sandbox').map((e) => ({ value: e.id, label: e.name ?? e.id })), 'sandboxes')
  return (
    <>
      <Selector label="Language" value={String(node.fields.language ?? 'python')} onChange={(v) => set('language', v ?? 'python')} options={[{ value: 'python', label: 'Python' }, { value: 'javascript', label: 'JavaScript' }]} />
      <Selector label="Sandbox" value={sandboxId} placeholder="Choose a sandbox" onChange={(v) => set('sandboxId', v ?? '')} options={withChosen(sandboxes, sandboxId, 'Missing sandbox')} />
      <TextArea label="Code" description="Input is on stdin; steps.json holds earlier results. Printed text is the output." rows={10} value={String(node.fields.code ?? '')} onChange={(v) => set('code', v)} />
    </>
  )
}

const REFERENCES = '{{input}} or {{Step name}} puts in a result.'

export function WorkflowInspector({ node, workflowId, agents, nextDue, hookUrl, solo, onChange, onDelete, onRunStep, onNewHook }: {
  node: WorkflowNode
  workflowId: string
  agents: readonly OAIAgent[]
  nextDue: number | null
  hookUrl: string | undefined
  onNewHook(): void
  /** The last run of this step on its own. */
  solo: WorkflowStep | null
  /** `key` names the field, so typing in it is one undo step. */
  onChange(node: WorkflowNode, key: string): void
  onDelete(): void
  onRunStep(): void
}) {
  const text = (name: string) => String(node.fields[name] ?? '')
  const set = (name: string, value: Value) => onChange({ ...node, fields: { ...node.fields, [name]: value } }, `${node.id}.${name}`)
  const area = (name: string, label: string, rows = 4, description?: string) => <TextArea label={label} {...(description === undefined ? {} : { description })} rows={rows} value={text(name)} onChange={(v) => set(name, v)} />
  const agentOptions = [
    { value: DEFAULT_AGENT, label: 'Agentry' },
    ...agents.filter((a) => a.id !== DEFAULT_AGENT).map((a) => ({ value: a.id, label: a.name ?? a.id })),
  ]
  // A follow trigger needs a workflow to follow, so it is offered only when there is one.
  const [otherWorkflow, setOtherWorkflow] = useState('')
  useEffect(() => {
    if (node.kind !== 'trigger') return
    api.listWorkflows().then((page) => setOtherWorkflow(page.data.find((w) => w.id !== workflowId)?.id ?? ''), () => {})
  }, [node.kind, workflowId])
  if (!agentOptions.some((o) => o.value === text('agentId')) && node.kind === 'agent') agentOptions.push({ value: text('agentId'), label: agentName(agents, text('agentId')) })

  return (
    <VStack gap={3}>
      <Heading level={2}>{NODE_LABEL[node.kind]}</Heading>
      <TextInput label="Name" value={text('stepName')} placeholder={NODE_LABEL[node.kind]} onChange={(v) => set('stepName', v)} />

      {node.kind === 'trigger' && (
        <>
          <Selector
            label="Starts"
            value={text('triggerType')}
            onChange={(type) => {
              const { schedule: _old, ...rest } = node
              // The API refuses a message or follow trigger that is half filled in.
              const needed: Record<string, string> = type === 'message' ? { match: String(node.fields.match ?? '') || 'run', channel: String(node.fields.channel ?? '') } : type === 'workflow' ? { on: String(node.fields.on ?? '') || 'done', workflowId: String(node.fields.workflowId ?? '') || otherWorkflow } : {}
              if (type === 'workflow' && otherWorkflow === '') return
              onChange({ ...rest, fields: { ...node.fields, ...needed, triggerType: type ?? 'manual' }, ...(type === 'schedule' ? { schedule: { kind: 'daily' as const, hour: 9, minute: 0, tz: zone() } } : {}) }, `${node.id}.triggerType`)
            }}
            options={[
              { value: 'manual', label: 'When you press Run' }, { value: 'schedule', label: 'On a schedule' }, { value: 'webhook', label: 'When its address is called' },
              { value: 'message', label: 'On a channel message' }, ...(otherWorkflow === '' && text('triggerType') !== 'workflow' ? [] : [{ value: 'workflow', label: 'After another workflow' }]),
            ]}
          />
          {node.schedule && <ScheduleFields schedule={node.schedule} onChange={(schedule) => onChange({ ...node, schedule }, `${node.id}.schedule`)} />}
          {nextDue !== null && <Text type="supporting" color="secondary">Next run {new Date(nextDue * 1000).toLocaleString()}</Text>}
          {text('triggerType') === 'webhook' && <WebhookFields url={hookUrl} onNew={onNewHook} />}
          {text('triggerType') === 'message' && <MessageFields match={text('match')} channel={text('channel')} set={set} />}
          {text('triggerType') === 'workflow' && <FollowFields workflowId={workflowId} followed={text('workflowId')} on={text('on')} set={set} />}
        </>
      )}
      {node.kind === 'prompt' && area('text', 'Text', 4, REFERENCES)}
      {node.kind === 'agent' && (
        <>
          <Selector label="Agent" value={text('agentId')} onChange={(v) => set('agentId', v ?? DEFAULT_AGENT)} options={agentOptions} />
          {area('prompt', 'Instructions', 4, REFERENCES)}
        </>
      )}
      {node.kind === 'llm' && (
        <>
          {area('prompt', 'Prompt', 4, REFERENCES)}
          {area('system', 'System prompt', 2)}
          <TextInput label="Model" value={text('model')} placeholder="Default model" onChange={(v) => set('model', v)} />
        </>
      )}
      {node.kind === 'code' && <CodeFields node={node} set={set} />}
      {node.kind === 'http' && (
        <>
          <Selector label="Method" value={text('method')} onChange={(v) => set('method', v ?? 'GET')} options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m }))} />
          <TextInput label="Address" value={text('url')} placeholder="https://api.example.com/items" onChange={(v) => set('url', v)} />
          {area('headers', 'Headers', 3, 'One “Name: value” per line. {{secret:NAME}} uses a Vault value.')}
          {text('method') !== 'GET' && area('body', 'Body', 4, REFERENCES)}
        </>
      )}
      {node.kind === 'condition' && (
        <>
          <TextInput label="JSON field" value={text('path')} placeholder="The whole input" onChange={(v) => set('path', v)} />
          <Selector label="The input" value={text('operator')} onChange={(v) => set('operator', v ?? 'contains')} options={OPERATORS} />
          {!['empty', 'not_empty'].includes(text('operator')) && <TextInput label={text('operator') === 'length_gt' ? 'Characters' : 'Value'} value={text('value')} onChange={(v) => set('value', v)} />}
        </>
      )}
      {node.kind === 'approval' && area('message', 'Question', 2)}
      {node.kind === 'output' && (
        <>
          <TextInput label="Title" value={text('title')} placeholder="Workflow name" onChange={(v) => set('title', v)} />
          {area('message', 'Message (empty sends the input)', 3)}
        </>
      )}
      {(node.kind === 'note' || node.kind === 'text' || node.kind === 'shape') && area('text', 'Text')}

      <HStack gap={2} wrap="wrap">
        {['agent', 'llm', 'code', 'http', 'condition', 'output'].includes(node.kind) && <Button label="Run this step" size="sm" variant="secondary" onClick={onRunStep} isLoading={solo?.status === 'running'} />}
        <Button label="Delete step" size="sm" variant="ghost" onClick={onDelete} />
      </HStack>
      {solo && solo.status !== 'running' && (
        <VStack gap={1}>
          <Text type="supporting" color="secondary">{STATUS[solo.status].words}{solo.branch ? `: ${solo.branch}` : ''}</Text>
          <Text type="supporting">{solo.error ?? solo.output}</Text>
        </VStack>
      )}
    </VStack>
  )
}
