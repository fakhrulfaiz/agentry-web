'use client'

/** The settings of one step. Every change goes straight into the document (autosaved, undoable). */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import { FileInput } from '@astryxdesign/core/FileInput'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { HStack } from '@astryxdesign/core/HStack'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { TimeInput } from '@astryxdesign/core/TimeInput'
import { VStack } from '@astryxdesign/core/VStack'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState } from 'react'
import { connectedAppsMemo } from '@/agents/form-data'
import { api } from '@/api/client'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FormDialog } from '@/ui/shared/FormDialog'
import { TemplateField } from '@/ui/shared/TemplateField'
import { fieldsOf } from '@/plugins/tool-schema'
import type { Addon, AddonField, McpServer, OAIAgent, WorkflowAppAction, WorkflowNode, WorkflowSchedule } from '@/api/types'
import { canFail, nodeMode, NODE_LABEL, OPERATORS, testFiles, waysText, type ModelMode } from '@/workflows/graph'
import { ModelField } from '@/ui/workflows/ModelField'
import { explain } from '@/ui/workflows/use-workflow'
import { agentName, DEFAULT_AGENT } from '@/ui/workflows/node-look'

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

type SetFields = (patch: Record<string, Value | undefined>, key: string) => void

/** One field of an add-on's step, drawn from what the add-on says about it. */
function AddonFieldInput({ field, value, onChange }: { field: AddonField; value: Value | undefined; onChange(value: Value | undefined): void }) {
  const label = field.required ? `${field.label} *` : field.label
  const words = String(value ?? '')
  const said = { ...(field.placeholder === undefined ? {} : { placeholder: field.placeholder }), ...(field.help === undefined ? {} : { description: field.help }) }
  if (field.type === 'yes_no') return <Switch label={label} value={value === true || value === 'true'} onChange={onChange} />
  if (field.type === 'number') return <NumberInput label={label} value={value === undefined || value === '' ? null : Number(value)} {...said} onChange={(n) => onChange(n ?? undefined)} />
  if (field.type === 'choice') return <Selector label={label} value={words} placeholder="Choose" onChange={(v) => onChange(v ?? undefined)} options={withChosen(field.choices ?? [], words, words)} />
  return <TemplateField label={label} rows={field.type === 'long_text' ? 6 : 1} value={words} {...(field.type === 'file' ? { placeholder: 'Pick a file from Input' } : {})} {...said} onChange={(v) => onChange(v === '' ? undefined : v)} />
}

function AddonFields({ node, addons, put }: { node: WorkflowNode; addons: readonly Addon[]; put: SetFields }) {
  const addon = addons.find((one) => one.id === node.fields.addon)
  const step = addon?.manifest.nodes.find((one) => one.name === node.fields.node)
  const ways = step === undefined || step.ways === undefined ? undefined : waysText(step)
  // The add-on may name its ways out differently now; the wires follow.
  useEffect(() => {
    if (ways !== undefined && ways !== node.fields.ways) put({ ways }, 'ways')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ways])
  if (addon === undefined || step === undefined) return <Banner status="warning" title={addon === undefined ? 'Its add-on is not there.' : `${addon.manifest.name} does not have this step.`} endContent={<Button label="Add-ons" size="sm" href="/plugins?tab=addons" />} />
  return (
    <>
      {!addon.enabled && <Banner status="warning" title={`${addon.manifest.name} is switched off.`} endContent={<Button label="Add-ons" size="sm" href="/plugins?tab=addons" />} />}
      {addon.enabled && addon.last_check.error !== null && <Banner status="warning" title={addon.last_check.error} />}
      {step.fields.map((field) => <AddonFieldInput key={field.name} field={field} value={node.fields[`with.${field.name}`]} onChange={(value) => put({ [`with.${field.name}`]: value }, `with.${field.name}`)} />)}
    </>
  )
}

