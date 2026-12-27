'use client'

/**
 * The agent editor, shown in a wide dialog over the Agents page. The left pane
 * is who the agent is (name, model, instructions); the right pane is what it
 * may use (tools, skills, apps, subagents), one tab each. The header shows the
 * avatar and takes the agent's colour as it is picked, and the footer says what
 * is still missing before it can be saved. `agentId` absent means a new agent.
 */
import { availableIds, modelSelectorOptions } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Link } from '@astryxdesign/core/Link'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Popover } from '@astryxdesign/core/Popover'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, ExclamationCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { CreateAgentParams, HostToolInfo, OAIAgent } from '@/api/types'
import { connectedAppsMemo, hostToolsMemo, modelsMemo } from '@/agents/form-data'
import { agentToForm, delegationError, descriptionError, emptyForm, formToParams, type AgentForm as FormState, type EffortChoice } from '@/agents/form'
import { describeAgent } from '@/agents/map'
import { useMapKnown } from '@/agents/use-map-known'
import { applyDraft, pendingDraft, type PendingDraft } from '@/agents/draft'
import { useCapabilityData } from '@/agents/use-capability-data'
import { goToLogin } from '@/chat/use-conversation'
import { HUES, tint } from '@/ui/brand/palette'
import { AgentAvatar } from './AgentAvatar'
import { AgentMapView } from './AgentMapView'
import { AppsSection } from './AppsSection'
import { ServersSection } from './ServersSection'
import { AvatarPicker } from './AvatarPicker'
import { EFFORTS } from '@/agents/efforts'
import { BrowserSetting, ScreenSetting, YourComputersSetting } from './BrowserSetting'
import { ConnectAgent } from './ConnectAgent'
import { SubagentsSection } from './SubagentsSection'
import { HANDED_OVER_TOOLS, codingTools, harnesses as harnessApi, type Harness } from '@/coding/tools'
import { brainName, isOutside, type Brain, type BrainRecord } from '@/coding/brain'
import { BrainPickers } from '@/ui/agents/BrainPickers'
import { LearningSection, NO_LEARNING } from './LearningSection'
import { SkillsSection } from './SkillsSection'
import { McpServersSection, mcpRows, transportWhere } from './McpServersSection'
import { ToolsPicker } from './ToolsPicker'
import { CapabilitiesPanel } from './CapabilitiesPanel'
import { PresetCards } from '@/ui/shared/PresetCards'
import { Entrance } from '@/ui/shared/Entrance'
import { ApprovalsSetting } from '@/ui/shared/ApprovalsSetting'
import { APPROVAL_LEVELS } from '@/approvals/levels'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { DefinitionRow } from '@/ui/shared/DefinitionRow'
import { Part, Words } from './ExternalAgentDetails'
import { SECTION_NAV_QUERY, SectionNav } from '@/ui/shared/SectionNav'

type Section = 'tools' | 'skills' | 'apps' | 'approvals' | 'subagents' | 'learning'

/** The picture of the agent, who it is, then what it may use. */
type Place = Section | 'overview' | 'basics'

/** The section that changes a part of the picture, when it is not the part's own. */
const EDIT_AT: Record<string, Place> = { browser: 'tools', screen: 'tools', computers: 'tools', servers: 'tools' }

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'tools', label: 'Tools' },
  { value: 'skills', label: 'Skills' },
  { value: 'apps', label: 'Apps' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'subagents', label: 'Subagents' },
  { value: 'learning', label: 'Learning' },
]

const WIDE = '@media (min-width: 900px)'

