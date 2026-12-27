'use client'

/**
 * One bot's details, docked beside its chat: a short list of what it is, each
 * row opening its own page in the same column. Only profile data and where it
 * works are editable; bot capabilities and learning are managed here instead
 * of sending bot owners into the saved-agent editor.
 */
import { modelSelectorOptions } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { Banner } from '@astryxdesign/core/Banner'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { Popover } from '@astryxdesign/core/Popover'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { NARROW_QUERY } from '@/ui/shell/SidePanel'
import { ChatBubbleLeftEllipsisIcon, ChatBubbleLeftRightIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, FilmIcon, IdentificationIcon, RectangleGroupIcon, LightBulbIcon, ServerStackIcon, ShieldCheckIcon, SparklesIcon, TrashIcon, UserGroupIcon, WrenchScrewdriverIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { FormEvent } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { brainFields, brainName, brainOf, isOutside, type Brain, type BrainRecord } from '@/coding/brain'
import { BrainPickers } from '@/ui/agents/BrainPickers'
import { HANDED_OVER_TOOLS, codingTools, harnesses as harnessApi, type Harness } from '@/coding/tools'
import { onModelsChanged } from '@/api/models-changed'
import type { AgentSchedule, ApprovalMode, BotComputer, ChannelBinding, BotComputerKind, AgentAppGrants, AgentLearning, AgentLearningSettings, AgentSkillSelection, Bot, BotDepartment, BotPresence, HostToolInfo, OAIAgent, SandboxEnvironment, UpdateBotParams } from '@/api/types'
import { connectedAppsMemo, hostToolsMemo } from '@/agents/form-data'
import { agentToForm, delegationError, descriptionError, grantsOf, type AgentForm, type EffortChoice } from '@/agents/form'
import { EFFORTS } from '@/agents/efforts'
import { describeAgent, type MapSettings } from '@/agents/map'
import { useMapKnown } from '@/agents/use-map-known'
import { AgentMapView } from '@/ui/agents/AgentMapView'
import { pickable, useInDesktopApp } from '@/ui/shared/choose-folder'
import { botParts } from '@/ui/bots/bot-map'
import { BrowserSetting, ScreenSetting, YourComputersSetting } from '@/ui/agents/BrowserSetting'
import { ConnectAgent } from '@/ui/agents/ConnectAgent'
import { SubagentsSection, type SubagentSettings } from '@/ui/agents/SubagentsSection'
import { goToLogin } from '@/chat/use-conversation'
import { LearningSection, pendingCount } from '@/ui/agents/LearningSection'
import { AppsSection } from '@/ui/agents/AppsSection'
import { ServersSection } from '@/ui/agents/ServersSection'
import { SkillsSection } from '@/ui/agents/SkillsSection'
import { CapabilitiesPanel } from '@/ui/agents/CapabilitiesPanel'
import { PlaceTools } from './PlaceTools'
import { useCapabilityData } from '@/agents/use-capability-data'
import type { ToolGroupModes } from '@/api/types'
import { mcpRows, transportWhere } from '@/ui/agents/McpServersSection'
import { ToolsPicker } from '@/ui/agents/ToolsPicker'
import { BotChats } from '@/ui/bots/BotChats'
import { BotRoutines } from '@/ui/bots/BotRoutines'
import { BotReplays } from '@/ui/bots/BotReplays'
import { BotAvatar, botMascotOf } from '@/ui/bots/BotAvatar'
import { BotMascotPicker } from '@/ui/bots/BotMascotPicker'
import { canChatIn } from '@/ui/sandboxes/format'
import { BotComputerSection } from '@/ui/bots/BotComputerSection'
import { botComputerRow, computerLocation, computerOf, computerTitle } from '@/ui/bots/computer'
import { useLocations } from '@/sandboxes/use-locations'
import { ApprovalsSetting } from '@/ui/shared/ApprovalsSetting'
import { APPROVAL_LEVELS, approvalModeOf } from '@/approvals/levels'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

const handleKey = (value: string) => value.trim().replace(/^@/, '').toLowerCase()

/** The handles the bot may address, or null for the owner-wide roster. */
type Section = 'overview' | 'chats' | 'subagents' | 'profile' | 'behaviour' | 'where' | 'routines' | 'memory' | 'tools' | 'apps' | 'skills' | 'approvals' | 'replays'
type BotAgentSettings = {
  allTools: boolean
  tools: string[]
  deniedTools: string[]
  apps: AgentAppGrants | null
  sendPolicy: 'ask' | 'auto'
  servers: string[] | null
  skills: AgentSkillSelection | null
  preset: string | null
  toolGroups: ToolGroupModes
  /** Agentry's own switches behind the Ask Agentry button; `null`: as `toolGroups`. */
  appToolGroups: ToolGroupModes | null
  browser: AgentForm['browser']
  screen: boolean
  computers: AgentForm['computers']
} & SubagentSettings

/** What every bot does, whatever is stored: learn and remember. Whether new skills need approval is its own choice. */
const BOT_LEARNING = { enabled: true, memory: true, auto_approve: false }

/** The sections that belong to Agentry's own loop (tools, apps, skills, subagents): off with an agent as the brain, except what it is given (`docs/brain.md`). Its notes always apply. */
const AGENTRY_ONLY: ReadonlySet<Section> = new Set<Section>(['tools', 'apps', 'skills', 'subagents'])

/** What does not reach an external agent: it takes the messages and nothing else. */
const OUTSIDE_OFF: ReadonlySet<Section> = new Set<Section>([...AGENTRY_ONLY, 'memory', 'approvals'])

/** What Claude Code is given on This computer. One that answers in the chat itself is given all of them. */
const BRIDGED: ReadonlySet<Section> = new Set<Section>(['tools', 'apps'])

/** The section that changes a part of the picture; the brain is on the first page (`null`). */
const EDIT_AT: Record<string, Section | null> = { basics: null, tools: 'tools', browser: 'tools', apps: 'apps', skills: 'skills', learning: 'memory', screen: 'where', computers: 'where', where: 'where', approvals: 'approvals', subagents: 'subagents', behaviour: 'behaviour', routines: 'routines' }

const TITLES: Record<Section, string> = { overview: 'Overview', chats: 'Chats', profile: 'Profile', behaviour: 'Behaviour', where: 'Where it works', routines: 'Routines', memory: 'What it remembers', tools: 'Tools', apps: 'Apps', skills: 'Skills', subagents: 'Subagents', approvals: 'Approvals', replays: 'Replays' }

export function BotDetails({ bot, bots, model, chatBrain, onClose, onSaved }: {
  bot: Bot
  bots: Bot[]
  model?: string | undefined
  /** Which external agent the open chat runs on (null: none); a chat keeps it when the bot moves. Absent without a chat. */
  chatBrain?: Brain | null | undefined
  onClose(): void
  onSaved(next: Bot | null): void
}) {
  const [name, setName] = useState(bot.name)
  const [description, setDescription] = useState(bot.description ?? '')
  const [instructions, setInstructions] = useState('')
  const [handle, setHandle] = useState(bot.handle)
  const [greeting, setGreeting] = useState(bot.greeting ?? '')
  const [picked, setPicked] = useState<string[]>(bot.contact_scope ?? [])
  const [pickQuery, setPickQuery] = useState('')
  const crowned = bot.crowned === true
  const [departments, setDepartments] = useState<BotDepartment[]>([])
  const [departmentId, setDepartmentId] = useState(bot.department_id ?? '')
  const [askMode, setAskMode] = useState<'everyone' | 'some'>(bot.contact_scope === null ? 'everyone' : 'some')
  useEffect(() => {
    void api.listBotDepartments().then((list) => setDepartments(list.data)).catch(() => undefined)
  }, [])
  const [presence, setPresence] = useState<BotPresence>(bot.presence === 'paused' ? 'paused' : 'available')
  const [presenceTouched, setPresenceTouched] = useState(false)
  const [avatar, setAvatar] = useState(() => botMascotOf(bot))
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(() => approvalModeOf(bot.approval_mode))
  const [alwaysAllow, setAlwaysAllow] = useState<string[]>(() => bot.always_allow ?? [])
  const [recordScreen, setRecordScreen] = useState(() => bot.record_screen !== false)
  const [computerKind, setComputerKind] = useState<BotComputerKind>(() => computerOf(bot).kind)
  const [environmentId, setEnvironmentId] = useState(computerOf(bot).environment_id ?? '')
  const [computerRow, setComputerRow] = useState<BotComputer | undefined>(undefined)
  const [computerService, setComputerService] = useState<string | undefined>(computerOf(bot).service_id)
  const { locations, isComputer } = useLocations()
  useEffect(() => {
    // One list call; an older API without it just leaves the state line out.
    let alive = true
    Promise.resolve().then(() => api.listBotComputers()).then((list) => { if (alive) setComputerRow(botComputerRow(list.data, bot.id)) }, () => {})
    return () => { alive = false }
  }, [bot.id, bot.updated_at])
  const [sandboxes, setSandboxes] = useState<SandboxEnvironment[] | null>(null)
  const [environments, setEnvironments] = useState<SandboxEnvironment[] | null>(null)
  const [section, setSection] = useState<Section | null>(null)
  // A section opened by Edit in the picture goes back to the picture.
  const [isFromOverview, setIsFromOverview] = useState(false)
  const narrow = useMediaQuery(NARROW_QUERY)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [agentSettings, setAgentSettings] = useState<BotAgentSettings | null>(null)
  const capData = useCapabilityData()
  // The bot's saved model; `model` (the open chat's) only stands in until it loads.
  const [savedModel, setSavedModel] = useState<string | null>(null)
  const [models, setModels] = useState<ModelOption[]>([])
  const [savingModel, setSavingModel] = useState(false)
  // What the bot stores about its brain, as last read or saved.
  const [stored, setStored] = useState<BrainRecord>({})
  // The bot's own brain (undefined: none chosen, it follows the owner's default; null: Agentry's own loop on purpose).
  const ownBrain = brainOf(stored)
  const [defaultBrain, setDefaultBrain] = useState<Brain | null>(null)
  const brain = ownBrain === undefined ? defaultBrain : ownBrain
  const [harnessList, setHarnessList] = useState<Harness[]>([])
  const [inChatTools, setInChatTools] = useState<string[]>([])
  const readBrains = () => void harnessApi.list().then((list) => setHarnessList(list.data), () => {})
  const [effort, setEffort] = useState<EffortChoice>('auto')
  useEffect(() => {
    let alive = true
    void harnessApi.list().then((list) => { if (alive) setHarnessList(list.data) }, () => {})
    void codingTools.list().then((list) => {
      if (!alive) return
      setDefaultBrain(list.default_brain ?? null)
      setInChatTools((list.data ?? []).filter((tool) => tool.in_chat === true).map((tool) => tool.id))
    }, () => {})
    return () => { alive = false }
  }, [])
  useEffect(() => {
    let alive = true
    const load = () => Promise.resolve().then(() => api.models()).then((list) => { if (alive) setModels(list) }, () => {})
    void load()
    const unsubscribe = onModelsChanged(() => void load())
    return () => { alive = false; unsubscribe() }
  }, [])
  const [agentTools, setAgentTools] = useState<OAIAgent['tools']>([])
  const [hostTools, setHostTools] = useState<HostToolInfo[]>([])
  const [connectedApps, setConnectedApps] = useState<string[] | null>(null)
  const [learning, setLearning] = useState<AgentLearning | null>(null)
  const [routines, setRoutines] = useState<AgentSchedule[] | null>(null)
  const [channels, setChannels] = useState<ChannelBinding[] | null>(null)
  const [configLoading, setConfigLoading] = useState(true)
  useEffect(() => {
    let alive = true
    void Promise.all([
      api.getAgent(bot.id),
      hostToolsMemo.get().catch(() => [] as HostToolInfo[]),
      connectedAppsMemo.get().catch(() => null),
    ]).then(([agent, tools, apps]) => {
      if (!alive) return
      const allow = agent.host_tools?.allow
      const form = agentToForm(agent)
      setEffort(form.effort)
      setAgentSettings({
        allTools: !allow || allow.length === 0,
        tools: allow ?? [],
        deniedTools: agent.host_tools?.deny ?? [],
        apps: grantsOf(agent),
        sendPolicy: agent.send_policy === 'auto' ? 'auto' : 'ask',
        servers: agent.mcp_servers ?? null,
        skills: agent.skills ?? null,
        preset: agent.preset ?? null,
        toolGroups: agent.tool_groups ?? {},
        appToolGroups: agent.app_tool_groups ?? null,
        browser: form.browser,
        screen: form.screen,
        computers: form.computers,
        subagents: form.subagents,
        maxSubagents: form.maxSubagents,
        delegation: form.delegation,
        handOverCoding: form.handOverCoding,
      })
      takeBrain(agent)
      setAgentTools(agent.tools ?? [])
      setDescription(agent.description ?? agent.metadata?.description ?? bot.description ?? '')
      setInstructions(agent.instructions ?? '')
      setHostTools(tools)
      setConnectedApps(apps)
      setConfigLoading(false)
    }).catch((err: unknown) => {
      if (!alive) return
      setConfigLoading(false)
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load bot settings.')
    })
    return () => { alive = false }
  }, [bot.id])
  useEffect(() => {
    let alive = true
    // The row values are extras: a failed read just leaves them out.
    Promise.resolve().then(() => api.getLearning(bot.id)).then((value) => { if (alive) setLearning(value) }, () => {})
    Promise.all([
      api.listSessions({ metadata: { bot_id: bot.id }, limit: 100 }),
      api.listSchedules({ limit: 100 }),
    ]).then(([sessions, schedules]) => {
      if (!alive) return
      const sessionIds = new Set(sessions.data.map((session) => session.id))
      setRoutines(schedules.data.filter((schedule) => sessionIds.has(schedule.session_id)))
    }, () => {})
    return () => { alive = false }
  }, [bot.id])
  useEffect(() => {
    // A failed list leaves no sandbox and the saved choice; the other fields still save.
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => {
        setEnvironments(list.data)
        setSandboxes(pickable(list.data).filter((env) => env.provider !== 'local' && canChatIn(env)))
      }, () => setSandboxes(null))
  }, [])
  const [error, setError] = useState<string | null>(null)

  const openSection = (next: Section) => {
    setName(bot.name)
    setDescription(bot.description ?? '')
    if (next === 'profile' || next === 'overview') void api.getAgent(bot.id).then((agent) => setInstructions(agent.instructions ?? ''), () => {})
    setHandle(bot.handle)
    setGreeting(bot.greeting ?? '')
    setPicked(bot.contact_scope ?? [])
    setPickQuery('')
    setPresence(bot.presence === 'paused' ? 'paused' : 'available')
    setPresenceTouched(false)
    setAvatar(botMascotOf(bot))
    setAvatarOpen(false)
    setComputerKind(computerOf(bot).kind)
    setRecordScreen(bot.record_screen !== false)
    setApprovalMode(approvalModeOf(bot.approval_mode))
    setAlwaysAllow(bot.always_allow ?? [])
    setEnvironmentId(computerOf(bot).environment_id ?? '')
    setComputerService(computerOf(bot).service_id)
    setError(null)
    setSection(next)
  }

  /** Leaves a section: to the picture when Edit there opened it, else to the list. */
  const leave = () => {
    if (isFromOverview && section !== 'overview') openSection('overview')
    else setSection(null)
    setIsFromOverview(false)
  }

  /** The computer, only when it changed. An API without computers gets the old sandbox id instead. */
  const computerPatch = (): UpdateBotParams => {
    const before = computerOf(bot)
    const chosenId = computerKind === 'sandbox' ? environmentId : ''
    const isOnService = computerKind === 'shared' || computerKind === 'own' || computerKind === 'desktop'
    const isMoved = isOnService && computerService !== undefined && computerService !== before.service_id
    if (!isMoved && computerKind === before.kind && chosenId === (computerKind === 'sandbox' ? before.environment_id ?? '' : '')) return {}
    if (bot.computer === undefined) return { environment_id: chosenId === '' ? null : chosenId }
    return { computer: computerKind === 'sandbox' ? { kind: computerKind, environment_id: environmentId } : { kind: computerKind, ...(isOnService && computerService !== undefined ? { service_id: computerService } : {}) } }
  }
  const key = handleKey(handle)
  const handleError = !key ? 'A handle is required.' : bots.some((other) => other.id !== bot.id && handleKey(other.handle) === key) ? 'This handle is already used.' : null
  const save = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (section === 'profile' && !name.trim()) {
      setError('A bot name is required.')
      return
    }
    if (section === 'profile') {
      const problem = descriptionError(description)
      if (problem) {
        setError(problem)
        return
      }
    }
    if (handleError !== null) {
      // The handle already has an inline status.
      return
    }
    if (section === 'where' && computerKind === 'sandbox' && environmentId === '') {
      setError('Pick a sandbox, or choose another place.')
      return
    }
    setSaving(true)
    setError(null)
    void (async () => {
      if (crowned) {
        // Its name, look and brief are Agentry's own; what it works on and how much it may do are the owner's.
        if (section === 'where' && agentSettings !== null) await api.updateAgent(bot.id, { screen: agentSettings.screen, computers: agentSettings.computers })
        const saved = await api.updateBot(bot.id, {
          ...(presenceTouched ? { presence } : {}),
          ...computerPatch(),
          ...(recordScreen !== (bot.record_screen !== false) ? { record_screen: recordScreen } : {}),
          ...(section === 'approvals' ? { approval_mode: approvalMode, always_allow: alwaysAllow } : {}),
        })
        onSaved(saved)
        leave()
        return
      }
      await api.updateAgent(bot.id, { name: name.trim(), description: description.trim(), instructions, ...(section === 'where' && agentSettings !== null ? { screen: agentSettings.screen, computers: agentSettings.computers } : {}) })
      const saved = await api.updateBot(bot.id, {
        handle: key,
        greeting: greeting.trim() === '' ? null : greeting,
        contact_scope: askMode === 'everyone' ? null : picked,
        ...(departmentId !== (bot.department_id ?? '') ? { department_id: departmentId === '' ? null : departmentId } : {}),
        // Live working/needs_you state is set by the turn engine; an untouched
        // selector must never write an "available" over it.
        ...(presenceTouched ? { presence } : {}),
        ...computerPatch(),
        ...(recordScreen !== (bot.record_screen !== false) ? { record_screen: recordScreen } : {}),
        ...(section === 'approvals' ? { approval_mode: approvalMode, always_allow: alwaysAllow } : {}),
        color: avatar.color,
        mascot_body: avatar.body,
        mascot_face: avatar.face,
        // An older API does not know textures.
        ...(avatar.texture !== (bot.mascot_texture ?? 'glossy') ? { mascot_texture: avatar.texture } : {}),
      })
      onSaved(saved)
      leave()
    })().catch((err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save the bot settings.')
    }).finally(() => setSaving(false))
  }

  /** Reads the brain and the model of Agentry's own loop from the bot's record (beside an external agent `model` is that agent's own). */
  function takeBrain(agent: BrainRecord) {
    setStored({ brain: agent.brain, runs_on: agent.runs_on, model: agent.model })
    setSavedModel(typeof agent.runs_on === 'string' ? null : agent.model ?? null)
  }

  function changeBrain(next: Brain | null | 'default') {
    const before = { stored, savedModel }
    const fields = brainFields(next, stored, defaultBrain)
    setStored(isOutside(next) ? { runs_on: next.runs_on, model: next.model ?? null } : next === 'default' ? {} : { brain: next })
    setSavingModel(true)
    setError(null)
    // The list and the chat's header show the brain: have them read the bot again.
    api.updateAgent(bot.id, fields).then((agent) => { if (agent?.id === bot.id) takeBrain(agent); onSaved(bot) }, (err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      setStored(before.stored)
      setSavedModel(before.savedModel)
      setError(err instanceof ApiError ? err.message : 'Could not change the brain.')
    }).finally(() => setSavingModel(false))
  }

  function changeModel(next: string) {
    const before = savedModel
    if (next === before) return
    setSavedModel(next)
    setSavingModel(true)
    setError(null)
    api.updateAgent(bot.id, { model: next }).catch((err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      setSavedModel(before)
      setError(err instanceof ApiError ? err.message : 'Could not change the model.')
    }).finally(() => setSavingModel(false))
  }

  function changeLearning(next: AgentLearningSettings) {
    const apply = (settings: AgentLearningSettings) => setLearning((cur) => cur && { ...cur, settings })
    const before = learning?.settings ?? BOT_LEARNING
    apply(next)
    setError(null)
    api.updateAgent(bot.id, { learning: next }).catch((err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      apply(before)
      setError(err instanceof ApiError ? err.message : 'Could not save learning settings.')
    })
  }

  function changeEffort(next: EffortChoice) {
    const before = effort
    setEffort(next)
    setError(null)
    api.updateAgent(bot.id, { reasoning: next === 'auto' ? null : { effort: next } }).catch((err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      setEffort(before)
      setError(err instanceof ApiError ? err.message : 'Could not change the reasoning effort.')
    })
  }

  async function saveAgentSettings() {
    if (agentSettings === null) return
    setSaving(true)
    setError(null)
    try {
      if (section === 'tools') {
        await api.updateAgent(bot.id, {
          // Agentry's own tool list changes with the place it is in; its groups are the owner's switches.
          ...(crowned ? {} : { host_tools: { allow: agentSettings.allTools ? null : agentSettings.tools, deny: agentSettings.deniedTools }, preset: agentSettings.preset }),
          tool_groups: agentSettings.toolGroups,
          ...(crowned && agentSettings.appToolGroups !== null ? { app_tool_groups: agentSettings.appToolGroups } : {}),
          browser: agentSettings.browser === 'on' ? true : agentSettings.browser === 'off' ? false : null,
          screen: agentSettings.screen,
          computers: agentSettings.computers,
        })
      } else if (section === 'subagents') {
        const problem = delegationError(agentSettings.delegation)
        if (problem !== null) { setError(problem); return }
        await api.updateAgent(bot.id, {
          multi_agent: { enabled: agentSettings.subagents, ...(agentSettings.subagents ? { max_concurrent_subagents: agentSettings.maxSubagents } : {}) },
          delegation: agentSettings.delegation,
          hand_over_coding: agentSettings.handOverCoding,
        })
      } else if (section === 'apps') {
        await api.updateAgent(bot.id, { apps: agentSettings.apps, send_policy: agentSettings.sendPolicy, ...(agentSettings.servers === null ? {} : { mcp_servers: agentSettings.servers }) })
      } else if (section === 'skills') {
        await api.updateAgent(bot.id, { skills: agentSettings.skills })
      }
      onSaved(bot)
      leave()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save bot settings.')
    } finally {
      setSaving(false)
    }
  }

  async function removeBot() {
    setSaving(true)
    setError(null)
    try {
      await api.deleteBot(bot.id)
      onSaved(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not delete this bot.')
    } finally {
      setSaving(false)
      setConfirmDelete(false)
    }
  }

  const waiting = learning === null ? 0 : pendingCount(learning)
  const memory = learning === null ? undefined
    : waiting > 0 ? `${waiting} to review`
      : learning.notes.length === 0 ? 'Nothing yet' : `${learning.notes.length} notes`
  type Row = { section: Section; icon: typeof ClockIcon; value?: string | undefined }
  const allRows: Row[] = [
    { section: 'overview', icon: RectangleGroupIcon },
    { section: 'chats', icon: ChatBubbleLeftRightIcon },
    { section: 'profile', icon: IdentificationIcon },
    { section: 'memory', icon: LightBulbIcon, value: memory },
    { section: 'routines', icon: ClockIcon, value: routines === null ? undefined : routines.length === 0 ? 'None' : String(routines.length) },
    { section: 'tools', icon: WrenchScrewdriverIcon },
    { section: 'apps', icon: SparklesIcon },
    { section: 'skills', icon: LightBulbIcon },
    { section: 'subagents', icon: UserGroupIcon, value: agentSettings === null ? undefined : agentSettings.subagents ? `Up to ${String(agentSettings.maxSubagents)}` : 'Off' },
    { section: 'approvals', icon: ShieldCheckIcon, value: APPROVAL_LEVELS.find((l) => l.value === approvalModeOf(bot.approval_mode))?.short },
    { section: 'replays', icon: FilmIcon },
    { section: 'where', icon: ServerStackIcon, value: computerTitle(computerOf(bot), locations) },
    { section: 'behaviour', icon: ChatBubbleLeftEllipsisIcon, value: bot.presence === 'paused' ? 'Paused' : undefined },
  ]
  const agentName = brain === null ? '' : brainName(brain, harnessList)
  // An external agent answers: nothing of Agentry's reaches it.
  const outside = isOutside(brain)
  // The open chat stays where it started when the bot moves to or from an external agent.
  const movedFrom = chatBrain === undefined || configLoading ? undefined : (isOutside(chatBrain) ? chatBrain.runs_on : null) === (isOutside(brain) ? brain.runs_on : null) ? undefined : chatBrain
  const isInChat = brain !== null && !isOutside(brain) && inChatTools.includes(brain.tool)
  // Claude Code on This computer gets the bot's own tools and apps from the API.
  const bridged = isInChat || (brain !== null && !isOutside(brain) && brain.tool === 'claude-code' && isComputer && computerOf(bot).kind === 'server')
  const inApp = useInDesktopApp()
  const serverIds = useMemo(() => agentSettings?.servers ?? [], [agentSettings?.servers])
  /** Agentry has every add-on until somebody picks. */
  const hasAddonsByDefault = crowned && agentSettings?.servers === null
  const { names, hasFailed, reload } = useMapKnown(section === 'overview', bot.id, serverIds.length > 0 || hasAddonsByDefault)
  useEffect(() => {
    if (section !== 'overview') return
    let alive = true
    // Only the picture shows them; a failed read leaves them out.
    Promise.resolve().then(() => api.listChannels()).then((list) => { if (alive) setChannels(list.data) }, () => {})
    return () => { alive = false }
  }, [section])
  const map = useMemo(() => {
    if (section !== 'overview' || agentSettings === null || names === null || !capData.loaded) return null
    const settings: MapSettings = {
      ...agentSettings, brain, isDefaultBrain: ownBrain === undefined, model: savedModel ?? model ?? '', effort, instructions,
      learning: { ...BOT_LEARNING, auto_approve: learning?.settings?.auto_approve === true }, approvalMode: approvalModeOf(bot.approval_mode), alwaysAllow: bot.always_allow ?? [],
    }
    const known = {
      ...names, groups: capData.groups, presets: capData.presets, tools: hostTools, apps: connectedApps, harnesses: harnessList,
      servers: [...mcpRows(agentTools), ...(hasAddonsByDefault ? (names.registry ?? []).filter((one) => one.addon_id !== undefined).map((one) => one.id) : serverIds).map((id) => {
        const server = names.registry?.find((one) => one.id === id)
        return { label: server?.server_label ?? id, where: server === undefined ? '' : transportWhere(server.transport) }
      })],
    }
    const isHere = computerLocation(computerOf(bot), locations, environments)?.provider === 'host'
    return describeAgent(settings, known, {
      kind: 'bot', selfId: bot.id, hasLearning: true, hasScreen: inApp && isHere,
      given: { learning: true, tools: bridged, apps: bridged, all: isInChat },
      notes: learning?.notes.filter((note) => note.status === 'active').length,
      extra: botParts({ bot, bots, locations, computer: computerRow, sandboxes: environments, routines, channels }, settings, known),
    })
  }, [section, agentSettings, names, capData.loaded, capData.groups, capData.presets, brain, ownBrain, savedModel, model, effort, instructions, learning, hostTools, connectedApps, harnessList, agentTools, serverIds, hasAddonsByDefault, bot, bots, locations, inApp, bridged, isInChat, computerRow, environments, routines, channels])
  const rows = crowned ? allRows.filter((row) => row.section !== 'profile') : allRows
  const rowItem = (row: Row) => {
    // With an agent as the brain, what it cannot take from Agentry stays listed but off, and says whose it is.
    const off = (outside ? OUTSIDE_OFF : AGENTRY_ONLY).has(row.section) && brain !== null && !isInChat && !(bridged && BRIDGED.has(row.section))
    const offWords = brain === null ? '' : row.section === 'subagents' && !outside ? `${agentName}’s own` : `Not with ${agentName}`
    return (
    <ListItem
      key={row.section}
      label={TITLES[row.section]}
      isDisabled={off}
      startContent={<Icon icon={row.icon} />}
      endContent={
        <HStack gap={1} vAlign="center">
          {(off || row.value !== undefined) && <Text color="secondary">{off ? offWords : row.value}</Text>}
          <Icon icon={ChevronRightIcon} size="sm" color="secondary" />
        </HStack>
      }
      onClick={() => openSection(row.section)}
    />
    )
  }
  const editable = section === 'profile' || section === 'behaviour' || section === 'where' || section === 'approvals'

  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center">
        {section !== null && (
          <IconButton label="Back" size="sm" variant="ghost" icon={<Icon icon={ChevronLeftIcon} />} onClick={() => { setError(null); leave() }} />
        )}
        <StackItem size="fill">{section !== null && <Heading level={2}>{TITLES[section]}</Heading>}</StackItem>
        {/* In the drawer (narrow) its header already has the close button. */}
        {!narrow && <IconButton label="Close details" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} />} onClick={onClose} />}
      </HStack>
      {section === null && (
        <>
          <VStack gap={2} hAlign="center">
            <BotAvatar {...botMascotOf(bot)} size="lg" label={bot.name} />
            <Heading level={2}>{bot.name}</Heading>
            {bot.description !== null && <Text type="supporting" color="secondary">{bot.description}</Text>}
          </VStack>
          <List density="balanced">
            {rows.map(rowItem)}
          </List>
          <BrainPickers
            value={ownBrain === undefined ? 'default' : ownBrain}
            standard={defaultBrain}
            harnesses={harnessList}
            own={{ model: savedModel ?? model ?? '', options: modelSelectorOptions(models, savedModel ?? model) }}
            onChange={(next, ownModel) => { if (ownModel === undefined) changeBrain(next); else changeModel(ownModel) }}
            isLoading={configLoading}
            isDisabled={configLoading || agentSettings === null || savingModel}
          />
          {movedFrom !== undefined && <Text type="supporting">{`This chat stays with ${movedFrom === null ? 'Agentry' : brainName(movedFrom, harnessList)}. Start a new chat for the change.`}</Text>}
          <Selector label="Reasoning effort" options={EFFORTS} value={effort} onChange={(value) => changeEffort(value as EffortChoice)} isLoading={configLoading} isDisabled={configLoading || agentSettings === null || outside} description={outside ? `Not with ${agentName}` : undefined} />
          <HStack><ConnectAgent onChanged={readBrains} /></HStack>
          {error !== null && <Banner status="error" title={error} />}
          {!crowned && <Button label="Delete bot" variant="ghost" icon={<TrashIcon />} onClick={() => setConfirmDelete(true)} />}
        </>
      )}
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={(open) => !open && setConfirmDelete(false)}
        title={`Delete ${bot.name}?`}
        description="The bot and its contact settings will be removed. Existing conversations remain in your history."
        actionLabel="Delete bot"
        onAction={() => void removeBot()}
        cancelLabel="Cancel"
      />
      {section === 'overview' && (
        <VStack gap={3}>
          {error !== null && <Banner status="error" title={error} />}
          {(error === null || map !== null) && (
            <AgentMapView
              map={map}
              label={`What ${bot.name} is made of`}
              isStacked
              hasFailed={hasFailed}
              onRetry={reload}
              canEdit={(where) => EDIT_AT[where] !== undefined}
              onEdit={(where) => {
                const next = EDIT_AT[where] ?? null
                if (next === null) return setSection(null)
                openSection(next)
                setIsFromOverview(true)
              }}
              harnesses={harnessList}
              onChanged={reload}
            />
          )}
        </VStack>
      )}
      {section === 'memory' && (
        // A bot always learns, so there are no switches: only the New skills choice, what waits for review and what it keeps.
        <VStack gap={3}>
          {error !== null && <Banner status="error" title={error} />}
          <LearningSection agentId={bot.id} value={{ ...BOT_LEARNING, auto_approve: learning?.settings?.auto_approve === true }} onChange={changeLearning} hasForcedLearning />
        </VStack>
      )}
      {editable && (
        <form onSubmit={save}>
          <VStack gap={3}>
            {error !== null && <Banner status="error" title={error} />}
            {section === 'profile' && (
                <SettingList label="Identity">
                  <SettingRow title="Name">
                    <TextInput label="Name" isLabelHidden value={name} onChange={setName} isRequired />
                  </SettingRow>
                  <SettingRow title="Description">
                    <TextInput label="Description" isLabelHidden value={description} onChange={setDescription} isRequired />
                  </SettingRow>
                  <SettingRow title="Instructions" description={outside ? `Not with ${agentName}` : undefined}>
                    <TextArea label="Instructions" isLabelHidden rows={10} value={instructions} onChange={setInstructions} isDisabled={outside} />
                  </SettingRow>
                  <SettingRow title="Mascot">
                    <Popover
                      isOpen={avatarOpen}
                      onOpenChange={setAvatarOpen}
                        label="Bot mascot"
                      width={360}
                      content={
                        <VStack gap={3}>
                          <BotMascotPicker
                            body={avatar.body}
                            face={avatar.face}
                            texture={avatar.texture}
                            color={avatar.color}
                            onChange={(patch) => setAvatar((current) => ({
                              body: patch.mascot_body ?? current.body,
                              face: patch.mascot_face ?? current.face,
                              texture: patch.mascot_texture ?? current.texture,
                              color: patch.color ?? current.color,
                            }))}
                          />
                        </VStack>
                      }
                    >
                      <Button
                        label="Change mascot"
                        size="sm"
                        variant="secondary"
                        icon={<BotAvatar {...avatar} size="sm" />}
                      />
                    </Popover>
                  </SettingRow>
                  <SettingRow title="Department">
                    <Selector
                      label="Department"
                      isLabelHidden
                      value={departmentId}
                      onChange={setDepartmentId}
                      options={[{ value: '', label: 'No department' }, ...departments.map((row) => ({ value: row.id, label: row.name }))]}
                    />
                  </SettingRow>
                  <SettingRow title="Mention handle">
                    <TextInput label="Handle" isLabelHidden value={handle} onChange={setHandle} status={handleError ? { type: 'error', message: handleError } : undefined} />
                  </SettingRow>
                  <SettingRow title="Greeting">
                    <TextInput label="Greeting" isLabelHidden value={greeting} onChange={setGreeting} />
                  </SettingRow>
                </SettingList>
            )}
            {section === 'behaviour' && (
                <SettingList label="Behaviour">
                  {!crowned && (
                    <SettingRow title="Who this bot can ask" description="Everyone, or only some bots (comma-separated handles). Agentry is always included.">
                      <VStack gap={2}>
                        <Selector
                          label="Who this bot can ask"
                          isLabelHidden
                          value={askMode}
                          onChange={(value) => setAskMode(value === 'some' ? 'some' : 'everyone')}
                          options={[{ value: 'everyone', label: 'Everyone' }, { value: 'some', label: 'Only some bots' }]}
                        />
                        {askMode === 'some' && (
                          <VStack gap={1}>
                            <TextInput label="Search bots" isLabelHidden placeholder="Search bots" size="sm" value={pickQuery} onChange={setPickQuery} />
                            {bots
                              .filter((other) => other.id !== bot.id && other.crowned !== true && `${other.name} ${other.handle}`.toLowerCase().includes(pickQuery.trim().toLowerCase()))
                              .map((other) => (
                                <CheckboxInput
                                  key={other.id}
                                  label={other.name}
                                  description={`@${other.handle}`}
                                  value={picked.includes(other.id)}
                                  onChange={(on) => setPicked((current) => on ? [...current, other.id] : current.filter((id) => id !== other.id))}
                                />
                              ))}
                          </VStack>
                        )}
                      </VStack>
                    </SettingRow>
                  )}
                  <SettingRow title="Presence">
                    <Selector
                      label="Presence"
                      isLabelHidden
                      value={presence}
                      onChange={(value) => {
                        setPresence(value === 'paused' ? 'paused' : 'available')
                        setPresenceTouched(true)
                      }}
                      options={[{ value: 'available', label: 'Available' }, { value: 'paused', label: 'Paused' }]}
                    />
                  </SettingRow>
                </SettingList>
            )}
            {section === 'approvals' && (
              <ApprovalsSetting mode={approvalMode} alwaysAllow={alwaysAllow} onMode={setApprovalMode} onAlwaysAllow={setAlwaysAllow} />
            )}
            {section === 'where' && (
              <BotComputerSection
                bot={bot}
                bots={bots}
                locations={locations}
                kind={computerKind}
                environmentId={environmentId}
                serviceId={computerService}
                onChange={(next) => { setComputerKind(next.kind); setEnvironmentId(next.environmentId); setComputerService(next.serviceId) }}
                sandboxes={sandboxes}
                row={computerRow}
                onFolderMade={(made) => setSandboxes((list) => [...(list ?? []).filter((env) => env.id !== made.id), made])}
                onFolderError={setError}
              />
            )}
            {/* This computer's screen works for any brain (an agent too), so it lives with the computer, not under Tools. */}
            {section === 'where' && isComputer && (computerKind === 'server' || (computerKind === 'sandbox' && sandboxes?.find((env) => env.id === environmentId)?.provider === 'host')) && agentSettings !== null && (
              <ScreenSetting value={agentSettings.screen} onChange={(screen) => setAgentSettings((current) => current ? { ...current, screen } : current)} />
            )}
            {/* Only a brain that gets Agentry's tools can use them. */}
            {section === 'where' && agentSettings !== null && (brain === null || bridged) && (
              <YourComputersSetting value={agentSettings.computers} onChange={(computers) => setAgentSettings((current) => current ? { ...current, computers } : current)} />
            )}
            {section === 'where' && computerKind !== 'server' && (
              <SettingList label="Screen recording">
                <SettingRow
                  title="Record its screen while it works"
                  control={<Switch label="Record its screen while it works" isLabelHidden value={recordScreen} onChange={setRecordScreen} />}
                />
              </SettingList>
            )}
            {editable && <Button label="Save" variant="primary" isLoading={saving} isDisabled={saving} onClick={() => save()} />}
          </VStack>
        </form>
      )}
      {section === 'chats' && <BotChats botId={bot.id} />}
      {section === 'routines' && <BotRoutines botId={bot.id} />}
      {section === 'replays' && <BotReplays bot={bot} />}
      {(section === 'tools' || section === 'apps' || section === 'skills' || section === 'subagents') && (
        <VStack gap={3}>
          {error !== null && <Banner status="error" title={error} />}
          {configLoading || agentSettings === null ? <Text type="supporting" color="secondary">Loading settings…</Text> : <>
            {section === 'tools' && bridged && <Banner status="warning" title={`${agentName}’s own terminal, files and web stay on`} />}
            {section === 'tools' && crowned && <PlaceTools
              id={bot.id}
              groups={capData.groups}
              bot={agentSettings.toolGroups}
              app={agentSettings.appToolGroups}
              onChange={(next) => setAgentSettings((current) => current ? { ...current, toolGroups: next.bot, appToolGroups: next.app } : current)}
            >
              <BrowserSetting value={agentSettings.browser} onChange={(browser) => setAgentSettings((current) => current ? { ...current, browser } : current)} />
            </PlaceTools>}
            {section === 'tools' && !crowned && <CapabilitiesPanel
              groups={capData.groups}
              presets={capData.presets}
              kind="bot"
              preset={agentSettings.preset}
              toolGroups={agentSettings.toolGroups}
              onChange={(next) => setAgentSettings((current) => current ? { ...current, ...next } : current)}
              onPresetSaved={capData.reloadPresets}
            />}
            {section === 'tools' && !crowned && <BrowserSetting value={agentSettings.browser} onChange={(browser) => setAgentSettings((current) => current ? { ...current, browser } : current)} />}
            {section === 'subagents' && <SubagentsSection kind="bot" selfId={bot.id} value={agentSettings} onChange={(patch) => setAgentSettings((current) => current ? { ...current, ...patch } : current)} />}
            {section === 'tools' && !crowned && <ToolsPicker
              handedOver={agentSettings.handOverCoding ? HANDED_OVER_TOOLS : undefined}
              tools={hostTools}
              allTools={agentSettings.allTools}
              value={agentSettings.tools}
              onChange={(next) => setAgentSettings((current) => current ? { ...current, allTools: next.allTools, tools: next.tools } : current)}
            />}
            {section === 'apps' && <AppsSection
              connected={connectedApps}
              value={agentSettings.apps}
              onChange={(apps) => setAgentSettings((current) => current ? { ...current, apps } : current)}
              sendPolicy={agentSettings.sendPolicy}
              onSendPolicy={(sendPolicy) => setAgentSettings((current) => current ? { ...current, sendPolicy } : current)}
            />}
            {section === 'apps' && <ServersSection value={agentSettings.servers} hasAddonsByDefault={crowned} onChange={(servers) => setAgentSettings((current) => current ? { ...current, servers } : current)} />}
            {section === 'skills' && <SkillsSection
              agentId={bot.id}
              value={agentSettings.skills}
              onChange={(skills) => setAgentSettings((current) => current ? { ...current, skills } : current)}
            />}
            <Button label="Save changes" variant="primary" isLoading={saving} isDisabled={saving} onClick={() => void saveAgentSettings()} />
          </>}
        </VStack>
      )}
    </VStack>
  )
}
