'use client'

/**
 * Add or edit a custom ACP agent (Plugins, Connect agents): name, program, arguments one per line, and optional
 * environment variables whose values are masked. Check starts the program on This computer without a task and says ok
 * (with the models it offers), needs sign in, or what failed. A saved variable shows as "Unchanged" and keeps its value
 * until the person types a new one; the API never sends a value back.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { argsFromText, checkLine, codingProblem, customAgents, type AgentCheck, type CustomAgent, type CustomAgentInput } from '@/coding/tools'
import { FormDialog } from '@/ui/shared/FormDialog'

interface EnvRow {
  key: number
  name: string
  value: string
  /** The API holds a value for this name and the person has not typed a new one. */
  saved: boolean
}

let nextKey = 1

function rowsOf(agent: CustomAgent | undefined): EnvRow[] {
  return (agent?.env_names ?? []).map((name) => ({ key: nextKey++, name, value: '', saved: true }))
}

/** The `env` the API takes: a saved row that was not retyped keeps its value (`null`), a row without a name or value is left out. */
export function envOf(rows: readonly EnvRow[]): Record<string, string | null> {
  const env: Record<string, string | null> = {}
  for (const row of rows) {
    const name = row.name.trim()
    if (name === '') continue
    if (row.value !== '') env[name] = row.value
    else if (row.saved) env[name] = null
  }
  return env
}

export function CustomAgentDialog({ isOpen, agent, onClose, onSaved }: {
  isOpen: boolean
  /** The agent to edit; absent adds a new one. */
  agent?: CustomAgent | undefined
  onClose(): void
  onSaved(agent: CustomAgent): void
}) {
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const [rows, setRows] = useState<EnvRow[]>([])
  const [check, setCheck] = useState<AgentCheck | null>(null)
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setName(agent?.name ?? '')
    setCommand(agent?.command ?? '')
    setArgs((agent?.args ?? []).join('\n'))
    setRows(rowsOf(agent))
    setCheck(null)
    setProblem(null)
  }, [isOpen, agent])

  const input = (): CustomAgentInput => ({ name: name.trim(), command: command.trim(), args: argsFromText(args), env: envOf(rows) })
  const change = (set: () => void) => { set(); setCheck(null) }
  const setRow = (key: number, patch: Partial<EnvRow>) => change(() => setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row))))

  const runCheck = async () => {
    setChecking(true)
    setProblem(null)
    try {
      setCheck(await customAgents.checkDraft({ ...input(), ...(agent === undefined ? {} : { id: agent.id }) }))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setCheck(null)
      setProblem(codingProblem(e, 'Could not run the check.'))
    } finally {
      setChecking(false)
    }
  }

  const save = async () => {
    setSaving(true)
    setProblem(null)
    try {
      const saved = agent === undefined ? await customAgents.create(input()) : await customAgents.update(agent.id, input())
      onSaved(saved)
      onClose()
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setProblem(codingProblem(e, 'Could not save the agent.'))
    } finally {
      setSaving(false)
    }
  }

  const missing = name.trim() === '' || command.trim() === ''
  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={agent === undefined ? 'Add agent' : 'Edit agent'}
      isBusy={saving || checking}
      action={{ label: 'Save', variant: 'primary', isLoading: saving, isDisabled: missing || checking }}
      onSubmit={(event) => { event.preventDefault(); void save() }}
    >
      <VStack gap={3}>
        <TextInput label="Name" value={name} onChange={(v) => change(() => setName(v))} hasAutoFocus />
        <TextInput label="Command" value={command} onChange={(v) => change(() => setCommand(v))} placeholder="my-agent" />
        <TextArea label="Arguments" description="One per line" value={args} onChange={(v) => change(() => setArgs(v))} rows={3} isOptional />
        <VStack gap={2}>
          <Text weight="semibold">Environment</Text>
          {rows.map((row) => (
            <HStack key={row.key} gap={2} vAlign="end">
              <StackItem size="fill"><TextInput label="Variable name" isLabelHidden placeholder="NAME" value={row.name} onChange={(v) => setRow(row.key, { name: v })} isDisabled={row.saved} /></StackItem>
              <StackItem size="fill"><TextInput label={`Value of ${row.name === '' ? 'variable' : row.name}`} isLabelHidden type="password" placeholder={row.saved ? 'Unchanged' : 'Value'} value={row.value} onChange={(v) => setRow(row.key, { value: v })} autoComplete="off" /></StackItem>
              <IconButton label={`Remove ${row.name === '' ? 'variable' : row.name}`} icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" variant="ghost" onClick={() => change(() => setRows((list) => list.filter((other) => other.key !== row.key)))} />
            </HStack>
          ))}
          <HStack><Button variant="ghost" size="sm" label="Add variable" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => change(() => setRows((list) => [...list, { key: nextKey++, name: '', value: '', saved: false }]))} /></HStack>
        </VStack>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Button variant="secondary" size="sm" label="Check" onClick={() => void runCheck()} isLoading={checking} isDisabled={command.trim() === '' || saving} />
          {check !== null && <StackItem size="fill"><Text type="supporting" role={check.ok ? 'status' : 'alert'}>{checkLine(check)}</Text></StackItem>}
        </HStack>
        {check?.ok === true && check.models !== undefined && check.models.length > 0 && <Text type="supporting" color="secondary">{check.models.map((model) => model.label).join(', ')}</Text>}
        {problem !== null && <Text type="supporting" role="alert">{problem}</Text>}
      </VStack>
    </FormDialog>
  )
}
