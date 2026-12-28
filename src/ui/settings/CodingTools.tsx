'use client'

/**
 * Plugins, Connect agents tab: the coding tools (Claude Code, Codex, ...) as one bordered list. A row shows the tool's
 * logo, name, sign-in state, plan usage as of the last run, default model, and Sign in or a menu with Sign out. Sign-in
 * opens inside the row as numbered steps: Claude Code asks for a pasted code, Codex shows its code to type and finishes by
 * itself. "Use for coding" sits above the list once two tools are signed in. The sign-in token stays in the API; only
 * the device code (meant to be typed on the tool's page) is shown.
 */
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Switch } from '@astryxdesign/core/Switch'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { ArrowPathIcon, EllipsisHorizontalIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { Brain } from '@/coding/brain'
import { useHarnesses } from '@/coding/use-harnesses'
import { BrainPickers } from '@/ui/agents/BrainPickers'
import { checkLine, codingLogo, codingProblem, codingTools, customAgents, isAcp, planLine, type CodingTool, type CodingToolList, type CustomAgent, type HarnessModel, type Harness, harnesses as harnessApi, type GitIdentity, type SignInStart } from '@/coding/tools'
import { goToLogin } from '@/chat/use-conversation'
import { AppLogo } from '@/ui/shared/AppLogo'
import { useOnThisComputer } from '@/ui/shared/choose-folder'
import { HOST_AGENTS_CHANGED, HostAgentSetup, useHostAgentVersions } from '@/ui/shared/HostAgentSetup'
import { CopyButton } from '@/ui/shared/CopyButton'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { SECRETS_DISABLED_MESSAGE } from './ConnectorsForm'
import { CustomAgentDialog } from './CustomAgentDialog'

/** How often a device sign-in asks whether the person has finished, and how long its code is worth waiting for. */
export const DEVICE_POLL_MS = 2_000
export const DEVICE_WAIT_MS = 15 * 60 * 1000

const MODEL_NAME = /^[^\s-]\S*$/u

const styles = stylex.create({
  code: { fontFamily: 'var(--font-mono, ui-monospace, monospace)', letterSpacing: '0.08em' },
  step: { minInlineSize: 0 },
})

function signedInOn(seconds: number | null, words = 'Signed in'): string {
  return seconds === null ? words : `${words} · ${new Date(seconds * 1000).toLocaleDateString()}`
}

/** True while the page is shown; sign-in polling waits when it is not. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return visible
}

interface Flow {
  start: SignInStart
  /** Device flow: no pasted code; the row asks the API until the person has finished. */
  device: boolean
  /** The code's time ran out or the API no longer knows the flow. */
  expired: boolean
  reason: string | null
}

