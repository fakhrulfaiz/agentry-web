'use client'

/**
 * The empty state at `/`: a large composer with the model picker. The first
 * send creates the session (its title comes from the message) and opens it.
 */
import { availableIds, withStored } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { Banner } from '@astryxdesign/core/Banner'
import { Center } from '@astryxdesign/core/Center'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ArrowUpTrayIcon, ChevronDownIcon } from '@heroicons/react/24/outline'
import { VStack } from '@astryxdesign/core/VStack'
import { Text } from '@astryxdesign/core/Text'
import { ChatLayout, ChatMessageList } from '@astryxdesign/core/Chat'
import * as stylex from '@stylexjs/stylex'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError, isCancelledSend, isSignedOut, isUsageLimit } from '@/api/client'
import { onModelsChanged } from '@/api/models-changed'
import type { OAIAgent, OAIProject, SandboxEnvironment, SandboxProvider, SandboxServiceList, SandboxTemplate } from '@/api/types'
import { seedText } from '@/artifacts/seed'
import { isCreateKind, isDraftKind } from '@/artifacts/create'
import { FALLBACK_TITLE, contentTitle, createDraftPromoter } from '@/artifacts/draft'
import { descriptionOf } from '@/agents/form'
import { chooseEffort, chooseModel as checkModel, type AppCommandHandlers } from '@/commands/app-commands'
import { promptText } from '@/connectors/catalog'
import { scheduleSeedText } from '@/schedule/seed'
import { useSkillCommands } from '@/skills/skills-store'
import { setPendingFirst } from '@/chat/pending-first'
import { clearDraft, peekDraft } from '@/chat/draft'
import { clearCanvasSelection, useCanvasSelection } from '@/chat/canvas-selection'
import { goToLogin } from '@/chat/use-conversation'
import { Wordmark } from '@/ui/brand/Wordmark'
import { ErrorBanner, isUnavailable } from '@/ui/errors/ErrorBanner'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Button } from '@astryxdesign/core/Button'
import type { SessionApp } from '@/api/types'
import { seedCanvas } from '@/chat/canvas-seed'
import { parseWorkbook } from '@/chat/sheet'
import { writeSheetFile } from '@/chat/sheet-file'
import type { DraftFile } from '@/ui/chat/DraftCanvas'
import { CanvasLayoutToggle, CanvasSplit, useCanvasLayout } from './CanvasSplit'
import { PromptChips } from '@/ui/shared/PromptChips'
import { UsageLimitBanner } from '@/ui/shared/UsageLimitBanner'
import { SESSIONS_CHANGED } from '@/ui/shell/session-actions'
import { TopBar } from '@/ui/shell/TopBar'
import type { UserFile } from '@/chat/attachments'
import { Message } from './Message'
import { DraftCanvas } from './DraftCanvas'
import { CanvasProgressCard } from './CanvasProgressCard'
import { CreateForm, CREATE_EFFORT } from './CreateForm'
import { RecentFiles } from './RecentFiles'
import { Thinking } from './Thinking'
import { codingTools } from '@/coding/tools'
import { useCodingMentions } from './use-coding-mentions'
import { Composer, ContextMenus, type ComposerSettings, type EffortChoice } from './Composer'
import { useToast } from '@astryxdesign/core/Toast'
import { CHOOSE_FOLDER, chooseFolder, chooseFolderEntry, chooseFolderOffered, DEFAULT_FOLDER, inDesktopApp, pickable } from '@/ui/shared/choose-folder'
import { serviceNameOf } from '@/sandboxes/services'
import { canChatIn, environmentMenuLabel, NEW_SANDBOX, templateSummary } from '@/ui/sandboxes/format'
import { brainLabel, brainName, brainOf, isOutside, type OutsideBrain, type ToolBrain } from '@/coding/brain'
import { useHarnesses } from '@/coding/use-harnesses'
import { cached, remember } from '@/ui/page-cache'
import { pickModel, readModelCookie } from './model-cookie'
import { useDefaultBrain } from './use-chat-brain'

const styles = stylex.create({
  page: { blockSize: '100%', minBlockSize: 0 },
  chat: { flexGrow: 1, minBlockSize: 0 },
  phoneStart: { flexGrow: 1, flexBasis: 0, minBlockSize: 0, overflowY: 'auto', paddingInline: 16, paddingBlock: 24, justifyContent: 'safe center' },
  phoneBox: { flexShrink: 0, paddingInline: 12, paddingBlockEnd: 'max(12px, env(safe-area-inset-bottom))' },
  draftStage: { flexGrow: 1, minBlockSize: 0, display: 'flex', flexDirection: 'column' },
  draftChat: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, padding: 12, gap: 12 },
  draftIntro: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', gap: 12, flexGrow: 1, minBlockSize: 0, overflowY: 'auto', textAlign: 'center' },
})

