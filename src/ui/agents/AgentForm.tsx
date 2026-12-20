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
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, ExclamationCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { HostToolInfo, OAIAgent } from '@/api/types'
import { connectedAppsMemo, hostToolsMemo, modelsMemo } from '@/agents/form-data'
import { agentToForm, delegationError, descriptionError, emptyForm, formToParams, MAX_SUBAGENTS, type AgentForm as FormState, type EffortChoice } from '@/agents/form'
import { applyDraft, pendingDraft, type PendingDraft } from '@/agents/draft'
import { useCapabilityData } from '@/agents/use-capability-data'
import { goToLogin } from '@/chat/use-conversation'
import { HUES, tint } from '@/ui/brand/palette'
import { AgentAvatar } from './AgentAvatar'
import { AppsSection } from './AppsSection'
import { AvatarPicker } from './AvatarPicker'
import { DelegationSection } from './DelegationSection'
import { HandOverCoding } from './HandOverCoding'
import { HANDED_OVER_TOOLS, codingTools, harnesses as harnessApi, type Harness } from '@/coding/tools'
import { brainValue, parseBrainValue, type Brain } from '@/coding/brain'
import { brainIcon, brainOptions, withAgentryIcon } from '@/ui/agents/brain-options'
import { LearningSection, NO_LEARNING } from './LearningSection'
import { SkillsSection } from './SkillsSection'
import { McpServersSection } from './McpServersSection'
import { ToolsPicker } from './ToolsPicker'
import { CapabilitiesPanel } from './CapabilitiesPanel'
import { PresetCards } from '@/ui/shared/PresetCards'
import { Entrance } from '@/ui/shared/Entrance'
import { ApprovalsSetting } from '@/ui/shared/ApprovalsSetting'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { APPROVAL_LEVELS } from '@/approvals/levels'
import { SECTION_NAV_QUERY, SectionNav } from '@/ui/shared/SectionNav'

const EFFORTS: { value: EffortChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' },
]

type Section = 'tools' | 'skills' | 'apps' | 'approvals' | 'subagents' | 'learning'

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
  return [
    { label: 'Name', ok: form.name.trim() !== '', required: true },
    { label: 'Description', ok: descriptionError(form.description) === null, required: true },
    { label: 'Model', ok: form.model !== '', required: true },
    { label: 'Tools', ok: form.allTools || form.tools.length > 0, required: true },
    { label: 'Instructions', ok: form.instructions.trim().length >= 20, required: false },
  ]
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

const FOLLOW_DEFAULT = 'brain-default'