/** One tool's sign-in steps, inside its row. */
function SignInSteps({ tool, flow, pending, onFinish, onCancel, onRestart }: {
  tool: CodingTool
  flow: Flow
  pending: boolean
  onFinish(code: string): void
  onCancel(): void
  onRestart(): void
}) {
  const [code, setCode] = useState('')
  const openRef = useRef<HTMLButtonElement | null>(null)
  // Focus lands in the first thing to do: the code field, or the page to open for a device code.
  useEffect(() => {
    if (flow.device) openRef.current?.focus()
  }, [flow.device, flow.start.id])
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onFinish(code)
  }
  const openPage = (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <Text weight="semibold" color="secondary">1</Text>
      <StackItem size="fill" xstyle={styles.step}><Text>{flow.device ? `Open ${tool.name}'s sign-in page` : `Sign in on ${tool.name}'s page`}</Text></StackItem>
      <Button ref={openRef} variant="secondary" size="sm" label="Open sign-in page" href={flow.start.url} target="_blank" rel="noopener noreferrer" />
    </HStack>
  )
  if (flow.device) {
    return (
      <VStack gap={3}>
        <Divider />
        {openPage}
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Text weight="semibold" color="secondary">2</Text>
          <StackItem size="fill" xstyle={styles.step}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text>Enter this code</Text>
              {flow.start.user_code !== undefined && <Text weight="semibold" xstyle={styles.code} data-testid="device-code">{flow.start.user_code}</Text>}
              {flow.start.user_code !== undefined && !flow.expired && <CopyButton text={flow.start.user_code} label="Copy code" />}
            </HStack>
          </StackItem>
          {flow.expired
            ? <Button variant="primary" size="sm" label="Get a new code" onClick={onRestart} isLoading={pending} />
            : <Text type="supporting" color="secondary" role="status">Waiting</Text>}
        </HStack>
        {flow.expired && flow.reason !== null && <Text type="supporting" role="alert">{flow.reason}</Text>}
        <HStack gap={2} hAlign="end"><Button variant="ghost" label="Cancel" onClick={onCancel} /></HStack>
      </VStack>
    )
  }
  return (
    <form onSubmit={submit} noValidate>
      <VStack gap={3}>
        <Divider />
        {openPage}
        <HStack gap={3} vAlign="start">
          <Text weight="semibold" color="secondary">2</Text>
          <StackItem size="fill" xstyle={styles.step}>
            <TextInput label="Paste the code it shows" htmlName={`${tool.id}-code`} value={code} onChange={setCode} hasAutoFocus />
          </StackItem>
        </HStack>
        <HStack gap={2} hAlign="end">
          <Button variant="ghost" label="Cancel" onClick={onCancel} isDisabled={pending} />
          <Button type="submit" variant="primary" label="Finish sign-in" isLoading={pending} isDisabled={code.trim() === ''} />
        </HStack>
      </VStack>
    </form>
  )
}

/** The default model: free text the CLI accepts (no spaces, no leading dash); empty goes back to the tool's own. */
function ModelField({ tool, onSaved, onError }: { tool: CodingTool; onSaved(next: CodingTool): void; onError(message: string | null): void }) {
  const [value, setValue] = useState(tool.model ?? '')
  const [saving, setSaving] = useState(false)
  useEffect(() => setValue(tool.model ?? ''), [tool.model])
  const trimmed = value.trim()
  const dirty = trimmed !== (tool.model ?? '')
  const invalid = trimmed !== '' && !MODEL_NAME.test(trimmed)
  const save = async () => {
    if (!dirty || invalid || saving) return
    setSaving(true)
    onError(null)
    try {
      onSaved(await codingTools.setModel(tool.id, trimmed === '' ? null : trimmed))
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      onError(codingProblem(error, 'Could not save the model.'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <HStack gap={2} vAlign="center">
      <TextInput
        label={`${tool.name} default model`}
        isLabelHidden
        size="sm"
        width={180}
        htmlName={`${tool.id}-model`}
        placeholder="Default model"
        value={value}
        onChange={setValue}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void save() } }}
        status={invalid ? { type: 'error', message: 'No spaces, and no leading dash.' } : undefined}
      />
      {dirty && <Button variant="secondary" size="sm" label="Save" aria-label={`Save ${tool.name} model`} onClick={() => void save()} isLoading={saving} isDisabled={invalid} />}
    </HStack>
  )
}

/**
 * An agent's default model: a selector over the models it offers (found when the row shows), its own default first.
 * When they cannot be found the free-text field takes over so an id can still be typed.
 */
