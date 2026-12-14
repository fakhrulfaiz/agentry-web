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

export function WorkflowInspector({ node, agents, nextDue, solo, onChange, onDelete, onRunStep }: {
  node: WorkflowNode
  agents: readonly OAIAgent[]
  nextDue: number | null
  /** The last run of this step on its own. */
  solo: WorkflowStep | null
  /** `key` names the field, so typing in it is one undo step. */
  onChange(node: WorkflowNode, key: string): void
  onDelete(): void
  onRunStep(): void
}) {
  const text = (name: string) => String(node.fields[name] ?? '')
  const set = (name: string, value: Value) => onChange({ ...node, fields: { ...node.fields, [name]: value } }, `${node.id}.${name}`)
  const area = (name: string, label: string, rows = 4) => <TextArea label={label} rows={rows} value={text(name)} onChange={(v) => set(name, v)} />
  const agentOptions = [
    { value: DEFAULT_AGENT, label: 'Agentry' },
    ...agents.filter((a) => a.id !== DEFAULT_AGENT).map((a) => ({ value: a.id, label: a.name ?? a.id })),
  ]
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
              onChange({ ...rest, fields: { ...node.fields, triggerType: type ?? 'manual' }, ...(type === 'schedule' ? { schedule: { kind: 'daily' as const, hour: 9, minute: 0, tz: zone() } } : {}) }, `${node.id}.triggerType`)
            }}
            options={[{ value: 'manual', label: 'When you press Run' }, { value: 'schedule', label: 'On a schedule' }]}
          />
          {node.schedule && <ScheduleFields schedule={node.schedule} onChange={(schedule) => onChange({ ...node, schedule }, `${node.id}.schedule`)} />}
          {nextDue !== null && <Text type="supporting" color="secondary">Next run {new Date(nextDue * 1000).toLocaleString()}</Text>}
        </>
      )}
      {node.kind === 'prompt' && area('text', 'Text')}
      {node.kind === 'agent' && (
        <>
          <Selector label="Agent" value={text('agentId')} onChange={(v) => set('agentId', v ?? DEFAULT_AGENT)} options={agentOptions} />
          {area('prompt', 'Instructions')}
        </>
      )}
      {node.kind === 'llm' && (
        <>
          {area('prompt', 'Prompt')}
          {area('system', 'System prompt', 2)}
          <TextInput label="Model" value={text('model')} placeholder="Default model" onChange={(v) => set('model', v)} />
        </>
      )}
      {node.kind === 'condition' && (
        <>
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
        {['agent', 'llm', 'condition', 'output'].includes(node.kind) && <Button label="Run this step" size="sm" variant="secondary" onClick={onRunStep} isLoading={solo?.status === 'running'} />}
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