export function AgentForm({ agentId, fromDraft = false, onClose, onSaved }: {
  agentId?: string
  /** Start from the held draft (an import or a chat's subagent); nothing is saved until Save. */
  fromDraft?: boolean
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
  const [section, setSection] = useState<Section | 'basics'>('basics')
  const capability: Section = section === 'basics' ? 'tools' : section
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
  // The agents that can be a brain, the owner's default brain, and whether this agent had its own choice when loaded.
  const [harnessList, setHarnessList] = useState<Harness[]>([])
  const [defaultBrain, setDefaultBrain] = useState<Brain | null>(null)
  const [hadBrain, setHadBrain] = useState(false)
  // The agent's saved `tools` (MCP servers); they change through their own endpoints, not Save.
  const [agentTools, setAgentTools] = useState<OAIAgent['tools']>([])
  const [pending, setPending] = useState(0)
  const capData = useCapabilityData()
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
    if (showLearning && typeof window !== 'undefined' && window.location.hash === '#learning') setSection('learning')
    if (isBot && section === 'learning') setSection('tools')
  }, [showLearning, isBot, section])
  // Narrow screens put the tabs below the profile fields: bring the Learning tab into view once it renders.
  const formReady = form !== null
  useEffect(() => {
    if (isWide || !showLearning || !formReady || typeof window === 'undefined' || window.location.hash !== '#learning') return
    const frame = window.requestAnimationFrame(() => document.getElementById('agent-capability-panel')?.scrollIntoView({ block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [isWide, showLearning, formReady])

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
        setHadBrain(agent?.brain !== undefined)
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
    const fail = (where: Section | 'basics', message: string) => {
      setSection(where)
      setError(message)
    }
    if (!form.name.trim()) return fail('basics', 'Give the agent a name.')
    const descriptionProblem = descriptionError(form.description)
    if (descriptionProblem) return fail('basics', descriptionProblem)
    if (!form.model) return fail('basics', 'Choose a model.')
    if (!form.allTools && form.tools.length === 0) return fail('tools', 'Choose at least one tool, or allow every tool.')
    const delegationProblem = delegationError(form.delegation)
    if (delegationProblem) return fail('subagents', delegationProblem)
    setSaving(true)
    setError(null)
    try {
      const params = formToParams(form, tools.map((t) => t.name))
      // A saved agent that went back to following the default drops its own choice.
      const updateParams = form.brain === 'default' && hadBrain ? { ...params, brain: 'default' as const } : params
      // Bot learning is always enabled by the API; don't let the generic agent editor
      // overwrite its stored preference with the form's default (off) value.
      if (isBot) delete params.learning
      if (agentId) {
        await api.updateAgent(agentId, updateParams)
        modelsMemo.clear()
        setSaved(true)
        onSaved?.('updated')
      } else {
        await api.createAgent(params)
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
      <HStack gap={3}>
        <StackItem size="fill">
          {isBot ? (
            <Selector label="Model" options={modelSelectorOptions(models, form.model)} value={form.model} onChange={(model) => set({ model })} />
          ) : (
            <Selector
              label="Model"
              hasSearch={models.length + harnessList.reduce((count, entry) => count + (entry.models?.length ?? 0), 0) > 8}
              options={[
                { type: 'section' as const, title: 'Default', options: [{ value: FOLLOW_DEFAULT, label: 'Follow my default', icon: brainIcon(defaultBrain) }] },
                { type: 'section' as const, title: 'Agentry', options: withAgentryIcon(modelSelectorOptions(models, form.model)) },
                ...brainOptions(harnessList, typeof form.brain === 'object' ? form.brain : null),
              ]}
              value={form.brain === 'default' ? FOLLOW_DEFAULT : form.brain === null ? form.model : brainValue(form.brain)}
              onChange={(value) => {
                if (value === FOLLOW_DEFAULT) { set({ brain: 'default' }); return }
                const chosen = parseBrainValue(value)
                if (chosen !== undefined) { set({ brain: chosen }); return }
                // An Agentry model: the agent's own loop, on purpose when the default would have been an agent.
                set({ model: value, brain: form.brain === 'default' && defaultBrain === null ? 'default' : null })
              }}
            />
          )}
        </StackItem>
        <StackItem size="fill">
          <Selector label="Reasoning effort" options={EFFORTS} value={form.effort} onChange={(v) => set({ effort: v as EffortChoice })} />
        </StackItem>
      </HStack>
      {!isBot && (form.brain === 'default' ? defaultBrain !== null : form.brain !== null) && (
        <Banner status="info" title="An agent thinks for this one, so its own tools, apps, skills and learning below do not apply." />
      )}
      {!agentId && capData.presets.length > 0 && (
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
        placeholder={'You keep my inbox under control.\nEach morning, sort new mail into Reply, Read later and Ignore, then draft replies for the first group.'}
      />
    </>
  )
  const capabilityBody = form && (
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
        <SettingList>
          <SettingRow title="Web browser">
            <SegmentedControl label="Web browser" value={form.browser} onChange={(browser) => set({ browser: browser as 'auto' | 'on' | 'off' })}>
              <SegmentedControlItem value="auto" label="Auto (when the sandbox has a browser)" />
              <SegmentedControlItem value="on" label="On" />
              <SegmentedControlItem value="off" label="Off" />
            </SegmentedControl>
          </SettingRow>
        </SettingList>
        {!isBot && !builtIn && <McpServersSection agentId={agentId} tools={agentTools} onChange={(agent) => setAgentTools(agent.tools)} />}
        <ToolsPicker handedOver={form.handOverCoding ? HANDED_OVER_TOOLS : undefined} tools={tools} allTools={form.allTools} value={form.tools} onChange={(next) => set(next)} />
      </VStack>
    )}
    {capability === 'skills' && <SkillsSection agentId={agentId} value={form.skills} onChange={(skills) => set({ skills })} />}
    {capability === 'apps' && (
      <AppsSection connected={apps} value={form.apps} onChange={(grants) => set({ apps: grants })} sendPolicy={form.sendPolicy} onSendPolicy={(sendPolicy) => set({ sendPolicy })} />
    )}
    {capability === 'approvals' && (
      <ApprovalsSetting mode={form.approvalMode} alwaysAllow={form.alwaysAllow} onMode={(approvalMode) => set({ approvalMode })} onAlwaysAllow={(alwaysAllow) => set({ alwaysAllow })} />
    )}
    {capability === 'subagents' && (
      <VStack gap={4}>
        <SettingList>
          <SettingRow>
            <Switch
              label="Let this agent delegate to subagents"
              value={form.subagents}
              onChange={(subagents) => set({ subagents })}
            />
          </SettingRow>
        </SettingList>
        {form.subagents && (
          <>
            <SettingList>
              <SettingRow
                title="Most at once"
                control={
                  <SegmentedControl label="Most subagents at once" size="sm" value={String(form.maxSubagents)} onChange={(n) => set({ maxSubagents: Number(n) })}>
                    {Array.from({ length: MAX_SUBAGENTS }, (_, i) => String(i + 1)).map((n) => <SegmentedControlItem key={n} value={n} label={n} />)}
                  </SegmentedControl>
                }
              />
            </SettingList>
            <DelegationSection value={form.delegation} onChange={(delegation) => set({ delegation })} selfId={agentId} />
          </>
        )}
        <HandOverCoding value={form.handOverCoding} onChange={(handOverCoding) => set({ handOverCoding })} delegationOn={form.subagents && form.delegation.mode !== 'off'} />
      </VStack>
    )}
    {capability === 'learning' && showLearning && (
      <LearningSection agentId={agentId} value={form.learning ?? NO_LEARNING} onChange={(learning) => set({ learning })} onPending={setPending} />
    )}
    </VStack>
    </Entrance>
  )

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
            <SectionNav<Section | 'basics'>
              label="Agent sections"
              value={section}
              onChange={setSection}
              sections={[
                { value: 'basics', label: 'Basics', note: basicsNote },
                ...sections.map((s) => ({ ...s, note: tabNote(s.value, form, pending), tone: s.value === 'learning' && pending > 0 ? ('attention' as const) : undefined })),
              ]}
            />
          </div>
          {section === 'basics' ? (
            <section aria-label="Profile" {...stylex.props(ui.basics)}>
              {profileFields}
            </section>
          ) : (
            <section aria-label={sections.find((s) => s.value === section)?.label} {...stylex.props(ui.capabilities)}>
              <div {...stylex.props(ui.panel)}><VStack maxWidth={760}>{capabilityBody}</VStack></div>
            </section>
          )}
        </div>
      ) : (
        <div {...stylex.props(ui.body)}>
          <section aria-label="Profile" {...stylex.props(ui.profile)}>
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
                    endContent={<Text type="supporting" color="secondary">{tabNote(s.value, form, pending)}</Text>}
                  />
                ))}
              </TabList>
            </div>
            <div {...stylex.props(ui.panel)} role="tabpanel" id="agent-capability-panel" aria-label={sections.find((s) => s.value === capability)?.label}>
              {capabilityBody}
            </div>
          </section>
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