function ListedModelField({ tool, onSaved, onError }: { tool: CodingTool; onSaved(next: CodingTool): void; onError(message: string | null): void }) {
  const [models, setModels] = useState<HarnessModel[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const look = useCallback(async (refresh: boolean) => {
    setLoading(true)
    try {
      const found = await codingTools.models(tool.id, refresh)
      setModels(found.ok && Array.isArray(found.models) && found.models.length > 0 ? found.models : null)
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      setModels(null)
    } finally {
      setLoading(false)
    }
  }, [tool.id])
  useEffect(() => { void look(false) }, [look])
  const save = async (value: string | null) => {
    setSaving(true)
    onError(null)
    try {
      onSaved(await codingTools.setModel(tool.id, value === null || value === '' ? null : value))
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      onError(codingProblem(error, 'Could not save the model.'))
    } finally {
      setSaving(false)
    }
  }
  const refresh = <IconButton label={`Refresh ${tool.name} models`} icon={<Icon icon={ArrowPathIcon} size="sm" />} size="sm" variant="ghost" onClick={() => void look(true)} isDisabled={loading} />
  if (models === null && !loading) return <HStack gap={1} vAlign="center"><ModelField tool={tool} onSaved={onSaved} onError={onError} />{refresh}</HStack>
  const options = [{ value: '', label: 'Default' }, ...(tool.model !== null && !(models ?? []).some((entry) => entry.id === tool.model) ? [{ value: tool.model, label: tool.model }] : []), ...(models ?? []).map((entry) => ({ value: entry.id, label: entry.label }))]
  return (
    <HStack gap={1} vAlign="center">
      <Selector label={`${tool.name} default model`} isLabelHidden size="sm" variant="secondary" width={220} hasSearch={options.length > 8} isLoading={loading || saving} isDisabled={loading || saving} value={tool.model ?? ''} onChange={(value) => { if (value !== null && value !== (tool.model ?? '')) void save(value) }} options={options} />
      {refresh}
    </HStack>
  )
}

/** An agent that takes an API key instead of a sign-in: whose key, the key, and the model it runs. */
function KeyDialog({ tool, onSaved, onClose }: { tool: CodingTool; onSaved(next: CodingTool): void; onClose(): void }) {
  const keys = tool.keys ?? []
  const [name, setName] = useState(keys[0]?.env ?? '')
  const [key, setKey] = useState('')
  const [model, setModel] = useState(tool.model ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wrongModel = model.trim() !== '' && !MODEL_NAME.test(model.trim())
  const ready = name !== '' && key.trim() !== '' && !wrongModel && (tool.needs_model !== true || model.trim() !== '')
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || saving) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await codingTools.setKey(tool.id, { name, key: key.trim(), ...(model.trim() === '' ? {} : { model: model.trim() }) }))
      onClose()
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(codingProblem(e, 'Could not save the key.'))
      setSaving(false)
    }
  }
  return (
    <FormDialog isOpen onClose={onClose} title={`${tool.name} key`} note="Billed by use, by the key’s maker." isBusy={saving} onSubmit={(event) => void save(event)} action={{ label: 'Save', isLoading: saving, isDisabled: !ready }}>
      <VStack gap={4}>
        {keys.length > 1 && <Selector label="Key from" value={name} onChange={(value) => { if (value !== null) setName(value) }} options={keys.map((one) => ({ value: one.env, label: one.label }))} />}
        <TextInput label={keys.length === 1 ? `${keys[0]?.label ?? ''} API key` : 'API key'} type="password" autoComplete="off" value={key} onChange={setKey} />
        <TextInput label={tool.needs_model === true ? 'Model' : 'Model (optional)'} value={model} onChange={setModel} placeholder={name === 'OPENROUTER_API_KEY' ? 'maker/model' : undefined} status={wrongModel ? { type: 'error', message: 'No spaces, and no leading dash.' } : undefined} />
        {error !== null && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </FormDialog>
  )
}