function ToolFields({ node, put }: { node: WorkflowNode; put: SetFields }) {
  const [servers, setServers] = useState<McpServer[]>([])
  useEffect(() => { let live = true; api.listMcpServers().then((list) => { if (live) setServers(list.data) }, () => {}); return () => { live = false } }, [])
  const serverId = String(node.fields.server ?? '')
  const name = String(node.fields.tool ?? '')
  const server = servers.find((one) => one.id === serverId)
  const tools = (server?.tools ?? []).filter((tool) => server!.allowed_tools === null || server!.allowed_tools.includes(tool.name))
  const inputsOf = (tool: (typeof tools)[number] | undefined): WorkflowAppAction | undefined =>
    tool && { slug: tool.name, description: tool.description ?? '', inputs: fieldsOf(tool.parameters ?? {}).map((field) => ({ name: field.name, required: field.required, type: { text: 'string', choice: 'string', number: 'number', boolean: 'boolean', list: 'array', json: 'object' }[field.kind] })) }
  const chosen = inputsOf(tools.find((tool) => tool.name === name))
  return (
    <>
      <Selector label="Server" value={serverId} placeholder="Choose a server" onChange={(v) => put({ server: v ?? '', tool: '', args: '{}' }, 'server')} options={withChosen(servers.filter((one) => one.off !== true).map((one) => ({ value: one.id, label: one.server_label })), serverId, server?.server_label ?? 'Missing server')} />
      {serverId === '' && <HStack><Button label="MCP servers" size="sm" variant="ghost" href="/plugins?tab=mcp" /></HStack>}
      {server !== undefined && server.tools === null && <Banner status="warning" title="Its tools are not known yet." endContent={<Button label="Load tools" size="sm" onClick={() => void api.testMcpServerById(server.id).then((result) => setServers((before) => before.map((one) => (one.id === server.id ? result.server : one))), () => {})} />} />}
      {(tools.length > 0 || name !== '') && (
        <Selector
          label="Tool"
          value={name}
          placeholder="Choose a tool"
          hasSearch
          onChange={(v) => {
            const inputs = inputsOf(tools.find((tool) => tool.name === v))?.inputs ?? []
            put({ tool: v ?? '', args: JSON.stringify(Object.fromEntries(inputs.filter((input) => input.required).map((input) => [input.name, ''])), null, 2) }, 'tool')
          }}
          options={withChosen(tools.map((tool) => ({ value: tool.name, label: tool.name })), name, name)}
        />
      )}
      {chosen && <Text type="supporting" color="secondary" maxLines={4}>{chosen.description}</Text>}
      {name !== '' && <ArgumentRows args={String(node.fields.args ?? '')} action={chosen} onChange={(v) => put({ args: v }, 'args')} />}
    </>
  )
}