const ui = stylex.create({
  shell: { display: 'flex', flexDirection: 'column', blockSize: 'min(860px, 94dvh)' },
  header: {
    display: 'flex',
    flexWrap: { default: 'wrap', [WIDE]: 'nowrap' },
    alignItems: 'center',
    columnGap: 16,
    rowGap: 12,
    paddingBlock: 18,
    paddingInlineStart: 24,
    paddingInlineEnd: 16,
    borderBlockEndWidth: 1,
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'var(--color-border)',
    transitionProperty: 'background-color',
    transitionDuration: { default: '240ms', '@media (prefers-reduced-motion: reduce)': '0s' },
  },
  titles: { flexGrow: 1, flexBasis: 0, minInlineSize: 0 },
  body: {
    flexGrow: 1,
    minBlockSize: 0,
    overflowY: { default: 'auto', [WIDE]: 'hidden' },
    display: { default: 'block', [WIDE]: 'grid' },
    gridTemplateColumns: { default: 'none', [WIDE]: 'minmax(0, 5fr) minmax(0, 6fr)' },
  },
  profile: {
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
    padding: 24,
    overflowY: { default: 'visible', [WIDE]: 'auto' },
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderWidth: 0,
    borderInlineEndWidth: { default: 0, [WIDE]: 1 },
    borderBlockEndWidth: { default: 1, [WIDE]: 0 },
  },
  capabilities: {
    display: 'flex',
    flexDirection: 'column',
    minBlockSize: 0,
    backgroundColor: 'var(--color-background-muted)',
  },
  // Wide screens: the section menu, then the chosen section.
  split: { flexGrow: 1, minBlockSize: 0, display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' },
  menu: { overflowY: 'auto', borderStyle: 'solid', borderColor: 'var(--color-border)', borderWidth: 0, borderInlineEndWidth: 1 },
  basics: { display: 'flex', flexDirection: 'column', gap: 20, padding: 24, inlineSize: '100%', maxInlineSize: 820, boxSizing: 'border-box', overflowY: 'auto', minBlockSize: 0 },
  tabs: { paddingInline: 24, paddingBlockStart: 8, flexShrink: 0 },
  panel: { padding: 24, flexGrow: 1, minBlockSize: 0, overflowY: { default: 'visible', [WIDE]: 'auto' } },
  footer: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingBlock: 14,
    paddingInline: 24,
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--color-border)',
  },
  checks: { flexGrow: 1, minInlineSize: 0 },
  // On wide screens the instructions fill the rest of the profile column instead of leaving a gap under them.
  // Field = label + control wrapper; the grid's 1fr row stretches the wrapper, the control fills it, the textarea stretches.
  instructions: { flexGrow: { default: 0, [WIDE]: 1 }, display: 'grid', gridTemplateRows: 'auto 1fr' },
  instructionsControl: { flexGrow: { default: 0, [WIDE]: 1 }, display: 'flex', alignItems: 'stretch' },
  place: { outlineStyle: 'none' },
  overview: { display: 'flex', minBlockSize: 0, minInlineSize: 0 },
  overviewNarrow: { padding: 16 },
  avatarButton: { padding: 0, borderWidth: 0, backgroundColor: 'transparent', cursor: 'pointer', borderRadius: 14, display: 'block', flexShrink: 0 },
})

/** What each capability tab is for, shown at the top of its panel. */
const INTROS: Record<Section, string> = {
  tools: 'Actions the agent can take on its own, such as reading files, searching the web or running code.',
  skills: 'Know-how the agent loads when a task calls for it, such as writing a Word document or using an app.',
  apps: 'Your connected accounts, such as Gmail or GitHub, that the agent may use for you.',
  approvals: 'When the agent asks before it acts, and what you told it never to ask about again.',
  subagents: 'Helpers the agent can start to work on parts of a task at the same time.',
  learning: 'What this agent picks up from your chats with it. Nothing it learns is used until you approve it, and only this agent uses it.',
}

/** What blocks saving (`required`) and what is worth doing first. */
export function readiness(form: FormState): { label: string; ok: boolean; required: boolean }[] {
  // An external agent brings its own model, tools and instructions.
  const own = isOutside(form.brain) ? ['Model', 'Tools', 'Instructions'] : []
  return [
    { label: 'Name', ok: form.name.trim() !== '', required: true },
    { label: 'Description', ok: descriptionError(form.description) === null, required: true },
    { label: 'Model', ok: form.model !== '', required: true },
    { label: 'Tools', ok: form.allTools || form.tools.length > 0, required: true },
    { label: 'Instructions', ok: form.instructions.trim().length >= 20, required: false },
  ].filter((check) => !own.includes(check.label))
}