function ToolRow({ tool, secretsEnabled, onChange }: { tool: CodingTool; secretsEnabled: boolean; onChange(next: CodingTool): void }) {
  const [flow, setFlow] = useState<Flow | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [keyOpen, setKeyOpen] = useState(false)
  const visible = usePageVisible()
  const program = tool.server_program
  const updating = program?.updating === true
  const installing = program?.state === 'installing' || updating
  const flowId = flow?.start.id
  const polling = flow !== null && flow.device && !flow.expired
  const toolId = tool.id

  const fail = useCallback((e: unknown, fallback: string) => {
    if (isSignedOut(e)) return goToLogin()
    setError(codingProblem(e, fallback))
  }, [])

  const begin = useCallback(async () => {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const start = await codingTools.startSignIn(toolId)
      setFlow({ start, device: start.user_code !== undefined, expired: false, reason: null })
    } catch (e) {
      fail(e, `Could not start signing in to ${tool.name}. Try again.`)
    }
    setPending(false)
  }, [pending, toolId, tool.name, fail])

  // A device sign-in asks about every 2 seconds while the page is shown, and stops when the code's time is up, the row
  // closes (cancel, signed in) or the API no longer knows the flow.
  useEffect(() => {
    if (!polling || !visible || flowId === undefined) return
    const startedAt = Date.now()
    let busy = false
    let live = true
    const tick = async () => {
      if (busy || !live) return
      if (Date.now() - startedAt > DEVICE_WAIT_MS) {
        setFlow((f) => (f === null ? f : { ...f, expired: true, reason: 'This code has expired.' }))
        return
      }
      busy = true
      try {
        const result = await codingTools.completeSignIn(toolId, { id: flowId })
        if (!live) return
        if ('tool' in result) {
          setFlow(null)
          setError(null)
          onChange(result.tool)
        }
      } catch (e) {
        if (!live) return
        if (isSignedOut(e)) return goToLogin()
        setFlow((f) => (f === null ? f : { ...f, expired: true, reason: codingProblem(e, 'This code no longer works.') }))
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => void tick(), DEVICE_POLL_MS)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [polling, visible, flowId, toolId, onChange])

  // A download on the server is asked about while the page is shown.
  useEffect(() => {
    if (!installing || !visible) return
    let live = true
    const timer = window.setInterval(() => {
      void codingTools.list().then(({ data }) => {
        const next = data.find((one) => one.id === toolId)
        if (live && next !== undefined && next.server_program?.state !== 'installing' && next.server_program?.updating !== true) { onChange(next); window.dispatchEvent(new Event(HOST_AGENTS_CHANGED)) }
      }, () => undefined)
    }, DEVICE_POLL_MS)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [installing, visible, toolId, onChange])

  const changeProgram = async (install: boolean) => {
    setError(null)
    try {
      onChange(await (install ? codingTools.install(toolId) : codingTools.uninstall(toolId)))
    } catch (e) {
      fail(e, install ? `Could not ${program?.state === 'installed' ? 'update' : 'install'} ${tool.name}.` : `Could not remove ${tool.name}.`)
    }
  }

  const finish = async (code: string) => {
    if (flow === null || pending) return
    setPending(true)
    setError(null)
    try {
      const result = await codingTools.completeSignIn(toolId, { id: flow.start.id, code })
      if ('tool' in result) {
        setFlow(null)
        onChange(result.tool)
      }
    } catch (e) {
      fail(e, `Could not sign in to ${tool.name}. Try again.`)
    }
    setPending(false)
  }
  const cancel = () => {
    if (flow !== null) void codingTools.cancelSignIn(toolId, flow.start.id).catch(() => undefined)
    setFlow(null)
    setError(null)
  }
  const restart = () => {
    if (flow !== null) void codingTools.cancelSignIn(toolId, flow.start.id).catch(() => undefined)
    setFlow(null)
    void begin()
  }
  const signOut = async () => {
    setError(null)
    try {
      onChange(await codingTools.signOut(toolId))
    } catch (e) {
      fail(e, `Could not sign out of ${tool.name}.`)
    }
  }

  const acp = isAcp(tool)
  const terminal = tool.sign_in === 'terminal'
  const keyed = tool.sign_in === 'key'
  const hasKey = tool.has_key === true
  const canInstall = program?.can_install === true && program.state !== 'installed'
  const signedState = acp ? (tool.installed === true ? 'Installed' : 'Not installed') : tool.signed_in ? signedInOn(tool.updated_at, keyed || hasKey ? 'Key saved' : undefined) : keyed ? 'No key' : terminal ? 'Sign in from a sandbox’s Terminal' : 'Not signed in'
  const state = updating ? 'Updating' : installing ? 'Installing' : program?.state === 'absent' && !tool.signed_in ? 'Not installed' : signedState
  const plan = tool.signed_in ? planLine(tool.plan, tool.plan_seen_at) : null
  const useKey = { label: hasKey || (keyed && tool.signed_in) ? 'Change key' : 'Use an API key', onClick: () => setKeyOpen(true), isDisabled: !secretsEnabled }
  const more = acp ? [] : [
    ...(tool.keys !== undefined && (tool.signed_in || !keyed) ? [useKey] : []),
    ...(tool.signed_in ? [{ label: keyed || hasKey ? 'Remove key' : 'Sign out', onClick: () => void signOut() }] : []),
    ...(program?.state === 'installed' && program.can_install ? [{ label: 'Uninstall', onClick: () => void changeProgram(false) }] : []),
  ]
  const enter = canInstall
    ? <Button variant="primary" size="sm" label="Install" aria-label={`Install ${tool.name}`} onClick={() => void changeProgram(true)} isLoading={installing} />
    : tool.signed_in || acp
      ? undefined
      : keyed
        ? <Button variant="primary" size="sm" label="Add key" aria-label={`Add a key for ${tool.name}`} onClick={() => setKeyOpen(true)} isDisabled={!secretsEnabled} />
        : flow === null && !terminal
          ? <Button variant="primary" size="sm" label="Sign in" aria-label={`Sign in to ${tool.name}`} onClick={() => void begin()} isLoading={pending} isDisabled={!secretsEnabled} />
          : undefined
  const update = program?.latest !== undefined && program.can_install && !updating ? <Button variant="secondary" size="sm" label="Update" aria-label={`Update ${tool.name}`} onClick={() => void changeProgram(true)} /> : undefined
  const models = acp ? tool.installed === true : tool.signed_in
  const control = !models && enter === undefined && update === undefined && more.length === 0 ? undefined : (
    <HStack gap={2} vAlign="center">
      {models && (keyed ? <ModelField tool={tool} onSaved={onChange} onError={setError} /> : <ListedModelField tool={tool} onSaved={onChange} onError={setError} />)}
      {update}
      {enter}
      {more.length > 0 && <DropdownMenu hasChevron={false} renderTrigger={(props) => <IconButton {...props} label={`More for ${tool.name}`} icon={<Icon icon={EllipsisHorizontalIcon} size="sm" />} size="sm" variant="ghost" />} items={more} alignment="end" />}
    </HStack>
  )

  return (
    <SettingRow media={<AppLogo slug={codingLogo(tool.id)} name={tool.name} size={32} />} title={tool.name} description={[state, updating ? null : versionLine(program), plan].filter((part) => part !== null).join(' · ')} control={control}>
      {acp && tool.installed !== true && tool.install_command !== undefined && <HStack gap={2} vAlign="center"><Text type="supporting" xstyle={styles.code}>{tool.install_command}</Text><CopyButton text={tool.install_command} label="Copy install command" /></HStack>}
      {!tool.signed_in && !secretsEnabled && !terminal && <Text type="supporting" role="status">{SECRETS_DISABLED_MESSAGE}</Text>}
      {keyOpen && <KeyDialog tool={tool} onSaved={onChange} onClose={() => setKeyOpen(false)} />}
      {flow !== null && <SignInSteps tool={tool} flow={flow} pending={pending} onFinish={(code) => void finish(code)} onCancel={cancel} onRestart={restart} />}
      {(error ?? program?.error) != null && <Text type="supporting" role="alert">{error ?? program?.error}</Text>}
    </SettingRow>
  )
}

/** A custom ACP agent: its program and last check, with Edit, Check and Remove. */
function CustomAgentRow({ agent, onEdit, onChange, onRemoved }: { agent: CustomAgent; onEdit(): void; onChange(next: CustomAgent): void; onRemoved(id: string): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await customAgents.check(agent.id)
      onChange({ ...agent, check: { ...result, at: Math.floor(Date.now() / 1000) } })
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(codingProblem(e, `Could not check ${agent.name}.`))
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setError(null)
    try {
      await customAgents.remove(agent.id)
      onRemoved(agent.id)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(codingProblem(e, `Could not remove ${agent.name}.`))
    }
  }
  const state = agent.check === null ? agent.command : `${agent.command} · ${checkLine(agent.check)}`
  return (
    <SettingRow
      media={<AppLogo slug={agent.id} name={agent.name} size={32} />}
      title={agent.name}
      description={busy ? `${agent.command} · Checking` : state}
      control={<DropdownMenu hasChevron={false} renderTrigger={(props) => <IconButton {...props} label={`More for ${agent.name}`} icon={<Icon icon={EllipsisHorizontalIcon} size="sm" />} size="sm" variant="ghost" />} items={[{ label: 'Edit', onClick: onEdit }, { label: 'Check', onClick: () => void check() }, { label: 'Remove', onClick: () => void remove() }]} alignment="end" />}
    >
      {error !== null && <Text type="supporting" role="alert">{error}</Text>}
    </SettingRow>
  )
}

/** The git name and email coding runs commit as: shown with Edit, or "Not set" with Set. */
function GitIdentityRow({ git, onSaved }: { git: GitIdentity | null; onSaved(list: CodingToolList): void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const show = () => { setName(git?.name ?? ''); setEmail(git?.email ?? ''); setProblem(null); setOpen(true) }
  const save = async () => {
    setBusy(true)
    setProblem(null)
    try {
      onSaved(await codingTools.setGit({ name: name.trim(), email: email.trim() }))
      setOpen(false)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setProblem(codingProblem(e, 'Could not save the git name and email.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <SettingRow
        title="Git name and email"
        description={git === null ? 'Not set' : `${git.name} <${git.email}>`}
        control={<Button variant="secondary" size="sm" label={git === null ? 'Set' : 'Edit'} onClick={show} />}
      >
        {git === null && <Text type="supporting" role="status">Commits may carry a tool’s name.</Text>}
      </SettingRow>
      <FormDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Git name and email"
        isBusy={busy}
        action={{ label: 'Save', variant: 'primary', isLoading: busy, isDisabled: name.trim() === '' || email.trim() === '' }}
        onSubmit={(event) => { event.preventDefault(); void save() }}
      >
        <VStack gap={3}>
          <TextInput label="Name" value={name} onChange={setName} hasAutoFocus />
          <TextInput label="Email" value={email} onChange={setEmail} />
          {problem !== null && <Text type="supporting" role="alert">{problem}</Text>}
        </VStack>
      </FormDialog>
    </>
  )
}

/** Where a new chat or a bot with no brain of its own thinks: Agentry's own loop or one of the agents, with a model. */
function DefaultBrainRow({ list, onSaved }: { list: CodingToolList; onSaved(next: CodingToolList): void }) {
  const [harnessList, setHarnessList] = useState<Harness[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void harnessApi.list().then((answer) => { if (alive) setHarnessList(answer.data) }, () => undefined)
    return () => { alive = false }
  }, [list.data.length])
  const current = list.default_brain ?? null
  const choose = async (next: Brain | null) => {
    setSaving(true)
    setError(null)
    try {
      onSaved(await codingTools.setDefaultBrain(next))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(codingProblem(e, 'Could not change the default brain.'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <SettingRow
        title="Default brain"
        control={<BrainPickers look="setting" value={current} harnesses={harnessList} onChange={(next) => void choose(next === 'default' ? null : next)} isLoading={saving} isDisabled={saving || !list.secrets_enabled} />}
      />
      {error !== null && <Text type="supporting" role="alert">{error}</Text>}
    </>
  )
}

/** Whether bots here can also work in sandboxes (then an agent needs a sign-in for those too). */
function useHasSandboxes(inApp: boolean): boolean {
  const [has, setHas] = useState(false)
  useEffect(() => {
    if (!inApp) return
    let alive = true
    Promise.resolve().then(() => api.listSandboxProviders()).then(({ data }) => { if (alive) setHas(data.some((p) => p.name === 'sandbox' || p.name === 'e2b')) }, () => undefined)
    return () => { alive = false }
  }, [inApp])
  return has
}

/** What stops the commands of an agent on this computer from being fenced, where the person can change it. */
function fenceGap(fence: CodingTool['fence']) {
  if (fence === undefined || fence.on || (fence.needs === undefined && fence.blocked !== true)) return null
  const names = fence.needs ?? []
  return <Text type="supporting">{names.length > 0 ? `Its commands can read your keys. Install ${names.join(' and ')} to stop that.` : 'Its commands can read your keys: this system does not let bubblewrap start.'}</Text>
}

/** "2.1.353 → 2.1.358" when a newer one is out, else the version. */
const versionLine = (it: { version?: string; latest?: string } | undefined): string | null => (it?.version === undefined ? null : it.latest === undefined ? it.version : `${it.version} → ${it.latest}`)

/** The desktop app's own list: each agent on this computer, with Install or Sign in until it can be used. */
function HostAgents({ inApp, tools }: { inApp: boolean; tools: readonly CodingTool[] }) {
  const [found, setFound] = useState<Harness[]>([])
  const versions = useHostAgentVersions(inApp)
  useEffect(() => {
    if (!inApp) return
    let alive = true
    const read = () => void harnessApi.list().then((answer) => { if (alive) setFound(answer.data.filter((h) => h.kind === 'coding' && !h.id.includes('custom:'))) }, () => undefined)
    read()
    window.addEventListener(HOST_AGENTS_CHANGED, read)
    return () => { alive = false; window.removeEventListener(HOST_AGENTS_CHANGED, read) }
  }, [inApp])
  if (!inApp || found.length === 0) return null
  return (
    <SettingList label="On this computer">
      {found.map((harness) => {
        const id = harness.id.replace(/^coding:/u, '')
        return <SettingRow key={id} media={<AppLogo slug={codingLogo(id)} name={harness.name} size={32} />} title={harness.name} description={harness.available ? ['Ready', versionLine(versions[id])].filter(Boolean).join(' · ') : harness.reason ?? 'Not available'} control={<HostAgentSetup id={id} name={harness.name} isReady={harness.available} version={versions[id]} />}>
          {harness.available && fenceGap(tools.find((tool) => tool.id === id)?.fence)}
        </SettingRow>
      })}
    </SettingList>
  )
}

export function CodingTools() {
  const inApp = useOnThisComputer()
  const hasSandboxes = useHasSandboxes(inApp)
  const hasOutside = useHarnesses().some((entry) => entry.kind === 'agent')
  const [list, setList] = useState<CodingToolList | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [preferredError, setPreferredError] = useState<string | null>(null)
  const [agents, setAgents] = useState<CustomAgent[]>([])
  const [dialog, setDialog] = useState<{ agent?: CustomAgent } | null>(null)

  // The owner's own agents; an older API without them leaves the list empty.
  useEffect(() => {
    void customAgents.list().then((answer) => setAgents(answer.data.filter((a) => Array.isArray(a.env_names)))).catch(() => undefined)
  }, [])
  const savedAgent = useCallback((next: CustomAgent) => {
    setAgents((current) => (current.some((a) => a.id === next.id) ? current.map((a) => (a.id === next.id ? next : a)) : [...current, next]))
  }, [])

  const load = useCallback(async () => {
    try {
      setList(await codingTools.list())
      setFailed(null)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setFailed(e instanceof ApiError ? e.message : 'Could not load the connected agents.')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // A tool changed (signed in or out, model, plan): swap its row, then read the list again for "Use for coding".
  const changed = useCallback((next: CodingTool) => {
    setList((current) => (current === null ? current : { ...current, data: current.data.map((t) => (t.id === next.id ? next : t)) }))
    void load()
  }, [load])

  if (failed !== null) return <Text type="supporting" role="alert">{failed}</Text>
  if (list === null) return <Skeleton height={120} />
  // Without any of these agents the default still matters with external agents.
  if (list.data.length === 0) return hasOutside || list.default_brain != null ? <SettingList><DefaultBrainRow list={list} onSaved={setList} /></SettingList> : null

  const signedIn = list.data.filter((t) => t.signed_in && !isAcp(t))
  // In the desktop app the agents on this computer have their own list; what is left is the sign-in sandboxes use.
  const shownTools = list.data.filter((tool) => tool.source !== 'custom' && (!inApp || (hasSandboxes && !isAcp(tool))))
  const save = async (change: () => Promise<CodingToolList>, problem: string) => {
    setPreferredError(null)
    try {
      setList(await change())
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setPreferredError(codingProblem(e, problem))
    }
  }
  const setPreferred = (id: string | null) => save(() => codingTools.setPreferred(id), 'Could not change the tool.')

  return (
    <VStack gap={3}>
      {list.data.length > 0 && (
        <VStack gap={2}>
          <SettingList>
            <DefaultBrainRow list={list} onSaved={setList} />
            {signedIn.length >= 2 && (
              <SettingRow
                title="Use for coding"
                control={
                  <Selector
                    label="Use for coding"
                    isLabelHidden
                    size="sm"
                    variant="secondary"
                    options={signedIn.map((t) => ({ value: t.id, label: t.name }))}
                    value={list.preferred ?? signedIn[0]?.id ?? ''}
                    onChange={(value) => void setPreferred(value)}
                  />
                }
              />
            )}
            <GitIdentityRow git={list.git ?? null} onSaved={setList} />
            {list.with_secrets !== undefined && signedIn.length > 0 && (
              <SettingRow
                title="Run beside Vault secrets"
                description="Agents in a sandbox can then read them"
                control={<Switch label="Run beside Vault secrets" isLabelHidden value={list.with_secrets} onChange={(allowed) => void save(() => codingTools.setWithSecrets(allowed), 'Could not change the setting.')} />}
              />
            )}
          </SettingList>
          {preferredError !== null && <Text type="supporting" role="alert">{preferredError}</Text>}
        </VStack>
      )}
      {inApp && hasSandboxes && <Text weight="medium">On this computer</Text>}
      <HostAgents inApp={inApp} tools={list.data} />
      {inApp && hasSandboxes && <Text weight="medium">In sandboxes</Text>}
      {(shownTools.length > 0 || agents.length > 0) && <SettingList label={inApp ? 'In sandboxes' : 'Connected agents'}>
        {shownTools.map((tool) => <ToolRow key={tool.id} tool={tool} secretsEnabled={list.secrets_enabled} onChange={changed} />)}
        {agents.map((agent) => <CustomAgentRow key={agent.id} agent={agent} onEdit={() => setDialog({ agent })} onChange={savedAgent} onRemoved={(id) => setAgents((current) => current.filter((a) => a.id !== id))} />)}
      </SettingList>}
      <HStack><Button variant="secondary" size="sm" label="Add agent" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setDialog({})} isDisabled={!list.secrets_enabled} /></HStack>
      <CustomAgentDialog isOpen={dialog !== null} agent={dialog?.agent} onClose={() => setDialog(null)} onSaved={savedAgent} />
    </VStack>
  )
}