/** Starter chips of a draft; one ending in a space is for the person to finish. */
const DRAFT_HEADINGS = { sheet: 'What spreadsheet do you need?', doc: 'What are we writing?', deck: 'What are the slides about?' } as const

const DRAFT_PROMPTS = {
  doc: ['Draft a proposal for ', 'Write meeting notes for ', 'Make a how-to guide for '],
  sheet: ['Make a monthly budget', 'Build a project tracker', 'Fill in demo data with a chart'],
  deck: ['Make 5 slides about ', 'Turn my notes into slides: ', 'Make a project update deck'],
}

const NO_COMMANDS: never[] = []
const NO_RUNS: never[] = []

type Failure = { message: string; unavailable: boolean; limit?: boolean; retry: () => void }


/** A page around the message box: the project its chats go into, and how the page places the box until a chat starts. */
export interface NewChatPlace {
  projectId: string
  render(composer: ReactNode): ReactNode
}

function NewChatInner({ inside }: { inside?: NewChatPlace }) {
  const isPhone = useIsPhone()
  const toast = useToast()
  const router = useRouter()
  const params = useSearchParams()
  // `?seed=docs|slides|data` (Artifacts tiles) and `?schedule=1` (Scheduled page) prefill the composer once.
  const seed = params.get('seed')
  const schedule = params.get('schedule')
  // `?prompt=` (Connectors page Connect) prefills sanitized, length-limited text; the user still presses send.
  const prompt = params.get('prompt')
  const fresh = params.get('fresh')
  // `?create=slides|website` (Artifacts tiles) shows the create form instead of the greeting and composer.
  const createParam = params.get('create')
  const [createKind, setCreateKind] = useState(() => (isCreateKind(createParam) ? createParam : null))
  // `?create=doc|sheet` (the Docs and Sheets tiles) opens a draft: the editor on blank content, nothing stored until the first real edit or message.
  const draftKind = isDraftKind(createParam) ? createParam : null
  // `?environment=` (an environment's "New chat here") preselects it in the environment menu.
  const [wantedEnvironment] = useState(() => params.get('environment'))
  // `?project=` (a Project's "New chat here") files the chat under the Project and inherits its defaults.
  const [wantedProject] = useState(() => inside?.projectId ?? params.get('project'))
  // `?agent=` (the sidebar's Ask Agentry) preselects that agent in the agent menu.
  const [wantedAgent] = useState(() => params.get('agent'))
  // `?runs_on=` (an external agent's New chat) starts with that agent as the Brain.
  const [wantedOutside] = useState(() => params.get('runs_on'))
  const [initialValue] = useState(() => seedText(seed) ?? (schedule === '1' ? scheduleSeedText() : peekDraft() ?? promptText(prompt)))
  useEffect(clearDraft, [])
  useEffect(() => {
    if (inside !== undefined) return
    // Clean the URL so presets don't linger; the outer wrapper ignores this cleanup navigation.
    if (seed !== null || (createParam !== null && draftKind === null) || schedule !== null || prompt !== null || fresh !== null || wantedEnvironment !== null || wantedProject !== null || wantedAgent !== null || wantedOutside !== null) {
      router.replace('/', { scroll: false })
    }
  }, [seed, createParam, draftKind, schedule, prompt, fresh, wantedEnvironment, wantedProject, wantedAgent, wantedOutside, router, inside])
  const commands = useSkillCommands()
  const [models, setModels] = useState<ModelOption[] | null>(() => cached<ModelOption[]>('newchat.models') ?? null)
  const [model, setModel] = useState(() => (models === null ? '' : pickModel(availableIds(models), readModelCookie())))
  const [effort, setEffort] = useState<EffortChoice>('auto')
  // External agents: the one picked here (null: Agentry's own loop), or undefined to follow the saved
  // agent or the default. What a tile or a link asks for needs Agentry's tools, so those start on Agentry.
  const [pickedOutside, setPickedOutside] = useState<OutsideBrain | null | undefined>(() => (wantedOutside ? { runs_on: wantedOutside } : seed !== null || schedule !== null || prompt !== null ? null : undefined))
  // An agent that Agentry runs (Claude Code), in the same way: null is Agentry's own loop, undefined follows.
  const [pickedTool, setPickedTool] = useState<ToolBrain | null | undefined>(() => (wantedOutside || seed !== null || schedule !== null || prompt !== null ? null : undefined))
  const harnessList = useHarnesses()
  const defaultBrain = useDefaultBrain()
  // Saved agents for the agent menu; '' is the default agent. A failed load just hides the menu.
  const [agents, setAgents] = useState<OAIAgent[]>(() => cached<OAIAgent[]>('newchat.agents') ?? [])
  const [agentId, setAgentId] = useState('')
  const savedAgent = agents.find((a) => a.id === agentId)
  const savedBrain = savedAgent === undefined ? undefined : brainOf(savedAgent)
  // Documents, slides and sites are made with Agentry's tools, which these agents do not get.
  const needsAgentry = draftKind !== null || createKind !== null
  const following = agentId === '' ? defaultBrain : savedBrain
  const outside = needsAgentry ? null : pickedOutside !== undefined ? pickedOutside : isOutside(following) ? following : null
  const toolBrain = needsAgentry || outside !== null ? null : pickedTool !== undefined ? pickedTool : following != null && !isOutside(following) ? following : null
  const [environmentId, setEnvironmentId] = useState('')
  // The folder the API can work in by itself; `''` when it has none.
  const [ownFolder, setOwnFolder] = useState('')
  const chooseAgent = (id: string) => { setAgentId(id); setPickedOutside(undefined); setPickedTool(undefined) }
  const chooseModel = (next: string) => { setModel(next); setPickedOutside(null); setPickedTool(null) }
  const chooseOutside = (brain: OutsideBrain | null) => {
    setPickedOutside(brain)
    setPickedTool(null)
    if (brain === null) return
    // A saved agent's instructions and tools do not reach it, unless it is where that agent runs.
    if (!isOutside(savedBrain) || savedBrain.runs_on !== brain.runs_on) setAgentId('')
  }
  const chooseTool = (tool: string | null, own?: string | null) => { setPickedOutside(null); setPickedTool(tool === null ? null : { tool, model: own ?? null }) }
  // An agent that Claude Code or Codex runs needs files to work in; without a sandbox that is the default folder.
  const place = environmentId || (toolBrain !== null ? ownFolder : '')
  /** Where a new chat works: the choice (in its Project's folder), else a folder of its own, so chats never share files by accident. */
  const worksIn = (id: string) => (id === '' ? {} : { environmentId: id, ...(environmentId === '' && id !== NEW_SANDBOX ? { directory: `chats/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` } : directory ? { directory } : {}) })
  /** Who answers the new chat. A followed choice is left to the API, so the chat gets what is saved now. */
  const answering = (sent: EffortChoice = effort) => outside !== null
    ? pickedOutside === undefined ? {} : { runsOn: outside.runs_on, model: outside.model ?? null }
    : { ...(model === '' ? {} : { model }), ...(isOutside(savedBrain) ? { runsOn: null } : {}), ...(toolBrain !== null ? { brain: toolBrain } : pickedTool === null && following != null ? { brain: null } : {}), ...(sent === 'auto' ? {} : { effort: sent }) }
  // Each menu loads on its own, so a slow sandbox provider cannot delay the environment chooser.
  const [agentsLoaded, setAgentsLoaded] = useState(false)
  const [environmentsLoaded, setEnvironmentsLoaded] = useState(false)
  const [freshLoading, setFreshLoading] = useState(true)
  const [usableEnvironments, setUsableEnvironments] = useState<SandboxEnvironment[]>(() => cached<SandboxEnvironment[]>('newchat.environments') ?? [])
  const [freshEnvironments, setFreshEnvironments] = useState<{ id: string; name: string; group: 'new'; description?: string }[]>([])
  const [services, setServices] = useState<SandboxServiceList | null>(null)
  const codingPlace = environmentId || ownFolder
  const codingMentions = useCodingMentions({ sandbox: codingPlace !== '', environmentId: codingPlace, runs: NO_RUNS, noPlace: environmentId === '', canHaveSandbox: environmentId === '' && freshEnvironments.length > 0 })
  /** Where the chat runs, as the page shows it: the choice, or the sandbox that its agent needs. */
  const brainTool = toolBrain === null ? undefined : codingMentions.find((tool) => tool.id === toolBrain.tool)
  const shownPlace = environmentId || (brainTool?.needsSandbox && !brainTool.withoutSandbox ? NEW_SANDBOX : '')
  const folderOffered = chooseFolderOffered(usableEnvironments)
  const environments = useMemo(
    () => [...usableEnvironments.map((e) => ({ id: e.id, name: environmentMenuLabel(e, serviceNameOf(e, services)) })), ...freshEnvironments, ...(folderOffered ? [{ ...chooseFolderEntry, group: 'folder' as const }] : [])],
    [usableEnvironments, freshEnvironments, folderOffered, services],
  )
  // '' is the default workspace.
  // A Project preset stays with this chat even when its agent/environment are overridden before the first send.
  const [projectId, setProjectId] = useState('')
  // `undefined` while the optional Project request is in flight; `null` when there is none to apply.
  const [project, setProject] = useState<OAIProject | null | undefined>(undefined)
  const presetsApplied = useRef(false)
  // The Project's starting folder applies only to the Project's own environment, not to an override.
  const [projectFolder, setProjectFolder] = useState<{ environmentId: string; directory: string } | null>(null)
  const directory = projectFolder && projectFolder.environmentId === environmentId ? projectFolder.directory : ''
  // The Project's saved agent model is applied once models load, so the cookie default cannot win the race.
  const [presetModel, setPresetModel] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  // The message being sent, shown with a thinking state until the session exists and the chat opens.
  const [pending, setPending] = useState<{ text: string; files?: UserFile[] } | null>(null)
  // A failed first send gives its text back: the composer remounts in the start layout with it.
  const [restore, setRestore] = useState<{ text: string; n: number } | null>(null)

  const loadModels = useCallback(async () => {
    try {
      const list = remember('newchat.models', await api.models())
      setModels(list)
      const ids = availableIds(list)
      setModel((current) => (current && ids.includes(current) ? current : pickModel(ids, readModelCookie())))
      setFailure(null)
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      setModels([])
      setFailure({ message: error instanceof ApiError ? error.message : 'Could not load models.', unavailable: isUnavailable(error), retry: () => void loadModels() })
    }
  }, [])
  useEffect(() => {
    void loadModels()
    return onModelsChanged(() => void loadModels())
  }, [loadModels])
  useEffect(() => {
    // The saved agent's model wins over the cookie default, but only when the model list offers it.
    if (presetModel && models && availableIds(models).includes(presetModel)) setModel(presetModel)
  }, [models, presetModel])
  useEffect(() => {
    // A failed list just hides its menu.
    Promise.resolve()
      .then(() => api.listAgents())
      .catch(() => null)
      .then((list) => {
        if (list) setAgents(remember('newchat.agents', list.data))
        setAgentsLoaded(true)
      })
  }, [])
  useEffect(() => {
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .catch(() => null)
      .then((list) => {
        // Running and stopped sandboxes (a stopped one starts on send) and ready local environments.
        if (list) {
          setUsableEnvironments(remember('newchat.environments', pickable(list.data).filter(canChatIn)))
          setOwnFolder(list.data.some((e) => e.id === DEFAULT_FOLDER && canChatIn(e)) ? DEFAULT_FOLDER : '')
        }
        setEnvironmentsLoaded(true)
      })
  }, [])
  useEffect(() => {
    // Fresh sandboxes are offered only while the isolated sandbox is up; either list failing just offers less.
    Promise.all([
      Promise.resolve().then(() => api.listSandboxProviders()).catch(() => ({ data: [] as SandboxProvider[] })),
      Promise.resolve().then(() => api.listSandboxTemplates()).catch(() => ({ data: [] as SandboxTemplate[] })),
      Promise.resolve().then(() => api.listSandboxServices()).catch(() => null),
    ])
      .then(([providers, templates, services]) => {
        setServices(services?.data === undefined ? null : services)
        const sandboxUp = providers.data.some((p) => p.name === 'sandbox' && p.available !== false && p.capabilities.exec)
        if (!sandboxUp) return
        setFreshEnvironments([
          { id: NEW_SANDBOX, name: 'Empty sandbox', group: 'new' as const, description: 'Standard image; deleted with the chat.' },
          ...templates.data
            .filter((t) => t.provider === 'sandbox' && t.unsupported_fields.length === 0)
            .map((t) => ({ id: `${NEW_SANDBOX}${t.id}`, name: t.name || 'Untitled template', group: 'new' as const, description: `${templateSummary(t)}; deleted with the chat.` })),
        ])
      })
      .catch(() => {})
      .finally(() => setFreshLoading(false))
  }, [])
  useEffect(() => {
    if (!wantedProject) {
      setProject(null)
      return
    }
    // A missing, foreign or archived Project is ignored.
    api.getProject(wantedProject).catch(() => null).then((body) => setProject(body?.status === 'active' ? body : null))
  }, [wantedProject])
  // In the desktop app a new chat starts in the default folder: a chat with no environment cannot run a coding agent
  // (a brain) or the browser. A preset (an environment link, a Project) still wins.
  const startedOnComputer = useRef(false)
  useEffect(() => {
    if (startedOnComputer.current || !environmentsLoaded || project === undefined) return
    startedOnComputer.current = true
    const computer = usableEnvironments.find((e) => e.id === DEFAULT_FOLDER) ?? usableEnvironments.find((e) => e.provider === 'host')
    if (computer !== undefined && inDesktopApp() && wantedEnvironment === null && wantedProject === null) setEnvironmentId((current) => (current === '' ? computer.id : current))
  }, [environmentsLoaded, project, usableEnvironments, wantedEnvironment, wantedProject])
  useEffect(() => {
    // Apply presets once every source they read has settled: URL choices first, then the Project's saved choices.
    if (presetsApplied.current || !agentsLoaded || !environmentsLoaded || project === undefined) return
    presetsApplied.current = true
    if (wantedAgent && agents.some((a) => a.id === wantedAgent)) setAgentId(wantedAgent)
    if (wantedEnvironment && usableEnvironments.some((e) => e.id === wantedEnvironment)) setEnvironmentId(wantedEnvironment)
    if (project) {
      setProjectId(project.id)
      if (project.agent_id) setAgentId(project.agent_id)
      const saved = agents.find((a) => a.id === project.agent_id)
      if (saved) {
        if (saved.runs_on == null) setPresetModel(saved.model)
        const effort = saved.reasoning?.effort
        if (effort === 'low' || effort === 'medium' || effort === 'high') setEffort(effort)
      }
      const environment = (project.environment as { environment_id?: unknown } | null | undefined)?.environment_id
      if (typeof environment === 'string' && usableEnvironments.some((e) => e.id === environment)) {
        setEnvironmentId(environment)
        const folder = project.environment?.directory
        if (typeof folder === 'string' && folder) setProjectFolder({ environmentId: environment, directory: folder })
      }
    }
  }, [agents, agentsLoaded, environmentsLoaded, project, usableEnvironments, wantedAgent, wantedEnvironment])

  const creating = useRef<AbortController | null>(null)
  /** `firstEffort` sets this first message's reasoning effort without touching the composer's choice (the create form asks for a quick first result). */
  async function start(text: string, files?: UserFile[], firstEffort?: Exclude<EffortChoice, 'auto'>, fromCreate = false) {
    const sent = firstEffort ?? effort
    const control = new AbortController()
    creating.current = control
    setPending({ text, ...(files?.length ? { files } : {}) })
    try {
      const session = await api.createSession({ text, files, ...answering(sent), ...(agentId ? { agentId } : {}), ...worksIn(place), ...(projectId ? { projectId } : {}) }, control.signal)
      setPendingFirst(session.id, {
        text,
        ...(files?.length ? { files } : {}),
        startLabel: environmentId?.startsWith(NEW_SANDBOX) ? 'Starting a sandbox…' : 'Starting the chat…',
      })
      window.dispatchEvent(new Event(SESSIONS_CHANGED))
      router.push(`/c/${encodeURIComponent(session.id)}${fromCreate ? '?focus=canvas' : ''}`)
    } catch (error) {
      setPending(null)
      // A failed create gives its message back in the composer.
      setCreateKind(null)
      setRestore((r) => ({ text, n: (r?.n ?? 0) + 1 }))
      if (isSignedOut(error)) goToLogin()
      else if (!isCancelledSend(error)) setFailure({ message: error instanceof ApiError ? error.message : 'Could not start the chat.', unavailable: isUnavailable(error), limit: isUsageLimit(error), retry: () => setFailure(null) })
      throw error
    }
  }

  // A draft becomes a chat on its first real action; the promoter makes sure that happens once.
  const promoter = useRef(createDraftPromoter({
    createSession: (input) => api.createSession(input as Parameters<typeof api.createSession>[0]),
    createSessionApp: (id, body) => api.createSessionApp(id, body),
    deleteSession: (id) => api.deleteSession(id),
  }))
  const readDraft = useRef<(() => string) | null>(null)
  const draftFile = useRef<DraftFile | null>(null)
  const draftOpened = useRef(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [draftComposerOpen, setDraftComposerOpen] = useState(false)
  // What a starter chip put in the floating composer; the one beside the canvas has `restore`.
  const [askRestore, setAskRestore] = useState<{ text: string; n: number } | null>(null)
  const [canvasLayout, setCanvasLayout] = useCanvasLayout()
  const importDraft = useRef<(() => void) | null>(null)
  const [draftSending, setDraftSending] = useState(false)
  /** Stores the draft (and sends `message` as the first turn), then opens the chat with the document beside it. Resolves false while there is nothing to name the chat after. */
  async function promoteDraft(message?: string, files?: UserFile[], current?: string): Promise<boolean> {
    if (draftKind === null) return false
    setDraftError(null)
    if (message !== undefined) setDraftSending(true)
    try {
      const content = current ?? readDraft.current?.() ?? ''
      const sessionOptions = { ...answering(), ...(agentId ? { agentId } : {}), ...worksIn(place), ...(projectId ? { projectId } : {}) }
      if (draftFile.current !== null) return await promoteFile(draftFile.current, sessionOptions, message, files)
      const result = await promoter.current.promote({ kind: draftKind, content, ...(message === undefined ? {} : { message }), sessionOptions })
      if (result === null) return false
      // The chat's page is a new page: it draws the canvas from this until the API answers.
      seedCanvas({ app_id: result.appId, title: contentTitle(draftKind, content) ?? FALLBACK_TITLE[draftKind], kind: draftKind, html: content, updated_at: 0, edited: true } as SessionApp)
      if (draftOpened.current) return true
      // The chat was made without a turn, so the message starts it now, once the document is in it.
      if (message !== undefined) {
        await api.sendMessage(result.sessionId, message, {}, files)
        setPendingFirst(result.sessionId, { text: message, ...(files?.length ? { files } : {}), startLabel: 'Starting the chat…' })
      }
      draftOpened.current = true
      window.dispatchEvent(new Event(SESSIONS_CHANGED))
      router.replace(`/c/${encodeURIComponent(result.sessionId)}?app=${encodeURIComponent(result.appId)}&focus=canvas`)
      return true
    } catch (error) {
      if (isSignedOut(error)) goToLogin()
      else setDraftError(error instanceof ApiError ? error.message : 'Could not start the chat.')
      // A failed send gives its message back in the composer; the draft stays as it was.
      if (message !== undefined) setRestore((r) => ({ text: message, n: (r?.n ?? 0) + 1 }))
      throw error
    } finally {
      if (message !== undefined) setDraftSending(false)
    }
  }

  /** A draft opened from a file needs nothing stored: the file goes into the new chat's workspace and opens there. */
  async function promoteFile(held: DraftFile, sessionOptions: object, message?: string, files?: UserFile[]): Promise<boolean> {
    if (draftOpened.current) return true
    let bytes: Blob = held.file
    let name = held.file.name.replace(/[/\\]/gu, '_').replace(/^\.+/u, '') || 'sheet.csv'
    const content = held.edited ? parseWorkbook(readDraft.current?.() ?? '') : null
    if (content?.ok) bytes = new Blob([await writeSheetFile(name, content.workbook)])
    const session = await api.createSession({ text: '', title: message ?? name, ...sessionOptions } as Parameters<typeof api.createSession>[0])
    try {
      name = await api.createWorkspaceFile(session.id, name, bytes)
      if (message !== undefined) {
        const text = `${message}\n\n> Open file: ${name}`
        await api.sendMessage(session.id, text, {}, files)
        setPendingFirst(session.id, { text, ...(files?.length ? { files } : {}), startLabel: 'Starting the chat…' })
      }
    } catch (error) {
      // Nothing started: the empty chat goes away and the draft stays.
      await api.deleteSession(session.id).catch(() => undefined)
      throw error
    }
    draftOpened.current = true
    window.dispatchEvent(new Event(SESSIONS_CHANGED))
    router.replace(`/c/${encodeURIComponent(session.id)}?file=${encodeURIComponent(name)}&focus=canvas`)
    return true
  }

  // A coding tool works in a place of its own: the chat is made first, empty (no model turn), then the run starts in it.
  async function startCoding(toolId: string, task: string, newSession: boolean, asBrain: boolean) {
    const tool = codingMentions.find((candidate) => candidate.id === toolId)
    const session = await api.createSession({ text: '', title: task, ...answering(), ...(agentId ? { agentId } : {}), ...worksIn(asBrain && tool?.withoutSandbox ? '' : tool?.needsSandbox ? NEW_SANDBOX : codingPlace), ...(projectId ? { projectId } : {}) })
    try {
      if (asBrain && session.agent.brain?.in_chat === true) {
        await api.sendMessage(session.id, task, {})
        setPendingFirst(session.id, { text: task, startLabel: 'Starting the chat…' })
      } else await codingTools.run(session.id, { to: toolId, task, newSession, brain: asBrain })
    } catch (error) {
      // Nothing started: the empty chat goes away and the text stays in the composer.
      await api.deleteSession(session.id).catch(() => undefined)
      throw error
    }
    window.dispatchEvent(new Event(SESSIONS_CHANGED))
    router.push(`/c/${encodeURIComponent(session.id)}`)
  }

  const appHandlers = useMemo<AppCommandHandlers>(
    () => ({
      new: (arg) => (arg ? start(arg) : undefined),
      clear: () => undefined,
      model: (arg, { openMenu }) => {
        const agent = outside ?? toolBrain
        if (!arg || agent !== null) return openMenu('model') ? undefined : `Model: ${agent === null ? model : brainLabel(agent, harnessList)}`
        chooseModel(checkModel(arg, models === null ? null : availableIds(models)))
        return `Model set to ${arg}.`
      },
      ...(outside !== null || toolBrain !== null ? {} : { effort: (arg, { openMenu }) => {
        if (!arg) return openMenu('effort') ? undefined : `Reasoning effort: ${effort}`
        const chosen = chooseEffort(arg, undefined)
        setEffort(chosen)
        return `Reasoning effort set to ${chosen}.`
      } }),
    }),
    // `start` reads the model and effort chosen at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, models, effort, outside, toolBrain, harnessList],
  )
  const noModels = outside === null && models !== null && availableIds(models).length === 0 && !failure
  const selection = useCanvasSelection()
  // What the chat works in when nothing is picked. In a browser only a Project has a name for that.
  const projectPlace = project?.environment?.environment_id
  const home = projectId !== '' && project ? { id: typeof projectPlace === 'string' && usableEnvironments.some((e) => e.id === projectPlace) ? projectPlace : '', name: project.name }
    : usableEnvironments.some((e) => e.id === DEFAULT_FOLDER) ? { id: DEFAULT_FOLDER, name: 'Default folder' } : undefined
  /** A menu choice; "Choose a folder…" opens the system dialog and works in the folder it returns. */
  const pickEnvironment = (id: string) => {
    if (id !== CHOOSE_FOLDER) {
      setEnvironmentId(id)
      return
    }
    void chooseFolder().then((chosen) => {
      if ('environment' in chosen) {
        setUsableEnvironments((list) => [...list.filter((e) => e.id !== chosen.environment.id), chosen.environment])
        setEnvironmentId(chosen.environment.id)
      } else if ('error' in chosen) {
        toast({ type: 'error', body: chosen.error, uniqueID: 'choose-folder' })
      }
    })
  }
  const settings: ComposerSettings = { models, model, onModelChange: chooseModel, ...(needsAgentry ? {} : { outside: { value: outside, harnesses: harnessList, onChange: chooseOutside } }), effort, onEffortChange: setEffort, agents: agents.map((a) => ({ id: a.id, name: a.name ?? '', ...(a.built_in ? { builtIn: true, description: descriptionOf(a) } : {}) })), agentId, onAgentChange: chooseAgent, environments, environmentId: shownPlace, ...(home === undefined ? {} : { home }), onEnvironmentChange: pickEnvironment, environmentLoading: !environmentsLoaded || freshLoading }
  const composerFor = (floating: boolean) => {
    const filled = floating ? askRestore : restore
    return (
    <VStack gap={2}>
      <Composer
      quote={draftKind === null || selection === null ? null : { label: selection.label, text: selection.quote, onRemove: clearCanvasSelection }}
      onSend={draftKind === null ? start : async (text, files) => { await promoteDraft(text, files) }}
      onCancelSend={() => creating.current?.abort()}
      // An external agent takes words only: no files, no skills, no work handed over.
      canAttach={outside === null}
      coding={outside === null ? { tools: codingMentions, run: startCoding, ...(needsAgentry ? {} : { brain: { tool: toolBrain?.tool ?? null, model: toolBrain?.model ?? null, onChange: chooseTool } }) } : undefined}
      // A draft opens on its blank content, which keeps the focus.
      autoFocus={draftKind === null && !(inside !== undefined && isPhone)}
      tucked={floating}
      density={draftKind === null && !pending ? 'spacious' : 'balanced'}
      isDisabled={outside === null && ((!model && toolBrain === null) || (!needsAgentry && defaultBrain === undefined))}
      commands={outside === null ? commands : NO_COMMANDS}
      appHandlers={appHandlers}
      key={filled?.n ?? 0}
      initialValue={filled?.text ?? initialValue}
      placeholder={outside !== null || toolBrain !== null ? `Message ${brainName(outside ?? toolBrain!, harnessList)}…` : draftKind === null ? 'How can Agentry help today?' : draftKind === 'doc' ? 'Ask Agentry to write it' : draftKind === 'deck' ? 'Ask Agentry to make the slides' : 'Ask Agentry to fill it in'}
      status={
        failure && !failure.unavailable && !failure.limit
          ? { type: 'error', message: failure.message }
          : noModels && toolBrain === null
            ? { type: 'warning', message: models?.find((m) => m.reason)?.reason ?? 'No models are configured.' }
            : undefined
      }
      settings={settings}
      />
      {/* Who runs the chat and where: under the input, so a long sandbox name does not crowd it. */}
      {!pending && (!floating || canvasLayout === 'full') && <ContextMenus settings={settings} />}
    </VStack>
    )
  }
  const composer = composerFor(false)
  const isPlaced = inside !== undefined && !pending
  return (
    <VStack xstyle={styles.page}>
      {!isPlaced && <TopBar />}
      {failure?.limit && <UsageLimitBanner message={failure.message} />}
      {failure?.unavailable && <ErrorBanner message={failure.message} onRetry={failure.retry} />}
      {isPlaced ? inside.render(composer) : draftKind !== null ? (
        <div {...stylex.props(styles.draftStage)} data-testid="new-chat-draft">
          {draftError !== null && <Banner status="error" title={draftError} />}
          <CanvasSplit
            // A failure or a missing model is told in the composer, and both layouts show it.
            layout={canvasLayout}
            onLayoutChange={setCanvasLayout}
            chat={
              <div {...stylex.props(styles.draftChat)}>
                <div {...stylex.props(styles.draftIntro)}>
                  <Heading level={2}>{DRAFT_HEADINGS[draftKind]}</Heading>
                  <PromptChips label="Starter prompts" hAlign="center" prompts={DRAFT_PROMPTS[draftKind]} onPick={(text) => setRestore((r) => ({ text, n: (r?.n ?? 0) + 1 }))} />
                  {draftKind === 'sheet' && <Button label="Import a spreadsheet" size="sm" variant="ghost" icon={<Icon icon={ArrowUpTrayIcon} size="sm" />} onClick={() => importDraft.current?.()} />}
                </div>
                {draftSending && <CanvasProgressCard label="Starting the chat…" live />}
                {composer}
              </div>
            }
            canvas={<DraftCanvas kind={draftKind} readRef={readDraft} fileRef={draftFile} importRef={importDraft} showImport={canvasLayout === 'full'} end={<CanvasLayoutToggle layout={canvasLayout} onChange={setCanvasLayout} />} />}
            ask={composerFor(true)}
            open={draftComposerOpen}
            onOpenChange={setDraftComposerOpen}
            status={draftSending ? <CanvasProgressCard label="Starting the chat…" live /> : undefined}
            askHeader={<HStack hAlign="center" paddingBlock={1}><PromptChips label="Starter prompts" prompts={DRAFT_PROMPTS[draftKind]} onPick={(text) => { setAskRestore((r) => ({ text, n: (r?.n ?? 0) + 1 })) }} /></HStack>}
          />
        </div>
      ) : pending ? (
        // Like an open chat from the first send: the message on top, the composer docked at the bottom.
        <VStack xstyle={styles.chat} data-testid="new-chat-pending">
          <ChatLayout xstyle={styles.chat} density="spacious" composer={composer}>
            <ChatMessageList isStreaming={false}>
              <Message view={{ kind: 'user', id: 'pending', text: pending.text, ...(pending.files ? { files: pending.files } : {}) }} answer={async () => undefined} />
              {/* The session does not exist yet: say so instead of "thinking" (a new sandbox also has to start). */}
              <Thinking label={environmentId?.startsWith(NEW_SANDBOX) ? 'Starting a sandbox…' : 'Starting the chat…'} />
            </ChatMessageList>
          </ChatLayout>
        </VStack>
      ) : isPhone && !createKind ? (
        // On a phone the box is where the thumb is, as in an open chat.
        <VStack xstyle={styles.chat} data-testid="new-chat-start">
          <VStack gap={6} xstyle={styles.phoneStart}>
            <Center><Wordmark size="lg" /></Center>
            <RecentFiles />
          </VStack>
          <VStack xstyle={styles.phoneBox}>{composer}</VStack>
        </VStack>
      ) : (
        <Center axis="both" padding={6} paddingBlockStart={10} minHeight="85%" data-testid="new-chat-start">
          <VStack gap={6} width="100%" maxWidth={760} hAlign="stretch">
            {createKind ? (
              <Center>
                <CreateForm kind={createKind} onCreate={(text) => void start(text, undefined, CREATE_EFFORT, true).catch(() => undefined)} />
              </Center>
            ) : (
              <>
                <Center>
                  <Wordmark size="lg" />
                </Center>
                {composer}
                <RecentFiles />
              </>
            )}
          </VStack>
        </Center>
      )}
    </VStack>
  )
}

function actionKeyFrom(params: { get(name: string): string | null }): string | null {
  const seed = params.get('seed')
  const schedule = params.get('schedule')
  const prompt = params.get('prompt')
  const environment = params.get('environment')
  const project = params.get('project')
  const fresh = params.get('fresh')
  const create = params.get('create')
  const agent = params.get('agent')
  const outside = params.get('runs_on')
  if (seed || create || schedule || prompt || environment || project || agent || outside) {
    return `preset:${seed ?? ''}|${create ?? ''}|${schedule ?? ''}|${prompt ?? ''}|${environment ?? ''}|${project ?? ''}|${agent ?? ''}|${outside ?? ''}`
  }
  if (fresh) return `fresh:${fresh}`
  return null
}

/** Remounts the inner chat when preset/fresh params arrive, but ignores the inner component's URL cleanup. */
export function NewChat() {
  const params = useSearchParams()
  const actionKey = actionKeyFrom(params)
  const lastAction = useRef<string | null>(actionKey)
  const cleaning = useRef(actionKey !== null && !isDraftKind(params.get('create')))
  const [innerKey, setInnerKey] = useState(0)

  useEffect(() => {
    if (actionKey) {
      if (actionKey === lastAction.current) return
      lastAction.current = actionKey
      cleaning.current = !isDraftKind(params.get('create'))
      setInnerKey((k) => k + 1)
      return
    }
    if (cleaning.current) {
      // The inner component cleaned the preset URL; keep its applied state but allow the same preset again.
      cleaning.current = false
      lastAction.current = null
      return
    }
    if (lastAction.current !== null) {
      lastAction.current = null
      setInnerKey((k) => k + 1)
    }
  }, [actionKey])

  return <NewChatInner key={innerKey} />
}

/** The message box inside another page (a project's); the first message turns the page into the chat. */
export function NewChatIn(props: NewChatPlace) {
  return <NewChatInner inside={props} />
}