/** Files a test run starts with. They are uploaded at once and kept with the workflow. */
function TestFiles({ node, workflowId, put }: { node: WorkflowNode; workflowId: string; put: SetFields }) {
  const files = testFiles(node)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const save = (next: typeof files) => put({ testFiles: next.length === 0 ? undefined : JSON.stringify(next) }, 'testFiles')
  const add = async (chosen: File[]) => {
    if (chosen.length === 0) return
    setBusy(true)
    setProblem(null)
    try {
      const uploads = await Promise.all(chosen.map((file) => api.uploadFile(file, () => {})))
      save([...files, ...(await api.addWorkflowFiles(workflowId, uploads.map((file) => file.id))).data].slice(0, MAX_TEST_FILES))
    } catch (e) {
      setProblem(explain(e, 'Could not add the files.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <FileInput label="Test files" isMultiple maxFiles={MAX_TEST_FILES} value={[]} isLoading={busy} onChange={(chosen) => void add(chosen === null ? [] : Array.isArray(chosen) ? chosen : [chosen])} {...(problem === null ? {} : { status: { type: 'error' as const, message: problem } })} />
      {files.map((file) => (
        <HStack key={file.file} gap={1} vAlign="center">
          <StackItem size="fill"><Text maxLines={1}>{file.name}</Text></StackItem>
          <IconButton label={`Remove ${file.name}`} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => save(files.filter((one) => one.file !== file.file))} />
        </HStack>
      ))}
    </>
  )
}
const MAX_TEST_FILES = 20

function AppFields({ node, put }: { node: WorkflowNode; put: SetFields }) {
  const app = String(node.fields.app ?? '')
  const tool = String(node.fields.tool ?? '')
  const apps = useOptions(async () => ((await connectedAppsMemo.get()) ?? []).map((slug) => ({ value: slug, label: slug })), 'apps')
  const [query, setQuery] = useState('')
  const [actions, setActions] = useState<WorkflowAppAction[]>([])
  const [finding, setFinding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const find = () => {
    setFinding(true)
    setProblem(null)
    api.searchWorkflowActions(app, query).then((page) => setActions(page.data), (e: unknown) => setProblem(explain(e, 'Could not search the actions.'))).finally(() => setFinding(false))
  }
  const chosen = actions.find((action) => action.slug === tool)
  return (
    <>
      <Selector label="App" value={app} placeholder="Choose a connected app" onChange={(v) => { setActions([]); put({ app: v ?? '', tool: '', args: '{}' }, 'app') }} options={withChosen(apps, app, app)} />
      <HStack><Button label="Connect apps" size="sm" variant="ghost" href="/settings/connectors" /></HStack>
      {app !== '' && (
        <HStack gap={2} vAlign="end">
          <TextInput label="Find an action" value={query} placeholder="send an email" onChange={setQuery} />
          <Button label="Search" size="sm" variant="secondary" isLoading={finding} isDisabled={query.trim() === ''} onClick={find} />
        </HStack>
      )}
      {problem !== null && <Text type="supporting" color="secondary">{problem}</Text>}
      {(actions.length > 0 || tool !== '') && (
        <Selector
          label="Action"
          value={tool}
          placeholder="Choose an action"
          onChange={(slug) => {
            const action = actions.find((a) => a.slug === slug)
            if (!action) return
            put({ tool: action.slug, args: JSON.stringify(Object.fromEntries(action.inputs.filter((input) => input.required).map((input) => [input.name, ''])), null, 2) }, 'tool')
          }}
          options={withChosen(actions.map((a) => ({ value: a.slug, label: a.slug })), tool, tool)}
        />
      )}
      {chosen && <Text type="supporting" color="secondary">{chosen.description}</Text>}
      {tool !== '' && <ArgumentRows args={String(node.fields.args ?? '')} action={chosen} onChange={(v) => put({ args: v }, 'args')} />}
    </>
  )
}

const parseArgs = (text: string): Record<string, unknown> | null => {
  try {
    const value = JSON.parse(text || '{}') as unknown
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** An app action’s arguments, one field each. */
function ArgumentRows({ args, action, onChange }: { args: string; action: WorkflowAppAction | undefined; onChange(args: string): void }) {
  const values = parseArgs(args)
  if (values === null) return <TemplateField label="Arguments (JSON)" rows={6} value={args} onChange={onChange} />
  const typeFor = (name: string) => action?.inputs.find((input) => input.name === name)?.type
  const write = (next: Record<string, unknown>) => onChange(JSON.stringify(next, null, 2))
  const set = (name: string, text: string) => {
    let value: unknown = text
    // Text stays text where the action wants text; a list, number or yes/no is read as one.
    const known = typeFor(name)
    if (!text.includes('{{') && (known === undefined ? typeof values[name] !== 'string' : known !== 'string')) {
      try { value = JSON.parse(text) as unknown } catch { value = text }
    }
    write({ ...values, [name]: value })
  }
  const unused = (action?.inputs ?? []).filter((input) => !Object.hasOwn(values, input.name))
  return (
    <VStack gap={3}>
      {Object.entries(values).map(([name, value]) => (
        <HStack key={name} gap={1} vAlign="end">
          <StackItem size="fill">
            <TemplateField label={`${name}${typeFor(name) ? ` (${typeFor(name)})` : ''}`} value={typeof value === 'string' ? value : JSON.stringify(value)} onChange={(text) => set(name, text)} />
          </StackItem>
          <IconButton label={`Remove ${name}`} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => { const { [name]: _gone, ...rest } = values; write(rest) }} />
        </HStack>
      ))}
      {unused.length > 0 && <Selector label="Add an argument" value="" placeholder="Choose" onChange={(name) => { if (name) write({ ...values, [name]: '' }) }} options={unused.map((input) => ({ value: input.name, label: `${input.name} (${input.type})${input.required ? ' *' : ''}` }))} />}
    </VStack>
  )
}

type Pair = [name: string, value: string]
const readPairs = (text: string): Pair[] =>
  text.split('\n').filter((line) => line.trim() !== '').map((line) => {
    const colon = line.indexOf(':')
    return colon < 0 ? [line, ''] : [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  })
const writePairs = (pairs: Pair[]): string => pairs.map(([name, value]) => `${name}: ${value}`).join('\n')

/** “name: value” lines as rows, so nothing has to be typed in the right shape. */
function PairRows({ label, text, onChange, addLabel }: { label: string; text: string; onChange(text: string): void; addLabel: string }) {
  const [pairs, setPairs] = useState(() => readPairs(text))
  const written = useRef(text)
  // An undo or restore replaces the rows; typing does not, so a half-made row stays.
  if (text !== written.current) {
    written.current = text
    setPairs(readPairs(text))
  }
  const update = (next: Pair[]) => {
    setPairs(next)
    written.current = writePairs(next)
    onChange(written.current)
  }
  return (
    <VStack gap={2}>
      <Text weight="medium">{label}</Text>
      {pairs.map(([name, value], index) => (
        <HStack key={index} gap={1} vAlign="start">
          <TextInput label={`${label} ${index + 1} name`} isLabelHidden placeholder="Name" width={140} value={name} onChange={(v) => update(pairs.map((p, i) => (i === index ? [v.replaceAll(':', ''), p[1]] : p)))} />
          <StackItem size="fill"><TemplateField label={`${name || label} value`} isLabelHidden placeholder="Value" value={value} onChange={(v) => update(pairs.map((p, i) => (i === index ? [p[0], v] : p)))} /></StackItem>
          <IconButton label={`Remove ${name || 'row'}`} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => update(pairs.filter((_, i) => i !== index))} />
        </HStack>
      ))}
      <HStack><Button label={addLabel} size="sm" variant="ghost" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => update([...pairs, ['', '']])} /></HStack>
    </VStack>
  )
}

const MODES = [{ value: 'generate', label: 'Generate' }, { value: 'decide', label: 'Decide' }, { value: 'structured', label: 'Structured' }]
const FIELD_TYPES = [{ value: 'string', label: 'Text' }, { value: 'number', label: 'Number' }, { value: 'boolean', label: 'Yes / no' }, { value: 'list', label: 'List' }]

/** The fields a structured step returns, as rows: name, type, what it holds. */
function FieldRows({ text, onChange }: { text: string; onChange(text: string): void }) {
  const [rows, setRows] = useState(() => readFieldRows(text))
  const written = useRef(text)
  if (text !== written.current) {
    written.current = text
    setRows(readFieldRows(text))
  }
  const update = (next: string[][]) => {
    setRows(next)
    written.current = next.map(([name = '', type = 'string', description = '']) => `${name}: ${type}: ${description}`).join('\n')
    onChange(written.current)
  }
  return (
    <VStack gap={2}>
      <Text weight="medium">Fields</Text>
      {rows.map(([name = '', type = 'string', description = ''], index) => (
        <HStack key={index} gap={1} vAlign="start">
          <TextInput label={`Field ${index + 1} name`} isLabelHidden placeholder="Name" width={130} value={name} onChange={(v) => update(rows.map((r, i) => (i === index ? [v.replaceAll(':', ''), type, description] : r)))} />
          <Selector label={`Field ${index + 1} type`} isLabelHidden width={110} options={FIELD_TYPES} value={type} onChange={(v) => update(rows.map((r, i) => (i === index ? [name, v ?? 'string', description] : r)))} />
          <StackItem size="fill"><TextInput label={`Field ${index + 1} description`} isLabelHidden placeholder="What it holds" value={description} onChange={(v) => update(rows.map((r, i) => (i === index ? [name, type, v] : r)))} /></StackItem>
          <IconButton label={`Remove ${name || 'field'}`} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => update(rows.filter((_, i) => i !== index))} />
        </HStack>
      ))}
      <HStack><Button label="Add field" size="sm" variant="ghost" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => update([...rows, ['', 'string', '']])} /></HStack>
    </VStack>
  )
}
const readFieldRows = (text: string): string[][] => text.split('\n').filter((line) => line.trim() !== '').map((line) => {
  const [name = '', type = 'string', ...rest] = line.split(':')
  return [name.trim(), type.trim() || 'string', rest.join(':').trim()]
})

/** Repeating, retrying, time limit and what a failure does: the same for every step that does work. */
function WorkFields({ node, put }: { node: WorkflowNode; put: SetFields }) {
  const number = (name: string, label: string, max: number, min = 0) => (
    <NumberInput label={label} value={typeof node.fields[name] === 'number' ? node.fields[name] : null} min={min} max={max} onChange={(n) => { if (n === null || (Number.isInteger(n) && n >= min && n <= max)) put({ [name]: n ?? undefined }, name) }} />
  )
  const fail = node.fields.errorPath === true ? 'path' : node.fields.onError === 'continue' ? 'continue' : 'stop'
  return (
    <Collapsible trigger="Repeat and errors" defaultIsOpen={node.fields.each !== undefined || fail !== 'stop' || Number(node.fields.retries ?? 0) > 0}>
      <VStack gap={3}>
        <TemplateField label="For each item of" wantsList value={String(node.fields.each ?? '')} placeholder="Pick a list from Input" onChange={(v) => put({ each: v === '' ? undefined : v }, 'each')} />
        {number('retries', 'Retries', 5)}
        {Number(node.fields.retries ?? 0) > 0 && number('retrySeconds', 'Seconds between tries', 600)}
        {number('timeoutSeconds', 'Time limit (seconds)', 3600, 1)}
        <Selector
          label="When it fails"
          value={fail}
          onChange={(v) => put({ errorPath: v === 'path' ? true : undefined, onError: v === 'continue' ? 'continue' : undefined }, 'fail')}
          options={[{ value: 'stop', label: 'Stop the run' }, { value: 'continue', label: 'Carry on' }, { value: 'path', label: 'Follow an error wire' }]}
        />
      </VStack>
    </Collapsible>
  )
}

function CodeFields({ node, set, rows }: { node: WorkflowNode; set(name: string, value: string): void; rows: number }) {
  const sandboxId = String(node.fields.sandboxId ?? '')
  const sandboxes = useOptions(async () => (await api.listSandboxEnvironments()).data.filter((e) => e.provider === 'sandbox').map((e) => ({ value: e.id, label: e.name ?? e.id })), 'sandboxes')
  return (
    <>
      <Selector label="Language" value={String(node.fields.language ?? 'python')} onChange={(v) => set('language', v ?? 'python')} options={[{ value: 'python', label: 'Python' }, { value: 'javascript', label: 'JavaScript' }]} />
      <Selector label="Sandbox" value={sandboxId} placeholder="Choose a sandbox" onChange={(v) => set('sandboxId', v ?? '')} options={withChosen([{ value: 'throwaway', label: 'Throwaway (no internet)' }, ...sandboxes], sandboxId, 'Missing sandbox')} />
      <TextArea label="Code" description="Input is on stdin; steps.json holds earlier results. Printed text is the output." rows={rows} value={String(node.fields.code ?? '')} onChange={(v) => set('code', v)} />
    </>
  )
}

export function StepSettings({ node, workflowId, agents, addons, nextDue, hookUrl, onChange, onNewHook }: {
  node: WorkflowNode
  workflowId: string
  agents: readonly OAIAgent[]
  addons: readonly Addon[]
  nextDue: number | null
  hookUrl: string | undefined
  onNewHook(): void
  /** `key` names the field, so typing in it is one undo step. */
  onChange(node: WorkflowNode, key: string): void
}) {
  const text = (name: string) => String(node.fields[name] ?? '')
  const put: SetFields = (patch, key) => {
    const fields = Object.fromEntries(Object.entries({ ...node.fields, ...patch }).filter((entry): entry is [string, Value] => entry[1] !== undefined))
    onChange({ ...node, fields }, `${node.id}.${key}`)
  }
  const set = (name: string, value: Value) => put({ [name]: value }, name)
  const template = (name: string, label: string, rows = 1, placeholder?: string, description?: string) => (
    <TemplateField label={label} rows={rows} value={text(name)} onChange={(v) => set(name, v)} {...(placeholder === undefined ? {} : { placeholder })} {...(description === undefined ? {} : { description })} />
  )
  const agentOptions = [
    { value: DEFAULT_AGENT, label: 'Agentry' },
    // An agent that runs outside Agentry cannot be a step.
    ...agents.filter((a) => a.id !== DEFAULT_AGENT && a.runs_on == null).map((a) => ({ value: a.id, label: a.name ?? a.id })),
  ]
  // A follow trigger needs a workflow to follow, so it is offered only when there is one.
  const [otherWorkflow, setOtherWorkflow] = useState('')
  useEffect(() => {
    if (node.kind !== 'trigger') return
    api.listWorkflows().then((page) => setOtherWorkflow(page.data.find((w) => w.id !== workflowId)?.id ?? ''), () => {})
  }, [node.kind, workflowId])
  if (!agentOptions.some((o) => o.value === text('agentId')) && node.kind === 'agent') agentOptions.push({ value: text('agentId'), label: agentName(agents, text('agentId')) })

  return (
    <VStack gap={4}>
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
          <TextArea label="Test message" rows={3} value={text('testMessage')} onChange={(v) => put({ testMessage: v === '' ? undefined : v }, 'testMessage')} />
          <TestFiles node={node} workflowId={workflowId} put={put} />
        </>
      )}
      {node.kind === 'prompt' && template('text', 'Text', 6)}
      {node.kind === 'agent' && (
        <>
          <Selector label="Agent" value={text('agentId')} onChange={(v) => set('agentId', v ?? DEFAULT_AGENT)} options={agentOptions} />
          {template('prompt', 'Instructions', 8, 'What should the agent do?')}
        </>
      )}
      {node.kind === 'llm' && (
        <>
          <Selector label="Mode" options={MODES} value={nodeMode(node)} onChange={(v) => set('mode', (v ?? 'generate') as ModelMode)} />
          {template('prompt', 'Prompt', 8, 'What should the model do?')}
          {template('system', 'System prompt', 2)}
          {nodeMode(node) === 'decide' && (
            <>
              <PairRows label="Choices" addLabel="Add choice" text={text('choices')} onChange={(v) => set('choices', v)} />
              <Switch label="Allow several" value={node.fields.multiple === true} onChange={(v) => set('multiple', v)} />
              <NumberInput label="Minimum probability" value={typeof node.fields.minProbability === 'number' ? node.fields.minProbability : null} placeholder="0.5" min={0} max={1} step={0.05} onChange={(n) => { if (n === null || (n >= 0 && n <= 1)) put({ minProbability: n ?? undefined }, 'minProbability') }} />
            </>
          )}
          {nodeMode(node) === 'structured' && <FieldRows text={text('schema')} onChange={(v) => set('schema', v)} />}
          <ModelField kinds={nodeMode(node) === 'decide' ? ['chat', 'decision'] : ['chat']} value={text('model')} onChange={(v) => put({ model: v === '' ? undefined : v }, 'model')} />
        </>
      )}
      {node.kind === 'code' && <CodeFields node={node} set={set} rows={18} />}
      {node.kind === 'app' && <AppFields node={node} put={put} />}
      {node.kind === 'addon' && <AddonFields node={node} addons={addons} put={put} />}
      {node.kind === 'tool' && <ToolFields node={node} put={put} />}
      {node.kind === 'set' && <PairRows label="Fields" addLabel="Add field" text={text('values')} onChange={(v) => set('values', v)} />}
      {node.kind === 'switch' && (
        <>
          {template('value', 'Value', 1, 'The whole input')}
          <TextArea label="Cases" description="One per line." rows={4} value={text('cases')} onChange={(v) => set('cases', v)} />
        </>
      )}
      {node.kind === 'wait' && <NumberInput label="Seconds" value={Number(node.fields.seconds ?? 60)} min={1} max={604800} onChange={(n) => { if (n !== null && Number.isInteger(n) && n >= 1 && n <= 604800) set('seconds', n) }} />}
      {node.kind === 'http' && (
        <>
          <Selector label="Method" value={text('method')} onChange={(v) => set('method', v ?? 'GET')} options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m }))} />
          {template('url', 'Address', 1, 'https://api.example.com/items')}
          <PairRows label="Headers" addLabel="Add header" text={text('headers')} onChange={(v) => set('headers', v)} />
          <Text type="supporting" color="secondary">A Vault value: type {'{{secret:NAME}}'}.</Text>
          {text('method') !== 'GET' && template('body', 'Body', 8)}
        </>
      )}
      {node.kind === 'condition' && (
        <>
          <TextInput label="JSON field" value={text('path')} placeholder="The whole input" onChange={(v) => set('path', v)} />
          <Selector label="The input" value={text('operator')} onChange={(v) => set('operator', v ?? 'contains')} options={OPERATORS} />
          {!['empty', 'not_empty'].includes(text('operator')) && template('value', text('operator') === 'length_gt' ? 'Characters' : 'Value')}
        </>
      )}
      {node.kind === 'approval' && <TextArea label="Question" rows={3} value={text('message')} onChange={(v) => set('message', v)} />}
      {node.kind === 'output' && (
        <>
          {template('title', 'Title', 1, 'Workflow name')}
          {template('message', 'Message', 6, 'Empty sends the input')}
        </>
      )}
      {(node.kind === 'note' || node.kind === 'text' || node.kind === 'shape') && <TextArea label="Text" rows={4} value={text('text')} onChange={(v) => set('text', v)} />}

      {canFail(node.kind) && <WorkFields node={node} put={put} />}
    </VStack>
  )
}