/** The short note on a capability tab. */
export function tabNote(section: Section, form: FormState, pending = 0): string {
  switch (section) {
    case 'tools':
      return form.allTools ? 'All' : String(form.tools.length)
    case 'skills':
      return form.skills === null ? 'Built-in' : String(form.skills.builtin.length + form.skills.library.length)
    case 'apps':
      return form.apps === null ? 'Any' : String(Object.keys(form.apps).length)
    case 'approvals':
      return APPROVAL_LEVELS.find((l) => l.value === form.approvalMode)?.short ?? 'Ask'
    case 'subagents':
      return form.subagents ? `Up to ${String(form.maxSubagents)}` : 'Off'
    case 'learning':
      return pending > 0 ? `${String(pending)} to review` : form.learning?.enabled ? 'On' : 'Off'
  }
}

export function AgentForm({ agentId, fromDraft = false, isOver = false, onClose, onSaved }: {
  agentId?: string
  /** Start from the held draft (an import or a chat's subagent); nothing is saved until Save. */
  fromDraft?: boolean
  /** Opened from another agent's editor: the page's address is not about this one. */
  isOver?: boolean
  /** Close without saving. Defaults to going back to the Agents page. */
  onClose?: () => void
  /** After a create, save or delete. Without it, create and delete go back to the Agents page. */
  onSaved?: (change: 'created' | 'updated' | 'deleted') => void
}) {
  const router = useRouter()
  const close = onClose ?? (() => router.push('/agents'))
  const [form, setForm] = useState<FormState | null>(null)
  const [presetOpen, setPresetOpen] = useState(false)
  const [tools, setTools] = useState<HostToolInfo[]>([])
  const [apps, setApps] = useState<string[] | null>(null)
  const [models, setModels] = useState<ModelOption[]>([])
  const isWide = useMediaQuery(SECTION_NAV_QUERY)
  // Wide screens add a Basics section; narrow ones always show those fields above the tabs.
  // A saved agent opens on its picture.
  const [section, setSection] = useState<Place>(agentId ? 'overview' : 'basics')
  const capability: Section = section === 'basics' || section === 'overview' ? 'tools' : section
  const place = useRef<HTMLElement | null>(null)
  /** Edit was pressed in the picture: the section it goes to takes the focus. */
  const [goTo, setGoTo] = useState<Place | null>(null)
  useEffect(() => {
    if (goTo === null) return
    setGoTo(null)
    const target = isWide || goTo === 'basics' ? place.current : document.getElementById('agent-capability-panel')
    target?.focus({ preventScroll: true })
    if (!isWide) target?.scrollIntoView?.({ block: 'start' })
  }, [goTo, isWide])
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [draftInfo, setDraftInfo] = useState<PendingDraft | null>(null)
  // Learning shows only when the server has it on; `pending` is how many proposals wait for review.
  const [learningOn, setLearningOn] = useState(false)
  const [isBot, setIsBot] = useState(false)
  const [builtIn, setBuiltIn] = useState(false)
  // The agents that can be a brain, the owner's default brain, and what this agent has saved about its own.
  const [harnessList, setHarnessList] = useState<Harness[]>([])
  const [defaultBrain, setDefaultBrain] = useState<Brain | null>(null)
  const [storedBrain, setStoredBrain] = useState<BrainRecord>({})
  // A saved agent does not follow a default that is an external agent (chats and bots do).
  const followed = isOutside(defaultBrain) && !isBot ? null : defaultBrain
  // The agent's saved `tools` (MCP servers); they change through their own endpoints, not Save.
  const [agentTools, setAgentTools] = useState<OAIAgent['tools']>([])
  const [pending, setPending] = useState(0)
  const capData = useCapabilityData()
  const readBrains = () => void harnessApi.list().then((answer) => setHarnessList(Array.isArray(answer?.data) ? answer.data : []), () => undefined)
  const showLearning = learningOn && !isBot
  const sections = showLearning ? SECTIONS : SECTIONS.filter((s) => s.value !== 'learning')
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const available = await api.learningAvailable()
        if (alive) setLearningOn(available)
      } catch {
        // Older API or no access: the section stays hidden.
      }
    })()
    return () => {
      alive = false
    }
  }, [])
  // The Agents page and chat notices open the editor at Learning with `#learning`.
  useEffect(() => {
    if (!isOver && showLearning && typeof window !== 'undefined' && window.location.hash === '#learning') setSection('learning')
    if (isBot && section === 'learning') setSection('tools')
  }, [showLearning, isBot, section, isOver])
  // Narrow screens put the tabs below the profile fields: bring the Learning tab into view once it renders.
  const formReady = form !== null
  useEffect(() => {
    if (isOver || isWide || !showLearning || !formReady || typeof window === 'undefined' || window.location.hash !== '#learning') return
    const frame = window.requestAnimationFrame(() => document.getElementById('agent-capability-panel')?.scrollIntoView({ block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [isOver, isWide, showLearning, formReady])

  const hasScreen = useInDesktopApp()
  const serverIds = useMemo(() => form?.servers ?? [], [form?.servers])
  const { names, hasFailed, reload } = useMapKnown(section === 'overview' && form !== null, agentId, serverIds.length > 0)
  const map = useMemo(() => {
    if (form === null || names === null || !capData.loaded) return null
    const brain = form.brain === 'default' ? followed : form.brain
    const servers = [
      ...mcpRows(agentTools).map(({ label, where }) => ({ label, where })),
      ...serverIds.map((id) => {
        const server = names.registry?.find((one) => one.id === id)
        return { label: server?.server_label ?? id, where: server === undefined ? '' : transportWhere(server.transport) }
      }),
    ]
    return describeAgent({ ...form, brain, isDefaultBrain: form.brain === 'default' }, { ...names, groups: capData.groups, presets: capData.presets, tools, apps, harnesses: harnessList, servers }, { kind: isBot ? 'bot' : 'agent', selfId: agentId, hasScreen, hasLearning: showLearning })
  }, [form, names, capData.loaded, capData.groups, capData.presets, followed, agentTools, serverIds, tools, apps, harnessList, isBot, agentId, hasScreen, showLearning])
  const edit = useCallback((where: string) => {
    const next = EDIT_AT[where] ?? (where as Place)
    setSection(next)
    setGoTo(next)
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [modelList, toolList, connected, agent] = await Promise.all([
          modelsMemo.get(),
          hostToolsMemo.get().catch((): HostToolInfo[] => []),
          connectedAppsMemo.get().catch(() => null),
          agentId ? api.getAgent(agentId) : Promise.resolve(null),
        ])
        if (!alive) return
        const modelIds = availableIds(modelList)
        const defaultModel = modelIds[0] ?? ''
        let base = agent ? agentToForm(agent, defaultModel) : emptyForm(defaultModel)
        setIsBot(agent?.metadata?.kind === 'bot')
        setBuiltIn(agent?.built_in === true)
        setAgentTools(agent?.tools ?? [])
        setStoredBrain(agent ?? {})
        void harnessApi.list().then((answer) => { if (alive) setHarnessList(Array.isArray(answer?.data) ? answer.data : []) }, () => undefined)
        void codingTools.list().then((list) => { if (alive) setDefaultBrain(list?.default_brain ?? null) }, () => undefined)
        const held = !agentId && fromDraft ? pendingDraft() : null
        if (held) base = applyDraft(base, held.draft, toolList.map((t) => t.name), modelIds)
        setDraftInfo(held)
        setModels(modelList)
        setTools(toolList)
        setApps(connected)
        setForm(base)
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        if (err instanceof ApiError && err.status === 404) return alive && setMissing(true)
        if (alive) setError(err instanceof ApiError ? err.message : 'Could not load this agent.')
      }
    })()
    return () => {
      alive = false
    }
  }, [agentId, fromDraft])

  // A new agent starts on Standard (or the first shipped preset) unless a draft or the person chose otherwise.
  const startPreset = capData.presets.find((p) => p.id === 'standard')?.id ?? capData.presets.find((p) => p.shipped)?.id ?? null
  const needsPreset = !agentId && !fromDraft && form !== null && form.preset === null && startPreset !== null
  useEffect(() => {
    if (needsPreset) setForm((cur) => (cur && cur.preset === null ? { ...cur, preset: startPreset } : cur))
  }, [needsPreset, startPreset])

  const set = (patch: Partial<FormState>) => {
    setSaved(false)
    setError(null)
    setForm((cur) => (cur ? { ...cur, ...patch } : cur))
  }

  async function save() {
    if (!form) return
    const fail = (where: Place, message: string) => {
      setSection(where)
      setError(message)
    }
    if (!form.name.trim()) return fail('basics', 'Give the agent a name.')
    const descriptionProblem = descriptionError(form.description)
    if (descriptionProblem) return fail('basics', descriptionProblem)
    if (!form.model && !isOutside(form.brain)) return fail('basics', 'Choose a model.')
    if (!isOutside(form.brain) && !form.allTools && form.tools.length === 0) return fail('tools', 'Choose at least one tool, or allow every tool.')
    const delegationProblem = delegationError(form.delegation)
    if (delegationProblem) return fail('subagents', delegationProblem)
    setSaving(true)
    setError(null)
    try {
      const params = formToParams(form, tools.map((t) => t.name), storedBrain)
      // Bot learning is always enabled by the API; don't let the generic agent editor
      // overwrite its stored preference with the form's default (off) value.
      if (isBot) delete params.learning
      if (agentId) {
        const updated = await api.updateAgent(agentId, params)
        if (updated?.id === agentId) setStoredBrain(updated)
        modelsMemo.clear()
        setSaved(true)
        onSaved?.('updated')
      } else {
        // A new agent has nothing to clear, so its brain is never the update-only 'default'.
        await api.createAgent(params as CreateAgentParams)
        modelsMemo.clear()
        if (onSaved) onSaved('created')
        else router.push('/agents')
      }
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save the agent.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!agentId) return
    try {
      if (isBot) await api.deleteBot(agentId)
      else await api.deleteAgent(agentId)
      if (onSaved) onSaved('deleted')
      else router.push('/agents')
    } catch (err) {
      setConfirmDelete(false)
      setError(err instanceof ApiError ? err.message : 'Could not delete the agent.')
    }
  }

  if (missing)
    return (
      <VStack gap={4} padding={6}>
        <Banner status="warning" title="This agent no longer exists." />
        <HStack hAlign="end"><Button label="Close" onClick={close} /></HStack>
      </VStack>
    )

  const title = form?.name.trim() || (agentId ? 'Untitled agent' : 'New agent')
  const hue = form ? HUES[form.color] : undefined
  const checks = form ? readiness(form) : []
  // An external agent answers: nothing of Agentry's reaches it.
  const outside = form !== null && isOutside(form.brain) ? form.brain : null
  const offWords = outside === null ? undefined : `Not with ${brainName(outside, harnessList)}`
  const noteOf = (s: Section): string => offWords ?? (form ? tabNote(s, form, pending) : '')

  const missingBasics = readiness(form ?? emptyForm('')).filter((c) => !c.ok && ['Name', 'Description', 'Model'].includes(c.label)).length
  const basicsNote = missingBasics > 0 ? `${String(missingBasics)} needed` : ''
  const profileFields = form && (
    <>
      {draftInfo && (draftInfo.notes.length > 0 || draftInfo.sourceUrl) && (
        <Banner
          status="info"
          title="Review this draft before you save it."
          isDismissable
          dismissLabel="Hide"
          description={
            <VStack gap={1}>
              {draftInfo.notes.map((note) => <Text key={note} type="supporting">{note}</Text>)}
              {draftInfo.sourceUrl && (
                <>
                  <Link href={draftInfo.sourceUrl} target="_blank" rel="noopener noreferrer">{draftInfo.sourceUrl}</Link>
                  <Text type="supporting">Check the source&apos;s license before you share this agent.</Text>
                </>
              )}
            </VStack>
          }
        />
      )}
      <TextInput label="Name" value={form.name} onChange={(name) => set({ name })} placeholder="Inbox assistant" isRequired />
      <TextInput
        label="Description"
        value={form.description}
        onChange={(description) => set({ description })}
        placeholder="Sorts my inbox"
        isRequired
      />
      <BrainPickers
        value={form.brain}
        standard={followed}
        harnesses={harnessList}
        own={{ model: form.model, options: modelSelectorOptions(models, form.model) }}
        onChange={(brain, model) => set(model === undefined ? { brain } : { brain, model })}
      />
      <Selector label="Reasoning effort" options={EFFORTS} value={form.effort} onChange={(v) => set({ effort: v as EffortChoice })} isDisabled={outside !== null} description={offWords} />
      {!isBot && <HStack><ConnectAgent onChanged={readBrains} /></HStack>}
      {!isBot && outside === null && (form.brain === 'default' ? followed !== null : form.brain !== null) && (
        <Banner status="info" title="An agent thinks for this one, so its own tools, apps, skills and learning below do not apply." />
      )}
      {!agentId && outside === null && capData.presets.length > 0 && (
        <VStack gap={2}>
          <HStack gap={1} vAlign="center">
            <Text type="supporting" color="secondary">{`Start from: ${capData.presets.find((p) => p.id === form.preset)?.name ?? 'Standard'}`}</Text>
            <Button label={presetOpen ? 'Done' : 'Change'} size="sm" variant="ghost" onClick={() => setPresetOpen((o) => !o)} />
          </HStack>
          {presetOpen && <PresetCards presets={[...capData.presets].sort((a, b) => Number(b.id === 'standard') - Number(a.id === 'standard'))} value={form.preset} onChange={(preset) => set({ preset, toolGroups: {} })} />}
        </VStack>
      )}
      <TextArea
        label="Instructions"
        rows={16}
        containerXstyle={ui.instructions}
        controlXstyle={ui.instructionsControl}
        value={form.instructions}
        onChange={(instructions) => set({ instructions })}
        isDisabled={outside !== null}
        description={offWords}
        placeholder={'You keep my inbox under control.\nEach morning, sort new mail into Reply, Read later and Ignore, then draft replies for the first group.'}
      />
    </>
  )
  const preset = capData.presets.find((p) => p.id === form?.preset)?.name
  const overview = form && (
    <AgentMapView
      map={map}
      label={`What ${title} is made of`}
      about={
        <VStack gap={5}>
          {form.description.trim() !== '' && <Words>{form.description.trim()}</Words>}
          {preset !== undefined && outside === null && <DefinitionRow label="Preset">{preset}</DefinitionRow>}
          {outside === null && map?.brain.brain === null && form.instructions.trim() !== '' && <Part title="Instructions"><Words isQuote>{form.instructions.trim()}</Words></Part>}
        </VStack>
      }
      isStacked={!isWide}
      hasFailed={hasFailed}
      onRetry={reload}
      onEdit={edit}
      harnesses={harnessList}
      onChanged={reload}
    />
  )
  const capabilityBody = form && (offWords !== undefined ? <Text color="secondary">{offWords}</Text> : (
    <Entrance key={capability}>
    <VStack gap={5}>
    <Text type="supporting" color="secondary">{INTROS[capability]}</Text>
    {capability === 'tools' && (
      <VStack gap={4}>
        <CapabilitiesPanel
          groups={capData.groups}
          presets={capData.presets}
          kind={isBot ? 'bot' : 'agent'}
          preset={form.preset}
          toolGroups={form.toolGroups}
          onChange={(next) => set(next)}
          onPresetSaved={capData.reloadPresets}
        />
        <BrowserSetting value={form.browser} onChange={(browser) => set({ browser })} />
        <ScreenSetting value={form.screen} onChange={(screen) => set({ screen })} />
        <YourComputersSetting value={form.computers} onChange={(computers) => set({ computers })} />
        {!isBot && !builtIn && <McpServersSection agentId={agentId} tools={agentTools} onChange={(agent) => setAgentTools(agent.tools)} />}
        <ToolsPicker handedOver={form.handOverCoding ? HANDED_OVER_TOOLS : undefined} tools={tools} allTools={form.allTools} value={form.tools} onChange={(next) => set(next)} />
      </VStack>
    )}
    {capability === 'skills' && <SkillsSection agentId={agentId} value={form.skills} onChange={(skills) => set({ skills })} />}
    {capability === 'apps' && (
      <VStack gap={4}>
        <AppsSection connected={apps} value={form.apps} onChange={(grants) => set({ apps: grants })} sendPolicy={form.sendPolicy} onSendPolicy={(sendPolicy) => set({ sendPolicy })} />
        <ServersSection value={form.servers} onChange={(servers) => set({ servers })} />
      </VStack>
    )}
    {capability === 'approvals' && (
      <ApprovalsSetting mode={form.approvalMode} alwaysAllow={form.alwaysAllow} onMode={(approvalMode) => set({ approvalMode })} onAlwaysAllow={(alwaysAllow) => set({ alwaysAllow })} />
    )}
    {capability === 'subagents' && <SubagentsSection value={form} onChange={set} selfId={agentId} kind={isBot ? 'bot' : 'agent'} />}
    {capability === 'learning' && showLearning && (
      <LearningSection agentId={agentId} value={form.learning ?? NO_LEARNING} onChange={(learning) => set({ learning })} onPending={setPending} />
    )}
    </VStack>
    </Entrance>
  ))

  return (
    <div {...stylex.props(ui.shell)}>
      <div {...stylex.props(ui.header)} style={hue ? { backgroundColor: tint(hue, 8) } : undefined}>
        {form ? (
          <Popover
            isOpen={avatarOpen}
            onOpenChange={setAvatarOpen}
            label="Agent avatar"
            width={340}
            content={<AvatarPicker icon={form.icon} color={form.color} onChange={(patch) => set(patch)} />}
          >
            <button type="button" aria-label="Change avatar" title="Change avatar" {...stylex.props(ui.avatarButton)}>
              <AgentAvatar avatar={{ icon: form.icon, color: form.color }} size="lg" />
            </button>
          </Popover>
        ) : (
          <Skeleton width={56} height={56} radius={4} />
        )}
        <div {...stylex.props(ui.titles)}>
          <Heading level={2} maxLines={1}>{title}</Heading>
        </div>
        <IconButton label="Close" icon={<Icon icon={XMarkIcon} />} variant="ghost" size="sm" onClick={close} />
      </div>

      {!form ? (
        <div {...stylex.props(ui.body)} role="status" aria-busy="true" aria-label="Loading agent">
          <VStack gap={4} padding={6}>
            <Skeleton height={40} />
            <Skeleton height={40} index={1} />
            <Skeleton height={260} index={2} />
          </VStack>
          <VStack gap={4} padding={6}>
            <Skeleton height={32} />
            <Skeleton height={300} index={1} />
          </VStack>
        </div>
      ) : isWide ? (
        <div {...stylex.props(ui.split)}>
          <div {...stylex.props(ui.menu)}>
            <SectionNav<Place>
              label="Agent sections"
              value={section}
              onChange={setSection}
              sections={[
                { value: 'overview', label: 'Overview' },
                { value: 'basics', label: 'Basics', note: basicsNote },
                ...sections.map((s) => ({ ...s, note: noteOf(s.value), isDisabled: outside !== null, tone: outside === null && s.value === 'learning' && pending > 0 ? ('attention' as const) : undefined })),
              ]}
            />
          </div>
          {section === 'overview' ? (
            <section aria-label="Overview" {...stylex.props(ui.overview)}>{overview}</section>
          ) : section === 'basics' ? (
            <section ref={place} tabIndex={-1} aria-label="Profile" {...stylex.props(ui.basics, ui.place)}>
              {profileFields}
            </section>
          ) : (
            <section ref={place} tabIndex={-1} aria-label={sections.find((s) => s.value === section)?.label} {...stylex.props(ui.capabilities, ui.place)}>
              <div {...stylex.props(ui.panel)}><VStack maxWidth={760}>{capabilityBody}</VStack></div>
            </section>
          )}
        </div>
      ) : (
        <div {...stylex.props(ui.body)}>
          <div {...stylex.props(ui.tabs)}>
            <TabList value={section === 'overview' ? 'overview' : 'settings'} onChange={(v) => setSection(v === 'overview' ? 'overview' : 'basics')} role="tablist" hasDivider aria-label="Agent">
              <Tab value="overview" label="Overview" />
              <Tab value="settings" label="Settings" />
            </TabList>
          </div>
          {section === 'overview' ? <section aria-label="Overview" {...stylex.props(ui.overviewNarrow)}>{overview}</section> : <>
          <section ref={place} tabIndex={-1} aria-label="Profile" {...stylex.props(ui.profile, ui.place)}>
            {profileFields}
          </section>

          <section aria-label="Capabilities" {...stylex.props(ui.capabilities)}>
            <div {...stylex.props(ui.tabs)}>
              <TabList value={capability} onChange={(v) => setSection(v as Section)} role="tablist" hasDivider aria-label="Capabilities">
                {sections.map((s) => (
                  <Tab
                    key={s.value}
                    value={s.value}
                    label={s.label}
                    panelId="agent-capability-panel"
                    endContent={outside !== null ? undefined : <Text type="supporting" color="secondary">{noteOf(s.value)}</Text>}
                  />
                ))}
              </TabList>
            </div>
            <div {...stylex.props(ui.panel)} role="tabpanel" id="agent-capability-panel" tabIndex={-1} aria-label={sections.find((s) => s.value === capability)?.label}>
              {capabilityBody}
            </div>
          </section>
          </>}
        </div>
      )}

      <div {...stylex.props(ui.footer)}>
        <div {...stylex.props(ui.checks)}>
          {error !== null ? (
            <HStack gap={1} vAlign="center" role="alert">
              <Icon icon={ExclamationCircleIcon} size="sm" color="error" />
              <Text>{error}</Text>
            </HStack>
          ) : (
            <HStack gap={4} wrap="wrap" role="list" aria-label="Before you save">
              {checks.map((c) => (
                <HStack key={c.label} gap={1} vAlign="center" role="listitem">
                  <Icon icon={c.ok ? CheckCircleIcon : ExclamationCircleIcon} size="sm" color={c.ok ? 'success' : c.required ? 'error' : 'secondary'} />
                  <Text type="supporting" color={c.ok ? 'secondary' : 'primary'}>
                    {c.ok ? c.label : c.label === 'Tools' ? 'Choose at least one tool' : c.required ? `${c.label} needed` : `Add ${c.label.toLowerCase()}`}
                  </Text>
                </HStack>
              ))}
            </HStack>
          )}
        </div>
        {agentId && <Button label="Delete" variant="ghost" onClick={() => setConfirmDelete(true)} />}
        <Button label="Cancel" variant="ghost" onClick={close} />
        <Button label={saved ? 'Saved' : agentId ? 'Save changes' : 'Create agent'} variant="primary" isLoading={saving} isDisabled={!form} onClick={() => void save()} />
      </div>

      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={(open) => !open && setConfirmDelete(false)}
        title="Delete agent?"
        description="The agent is deleted for good. Chats already started with it keep working."
        actionLabel="Delete"
        onAction={() => void remove()}
        cancelLabel="Cancel"
      />
    </div>
  )
}
