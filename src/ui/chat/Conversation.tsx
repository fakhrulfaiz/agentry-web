'use client'

/**
 * One open conversation: history plus the live stream (`useConversation`),
 * rendered as chat rows, with the composer pinned below. Errors: a 401 goes to
 * `/login` (the hook and client do this); a 503 shows the ErrorBanner with
 * Retry; any other error shows the API's message inline in the composer. A
 * stream the server refuses (403/404) shows a warning banner.
 *
 * Views: Chat, and Trajectory (what the agent did, as a ledger with timing and
 * an inspector), switched by the tabs under the title and remembered per
 * session. Both read the same live state and both stay mounted: the inactive
 * one is hidden (and inert), so switching keeps the composer draft and the
 * chat's scroll position. The trajectory's "Show in chat" switches to Chat,
 * scrolls to the record's row (retrying for a few frames while it renders)
 * and marks it briefly; a row that never shows up gives a short notice.
 *
 * Settings: the composer's model and effort menus start at the session's
 * stored values; the next message carries only what changed. A refused change
 * (409 `session_setting_not_live`) keeps the draft, shows Agentry's message and
 * puts the menus back.
 */
import { Drawer, DrawerHeader } from '@astryxdesign/core/Drawer'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { availableIds, withStored } from '@/api/model-options'
import type { ModelOption, RewindChoice } from '@/api/types'
import { ChangesCard, changesPlacement } from './ChangesCard'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { ChatLayout, ChatMessageList } from '@astryxdesign/core/Chat'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { VStack } from '@astryxdesign/core/VStack'
import { Bars3BottomLeftIcon, ChevronDownIcon, ComputerDesktopIcon, CubeTransparentIcon, FolderIcon, RectangleGroupIcon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useToast } from '@astryxdesign/core/Toast'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError, isCancelledSend, isSignedOut, isUsageLimit, SETTING_NOT_LIVE, titleFrom } from '@/api/client'
import { onModelsChanged } from '@/api/models-changed'
import type { OAIAgentSession } from '@/api/types'
import type { MessageView } from '@/chat/reducer'
import { AppCommandError, chooseEffort, chooseModel, type AppCommandHandlers } from '@/commands/app-commands'
import { refreshCommands, useCommandList, useCommandsLoader } from '@/commands/commands-store'
import { REFRESH_MS } from '@/commands/list-store'
import { useSkillCommands, useSkillsLoader } from '@/skills/skills-store'
import { goToLogin, useConversation, type ActionAnswer, type ClosedReason } from '@/chat/use-conversation'
import { ErrorBanner, isUnavailable } from '@/ui/errors/ErrorBanner'
import { UsageLimitBanner } from '@/ui/shared/UsageLimitBanner'
import { ChatEnvironmentChip, useChatPlace } from './ChatEnvironmentChip'
import { SignInHandoffContext } from './sign-in-handoff'
import { ChatTitleMenu } from '@/ui/shell/ChatTitleMenu'
import { announceSessions, RenameDialog, SESSIONS_CHANGED, type SessionRef } from '@/ui/shell/session-actions'
import { TopBar } from '@/ui/shell/TopBar'
import { PreviewPanelProvider, usePreviewPanel } from '@/preview/store'
import { PanelConversationContext, usePanelConversation } from '@/chat/panel-data'
import { usePanelData } from '@/chat/use-panel-data'
import { BrowserAutoOpen } from '@/ui/preview/BrowserView'
import { PreviewPanel } from '@/ui/preview/PreviewPanel'
import { WINDOW_TITLE, WINDOW_VIEW } from '@/ui/preview/WindowView'
import { CanvasAutoOpen } from '@/ui/preview/CanvasView'
import { useSessionView, ViewTabs, type ViewOption } from '@/ui/shell/ViewTabs'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { buildTrajectory, type TrajectoryRecord } from '@/ui/trajectory/build-trajectory'
import { TrajectoryView } from '@/ui/trajectory/TrajectoryView'
import { useChatSettings, withSettings } from './chat-settings'
import type { UserFile } from '@/chat/attachments'
import { brainLabel, brainName, brainOf, isOutside } from '@/coding/brain'
import { useHarnesses } from '@/coding/use-harnesses'
import { CHAT_BRAIN_KEY, useChatBrain, useDefaultToolBrain } from './use-chat-brain'
import { codingToolName } from '@/chat/delegation'
import { codingTools } from '@/coding/tools'
import { useCodingMentions } from './use-coding-mentions'
import { Composer } from './Composer'
import { CanvasFocus } from './CanvasFocus'
import { dismissOpenFile, useOpenFilePath } from '@/chat/open-file'
import { FileFocus } from '@/ui/preview/FileFocus'
import { CanvasLayoutToggle, useCanvasLayout } from './CanvasSplit'
import { clearCanvasSelection, useCanvasSelection } from '@/chat/canvas-selection'
import { CanvasProgressCard } from './CanvasProgressCard'
import { HelpersButton } from './HelpersButton'
import { LearningNotices } from './LearningNotices'
import { CONTINUE_AFTER_RESTART } from '@/chat/continue'
import { ConnectionPill } from './ConnectionPill'
import { liveAppRows, Message, renderRows } from './Message'
import { ReplacedApps } from './AppCard'
import { OpenApps } from './OpenApps'
import { hiddenEditCards, replacedApps } from '@/chat/mini-app'
import { scrollToItem } from './reveal'
import { StreamScrollButton } from './StreamScrollButton'
import { DeliveredFiles, useSessionDeliverables } from './SessionArtifacts'
import { ApprovalLevelChip } from '@/ui/shared/ApprovalLevelChip'
import { SessionFilesContext } from './session-files'
import { ChatProjectContext } from './chat-project'
import { ChecklistIcon } from '@/ui/icons/ChecklistIcon'
import { TrajectoryIcon } from '@/ui/icons/TrajectoryIcon'
import { PanelRightIcon } from '@/ui/icons/PanelRightIcon'
import { SubagentActions, SubagentItems } from './SubagentCard'
import { waitingOnSubagentsOnly } from '@/chat/subagent-actions'
import { Thinking } from './Thinking'
import { groupTurns, isQuiet, teamPlaces, whileWriting } from './group-turns'
import { ChatOverview, useOverviewSwitch } from './ChatOverview'
import { TurnRoom } from './TurnRoom'
import { WritingNow, writingLabel } from './WritingNow'
import { TeamPicture } from './TeamPicture'
import { TurnGroup } from './TurnGroup'
import { hasVisibleOutput, readShowSteps, shouldWaitForOutput, waitingLabel } from '@/chat/show-steps'
import { readOpenFolds, writeOpenFolds } from '@/chat/open-folds'
import { usePrefersReducedMotion } from './use-reduced-motion'
import { TakenBack } from './TakenBack'
import { takenLines } from './taken-lines'
import type { Rewinding } from './UserMessage'

const NO_COMMANDS: never[] = []

type View = 'chat' | 'trajectory'
const VIEWS: ViewOption<View>[] = [
  { value: 'chat', label: 'Chat', icon: Bars3BottomLeftIcon },
  { value: 'trajectory', label: 'Trajectory', icon: TrajectoryIcon },
]
const VIEW_VALUES = VIEWS.map((v) => v.value)
/** How long a row revealed from the trajectory stays marked. */
export const HIGHLIGHT_MS = 1_600
/** How many animation frames "Show in chat" waits for the row to render. */
export const REVEAL_FRAMES = 10

const styles = stylex.create({
  page: { blockSize: '100%', minBlockSize: 0 },
  column: { flexGrow: 1, minInlineSize: 0 },
  // Room for the view chips above the trajectory's own toolbar (a phone).
  belowChips: { paddingBlockStart: 44 },
  chat: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
  views: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%', position: 'relative' },
  // Both views stay mounted; the inactive one keeps its box (and its scroll position) but is not shown.
  inactive: { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none' },
})

/** The `environmentId` prop for chats that run in a sandbox (the only ones with a terminal). */
function sandboxEnvironmentProp(environment: { type?: string; environment_id?: unknown } | undefined): { environmentId?: string } {
  return environment?.type === 'sandbox' && typeof environment.environment_id === 'string' ? { environmentId: environment.environment_id } : {}
}

/** Opens `?file=<path>` (from the Artifacts page) once, on every screen. */
function OpenLinkedFile() {
  const { actions } = usePreviewPanel()
  useEffect(() => {
    const file = new URLSearchParams(window.location.search).get('file')
    if (file) actions.openFile(file)
  }, [actions])
  return null
}

/** Workspace button in the chat header (opens the panel's Start page). */
function PreviewControls() {
  const { actions, state } = usePreviewPanel()
  return (
    <IconButton
      label={state.open ? 'Close workspace panel' : 'Open workspace panel'}
      aria-pressed={state.open}
      tooltip={state.open ? 'Close workspace panel' : 'Workspace: files and terminal'}
      variant={state.open ? 'secondary' : 'ghost'}
      size="sm"
      icon={<Icon icon={PanelRightIcon} size="sm" />}
      onClick={actions.toggle}
    />
  )
}

/** The place of the panel about the chat: a column where there is room and the workspace is closed, a sheet on a phone. */
function AboutPanel({ isOpen, onOpenChange, children }: { isOpen: boolean; onOpenChange(open: boolean): void; children: ReactNode }) {
  const isPhone = useIsPhone()
  const { state } = usePreviewPanel()
  if (isPhone) {
    return (
      <Drawer isOpen={isOpen} onOpenChange={onOpenChange} label="About this chat">
        <Layout header={<DrawerHeader title="About this chat" onOpenChange={onOpenChange} />} content={<LayoutContent padding={0}>{children}</LayoutContent>} />
      </Drawer>
    )
  }
  return isOpen && !state.open ? children : null
}

/** The open chat's top row: its title, then the canvas, where it runs and the workspace; on a phone all but the title is behind ⋯. */
function ChatTopBar({ session, isBlank, view, onView, onOpenCanvas, connection, isAboutOpen, onAbout }: {
  session: OAIAgentSession | null
  isBlank: boolean
  view: View
  onView(view: View): void
  /** Absent while the chat has nothing for the canvas. */
  onOpenCanvas?: (() => void) | undefined
  connection: ReactNode
  /** The panel that says how the chat stands. */
  isAboutOpen: boolean
  onAbout(open: boolean): void
}) {
  const isPhone = useIsPhone()
  const { state: panel, actions } = usePreviewPanel()
  const { usedScreen } = usePanelConversation()
  // An agent that may see your computers, or did.
  const hasWindows = (session?.agent.computers ?? 'off') !== 'off' || usedScreen?.screen.kind === 'window'
  const isWatching = panel.open && panel.active === `view:${WINDOW_VIEW}`
  const toggleWatch = () => { if (isWatching) actions.close(); else actions.openView(WINDOW_VIEW, WINDOW_TITLE) }
  // One column beside the chat at a time.
  const isAboutShown = isAboutOpen && !panel.open
  const toggleAbout = () => { if (panel.open) actions.close(); onAbout(!isAboutShown) }
  const place = useChatPlace(session?.environment, session?.project_id)
  const router = useRouter()
  if (session === null || isBlank) return <TopBar status={connection} />
  return (
    <TopBar
      hasLine
      title={
        <HStack gap={3} vAlign="center">
          <ChatTitleMenu sessionId={session.id} metadata={session.metadata} />
          {!isPhone && <ViewTabs views={VIEWS} value={view} onChange={onView} />}
        </HStack>
      }
      end={
        <>
          {onOpenCanvas && <Button label="Open in canvas" size="sm" variant="secondary" onClick={onOpenCanvas} />}
          <ChatEnvironmentChip environment={session.environment} projectId={session.project_id} />
          {hasWindows && <IconButton label={isWatching ? 'Hide your computers' : 'Show your computers'} tooltip="Your computers" variant="ghost" size="sm" aria-pressed={isWatching} icon={<Icon icon={ComputerDesktopIcon} size="sm" />} onClick={toggleWatch} />}
          <IconButton label={isAboutShown ? 'Hide about this chat' : 'About this chat'} tooltip="To-do, helpers and changes" variant={isAboutShown ? 'secondary' : 'ghost'} size="sm" aria-pressed={isAboutShown} icon={<Icon icon={ChecklistIcon} size="sm" />} onClick={toggleAbout} />
          <PreviewControls />
        </>
      }
      menu={[
        ...VIEWS.filter((other) => other.value !== view).map((other) => ({ label: other.label, icon: <Icon icon={other.icon} />, onClick: () => onView(other.value) })),
        { label: 'About this chat', icon: <Icon icon={ChecklistIcon} />, onClick: () => onAbout(true) },
        { label: 'Files and terminal', icon: <Icon icon={PanelRightIcon} />, onClick: actions.toggle },
        ...(hasWindows ? [{ label: WINDOW_TITLE, icon: <Icon icon={ComputerDesktopIcon} />, onClick: toggleWatch }] : []),
        ...(onOpenCanvas ? [{ label: 'Open in canvas', icon: <Icon icon={RectangleGroupIcon} />, onClick: onOpenCanvas }] : []),
        ...(place === null ? [] : [
          { type: 'divider' as const },
          { label: place.label, icon: <Icon icon={place.kind === 'project' ? FolderIcon : CubeTransparentIcon} />, ...(place.kind === 'project' && session.project_id ? { onClick: () => router.push(`/projects/${encodeURIComponent(session.project_id!)}`) } : { isDisabled: true }) },
        ]),
      ]}
      status={connection}
    />
  )
}

const CLOSED_NOTICE: Record<ClosedReason, { title: string; description: string }> = {
  forbidden: {
    title: 'Live updates are not available',
    description: 'You do not have access to this chat’s event stream. Reload the page to try again.',
  },
  not_found: {
    title: 'Live updates stopped',
    description: 'Agentry no longer has an event stream for this chat. Reload the page to try again.',
  },
}

type Failure = { message: string; retry?: () => void; unavailable: boolean; limit?: boolean }

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
}

/** For each notice, the user message that started its turn (what Retry resends). */
function retryTexts(items: MessageView[]): Map<string, string> {
  const out = new Map<string, string>()
  let lastUser: string | null = null
  for (const v of items) {
    if (v.kind === 'user') lastUser = v.text
    else if (v.kind === 'notice' && lastUser !== null) out.set(v.id, lastUser)
  }
  return out
}

export function Conversation({ sessionId, canvasFocus = false, canvasApp, canvasFile }: { sessionId: string; canvasFocus?: boolean; canvasApp?: string; canvasFile?: string }) {
  // A chat made from Create starts canvas-first and stays so until "Open in chat".
  const [focused, setFocused] = useState(canvasFocus)
  /** The workspace file filling the canvas, when it is a file and not an app. */
  const [focusFile, setFocusFile] = useState<string | null>(canvasFocus ? canvasFile ?? null : null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [canvasLayout, setCanvasLayout] = useCanvasLayout()
  const showComposer = useCallback(() => setComposerOpen(true), [])
  const hideComposer = useCallback(() => setComposerOpen(false), [])
  const { state, loaded, ready, firstSend, connection, closedReason, send, stop, cancelSend, answer, runCommand } = useConversation(sessionId)
  const router = useRouter()
  const toast = useToast()
  const [session, setSession] = useState<OAIAgentSession | null>(null)
  // The menu lists belong to this chat; they reload when the chat changes.
  useSkillsLoader(sessionId)
  useCommandsLoader(sessionId)
  const commands = useSkillCommands(sessionId)
  const dshCommands = useCommandList(sessionId)
  const [renaming, setRenaming] = useState<SessionRef | null>(null)
  const [models, setModels] = useState<ModelOption[] | null>(null)
  const settings = useChatSettings(session)
  const chatProjectId = session?.project_id ?? null
  const chatProject = useMemo(() => (session === null || chatProjectId === null ? null : { sessionId: session.id, projectId: chatProjectId }), [session?.id, chatProjectId]) // eslint-disable-line react-hooks/exhaustive-deps -- only the ids matter
  const [missing, setMissing] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const isPhone = useIsPhone()
  const [view, setView] = useSessionView<View>(sessionId, VIEW_VALUES, 'chat')
  const [selected, setSelected] = useState<string | null>(null)
  const [reveal, setReveal] = useState<string | null>(null)
  const [dismissedLearning, setDismissedLearning] = useState<ReadonlySet<string>>(new Set())
  const [highlight, setHighlight] = useState<string | null>(null)
  // Finished turns whose work block the user toggled away from the default (collapsed, or expanded with "Always show steps").
  const [showSteps, setShowSteps] = useState(false)
  useEffect(() => setShowSteps(readShowSteps()), [])
  // Kept per chat for the browser session, so a remount or reload does not close them.
  const [expanded, setExpandedState] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => setExpandedState(readOpenFolds(sessionId)), [sessionId])
  const setExpanded = useCallback(
    (update: (cur: ReadonlySet<string>) => ReadonlySet<string>) =>
      setExpandedState((cur) => {
        const next = update(cur)
        writeOpenFolds(sessionId, next)
        return next
      }),
    [sessionId],
  )
  // A message was just sent: show the waiting row until the session reports its turn.
  const [sent, setSent] = useState(false)
  const [isColumnOpen, setColumnOpen] = useOverviewSwitch()
  // On a phone it covers the chat, so it never opens by itself there.
  const [isSheetOpen, setSheetOpen] = useState(false)
  const [isAboutOpen, setAboutOpen] = isPhone ? [isSheetOpen, setSheetOpen] : [isColumnOpen, setColumnOpen]
  // Notices already shown: a turn that fails or is stopped after the send adds a new one and ends the wait.
  const seenNotices = useRef<Set<string>>(new Set())
  const noticesAtSend = useRef<Set<string>>(new Set())
  // Older turns are not output for the send we are waiting on; keep their ids as a baseline.
  const itemsAtSend = useRef<ReadonlySet<string>>(new Set())
  const itemsNow = useRef(state.items)
  itemsNow.current = state.items
  const reducedMotion = usePrefersReducedMotion()
  // Something the user can actually see from this send already: no waiting row.
  const visibleOutput = hasVisibleOutput(
    itemsAtSend.current.size > 0 ? state.items.filter((v) => !itemsAtSend.current.has(v.id)) : state.items,
  )
  useEffect(() => {
    for (const view of state.items) if (view.kind === 'notice') seenNotices.current.add(view.id)
  }, [state.items])
  const endedInNotice = state.items.some((v) => v.kind === 'notice' && !noticesAtSend.current.has(v.id))
  useEffect(() => {
    if (
      sent &&
      (state.status === 'in_progress' ||
        state.status === 'requires_action' ||
        visibleOutput ||
        endedInNotice ||
        closedReason)
    ) {
      setSent(false)
    }
  }, [sent, state.status, visibleOutput, endedInNotice, closedReason])
  // Same state as the chat, so the trajectory updates live with it.
  const chatBrain = session == null ? null : brainOf(session.agent)
  // An external agent answers here: it takes words only, and the chat stays with it.
  const outside = isOutside(chatBrain) ? chatBrain : null
  const harnessList = useHarnesses(chatBrain != null)
  const model = outside === null ? session?.agent.model : brainLabel(outside, harnessList)
  const trajectory = useMemo(
    () => buildTrajectory(state.turns, state.log, state.subagents, model ? { model } : {}),
    [state.turns, state.log, state.subagents, model],
  )
  // Each subagent's items as the hook last read them, for the cards in the chat.
  const showInChat = useCallback(
    (record: TrajectoryRecord) => {
      setView('chat')
      setReveal(record.chatItemId)
    },
    [setView],
  )
  // Once Chat is rendered, scroll to the revealed row and mark it.
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (view !== 'chat' || reveal === null) return
    const id = reveal
    let frames = 0
    let handle = 0
    const attempt = () => {
      if (scrollToItem(id, !reducedMotion)) {
        setReveal(null)
        setHighlight(id)
        if (highlightTimer.current) clearTimeout(highlightTimer.current)
        highlightTimer.current = setTimeout(() => setHighlight(null), HIGHLIGHT_MS)
        return
      }
      // The row may not be rendered yet: try again on the next frames, then say so.
      frames += 1
      if (frames < REVEAL_FRAMES) {
        handle = requestAnimationFrame(attempt)
        return
      }
      setReveal(null)
      toast({ type: 'info', body: 'That step is not shown in the chat.', uniqueID: `reveal-${id}` })
    }
    attempt()
    return () => cancelAnimationFrame(handle)
  }, [view, reveal, reducedMotion, toast])
  useEffect(
    () => () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current)
    },
    [],
  )

  const loadSession = useCallback(async () => {
    try {
      setSession(await api.getSession(sessionId))
      setFailure(null)
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      if (error instanceof ApiError && error.status === 404) return setMissing(true)
      setFailure({ message: messageOf(error), retry: () => void loadSession(), unavailable: isUnavailable(error), limit: isUsageLimit(error) })
    }
  }, [sessionId])
  useEffect(() => {
    void loadSession()
  }, [loadSession])

  // The model menu offers the same models as a new chat; without them it still names the session's.
  useEffect(() => {
    let live = true
    const load = () => api.models().then(
      (list) => live && setModels(list),
      (error: unknown) => {
        if (isSignedOut(error)) return goToLogin()
        if (live) setModels([])
      },
    )
    void load()
    const unsubscribe = onModelsChanged(() => void load())
    return () => {
      live = false
      unsubscribe()
    }
  }, [])
  // Coding tools in the `@` menu: only in a sandbox chat; a run still going makes the tools Busy.
  const codingRuns = useMemo(
    () => state.subagents.flatMap((r) => (r.subagent.provider === undefined ? [] : [{ provider: r.subagent.provider, running: r.subagent.run_status === 'running' || (r.subagent.run_status === undefined && r.subagent.status === 'active'), failure: r.subagent.failure ?? null }])),
    [state.subagents],
  )
  const codingMentions = useCodingMentions({ sandbox: sandboxEnvironmentProp(session?.environment).environmentId !== undefined, ...sandboxEnvironmentProp(session?.environment), runs: codingRuns })
  // The chat's own brain (its saved agent's) comes before the owner's default.
  const defaultTool = useDefaultToolBrain()
  const ownTool = chatBrain != null && !isOutside(chatBrain) ? chatBrain : null
  const [pickedBrain, pickBrain] = useChatBrain(sessionId, session?.metadata?.[CHAT_BRAIN_KEY], (chatBrain === undefined ? defaultTool : ownTool)?.tool ?? null)
  const answersInChat = session?.agent.brain?.in_chat === true
  const brain = answersInChat ? session.agent.brain!.tool : pickedBrain
  const inSandbox = sandboxEnvironmentProp(session?.environment).environmentId !== undefined
  // A chat with brain runs beside it goes on that way: its own history lacks what was said in them.
  const hasBrainRuns = state.subagents.some((r) => r.subagent.brain === true)
  const setBrain = useCallback((tool: string | null) => {
    if (!answersInChat && (tool === null || hasBrainRuns || !(inSandbox || codingMentions.some((candidate) => candidate.id === tool && candidate.withoutSandbox)))) return pickBrain(tool)
    const next = tool === null ? null : { tool, model: defaultTool?.tool === tool ? defaultTool.model ?? null : null }
    void api.setChatBrain(sessionId, next).then((updated) => {
      setSession((current) => (current ? { ...current, agent: { ...current.agent, brain: updated.agent.brain ?? null } } : current))
      pickBrain(tool)
    }, (error: unknown) => {
      if (error instanceof ApiError && error.code === 'model_switch_unsupported' && !answersInChat) pickBrain(tool)
      else if (!isSignedOut(error)) setFailure({ message: messageOf(error), retry: () => setBrain(tool), unavailable: isUnavailable(error), limit: false })
    })
  }, [answersInChat, hasBrainRuns, inSandbox, codingMentions, pickBrain, defaultTool, sessionId])
  const brainModel = [ownTool, defaultTool].find((candidate) => candidate?.tool === brain)?.model ?? null
  const runCoding = useCallback((toolId: string, task: string, newSession: boolean, asBrain: boolean) => codingTools.run(sessionId, { to: toolId, task, newSession, brain: asBrain }).then(() => undefined), [sessionId])
  const modelOptions = useMemo(() => {
    if (models === null) return null
    return withStored(models, session?.agent.model ?? undefined)
  }, [models, session?.agent.model])

  /** Runs an action; a failure becomes the banner (503) or the inline message. */
  const run = useCallback(async (call: () => Promise<void>) => {
    try {
      await call()
      setFailure(null)
    } catch (error) {
      if (!isSignedOut(error) && !isCancelledSend(error)) setFailure({ message: messageOf(error), retry: () => void run(call), unavailable: isUnavailable(error), limit: isUsageLimit(error) })
      throw error
    }
  }, [])

  // The next message carries only the changed model / effort. Accepted: the session holds them now.
  // Refused (409 session_setting_not_live): nothing was queued, the draft stays, and the menus go back.
  const { change, revert } = settings
  const onSend = useCallback(
    async (text: string, files?: UserFile[], rewind?: RewindChoice & { item_id: string }) => {
      itemsAtSend.current = new Set(itemsNow.current.map((v) => v.id))
      noticesAtSend.current = new Set(seenNotices.current)
      setSent(true)
      try {
        // A refused rewind is said where the message is edited, not in the banner.
        await (rewind === undefined ? run(() => send(text, change, files)) : send(text, change, files, rewind))
      } catch (error) {
        setSent(false)
        if (error instanceof ApiError && error.code === SETTING_NOT_LIVE) revert()
        throw error
      }
      if (change.model || change.effort) {
        setSession((current) => (current ? withSettings(current, change) : current))
        revert()
      }
    },
    [run, send, change, revert],
  )
  // Edit and Retry go back to before the message; a message the log does not hold yet cannot be gone back to.
  const rewindFor = (view: MessageView): Rewinding | undefined => {
    if (view.kind !== 'user' || !view.id.startsWith('item_msg_') || outside !== null) return undefined
    return {
      preview: () => api.rewindPreview(sessionId, view.id),
      send: async (text, choice) => {
        // A chat named after its first message is named after what replaces it.
        const isFirst = state.items.find((v) => v.kind === 'user')?.id === view.id
        await onSend(text, undefined, { ...choice, item_id: view.id })
        const title = session?.metadata?.['title']
        if (isFirst && title === titleFrom(view.text) && title !== titleFrom(text)) {
          const metadata = await api.renameSession(sessionId, titleFrom(text)).catch(() => undefined)
          if (metadata === undefined) return
          setSession((current) => (current ? { ...current, metadata } : current))
          announceSessions({ id: sessionId, metadata })
        }
      },
    }
  }
  /** Runs a backend slash command. A busy session or a stale catalog is a notice; the typed text stays. */
  const onRunCommand = useCallback(
    async (name: string, input: string) => {
      try {
        await runCommand(name, input)
        setFailure(null)
      } catch (error) {
        if (error instanceof ApiError && error.code === 'session_busy') throw new AppCommandError('Wait for the current turn to finish')
        if (error instanceof ApiError && error.code === 'command_not_found') {
          void refreshCommands(sessionId, Date.now() + REFRESH_MS)
          throw new AppCommandError('That command is no longer available')
        }
        if (!isSignedOut(error)) setFailure({ message: messageOf(error), retry: () => void onRunCommand(name, input).catch(() => {}), unavailable: isUnavailable(error), limit: isUsageLimit(error) })
        throw error
      }
    },
    [runCommand, sessionId],
  )
  const { setModel, setEffort } = settings
  const runsOn = outside?.runs_on ?? null
  const ownModel = outside?.model ?? null
  const appHandlers = useMemo<AppCommandHandlers>(() => {
    const startNew = async (arg: string) => {
      if (arg) {
        const created = await api.createSession({ text: arg, ...(runsOn === null ? { model: settings.model, ...(settings.effort === 'auto' ? {} : { effort: settings.effort }) } : { runsOn, model: ownModel }) })
        window.dispatchEvent(new Event(SESSIONS_CHANGED))
        router.push(`/c/${encodeURIComponent(created.id)}`)
      } else router.push('/')
    }
    return {
      new: startNew,
      clear: () => router.push('/'),
      ...(runsOn !== null ? {} : {
      model: (arg, { openMenu }) => {
        if (brain !== null) return openMenu('model') ? undefined : `Model: ${brainLabel({ tool: brain, model: brainModel }, harnessList)}`
        if (!arg) return openMenu('model') ? undefined : `Model: ${settings.model}`
        setModel(chooseModel(arg, modelOptions === null ? null : availableIds(modelOptions)))
        return `Model set to ${arg}. It applies from your next message.`
      },
      // An agent as the brain has its own; Agentry sets none for it.
      ...(brain !== null ? {} : { effort: (arg, { openMenu }) => {
        if (!arg) return openMenu('effort') ? undefined : `Reasoning effort: ${settings.effort}`
        const effort = chooseEffort(arg, undefined)
        setEffort(effort)
        return `Reasoning effort set to ${effort}. It applies from your next message.`
      } } satisfies AppCommandHandlers),
      } satisfies AppCommandHandlers),
      rename: () => setRenaming({ id: sessionId, metadata: session?.metadata }),
    }
  }, [router, settings.model, settings.effort, setModel, setEffort, modelOptions, sessionId, session?.metadata, runsOn, ownModel, brain, brainModel, harnessList])
  const onStop = useCallback(() => void run(stop).catch(() => {}), [run, stop])
  const { panel: panelData, split, subagentItems, onAnswer } = usePanelData(session?.agent.name ?? undefined, state, answer)

  const waitingHelpers = useMemo(() => new Set(split.bySubagent.keys()), [split.bySubagent])
  // Also the calls: a helper that an agent such as Claude Code started itself is known by its call only.
  const waitingWork = useMemo(() => new Set([...waitingHelpers, ...split.items.flatMap((v) => (v.kind === 'action' && v.action.type === 'approval' && v.action.call_id !== undefined ? [v.action.call_id] : []))]), [waitingHelpers, split.items])
  const agentName = session?.agent.name ?? (answersInChat ? codingToolName(session.agent.brain!.tool) : 'Agent')

  // Messages that came while this chat is open, however they were sent: the newest one stands near the top.
  const said = state.items.filter((v) => v.kind === 'user').length
  const saidBefore = useRef<number | null>(firstSend === null ? null : 0)
  if (saidBefore.current === null && loaded && ready) saidBefore.current = said
  const sends = Math.max(0, said - (saidBefore.current ?? said))
  const running =
    state.status === 'in_progress' || (state.status === 'requires_action' && !waitingOnSubagentsOnly(state))
  const openId = session?.id
  const panel = useMemo(() => ({ ...panelData, isWorking: running, ...(openId === undefined ? {} : { sessionId: openId }), ...(running ? {} : { send: (text: string) => void onSend(text).catch(() => {}) }) }), [running, panelData, onSend, openId])
  const selection = useCanvasSelection()
  const openPath = useOpenFilePath()
  const quote = useMemo(() => {
    if (openPath === null) return selection === null ? null : { label: selection.label, text: selection.quote, onRemove: clearCanvasSelection }
    const file = `> Open file: ${openPath}`
    return {
      label: selection === null ? openPath.slice(openPath.lastIndexOf('/') + 1) : selection.label,
      text: selection === null ? file : `${file}\n${selection.quote}`,
      onRemove: () => { clearCanvasSelection(); dismissOpenFile() },
    }
  }, [selection, openPath])
  // Every hook runs before the early return below (a hook after it crashed the page when a chat was not found).
  // Delivered files sit after the turn whose `present` call delivered them; any whose turn is not shown go last.
  const deliverables = useSessionDeliverables(sessionId ?? null, ready, !running)

  // Views that show no card: a show_app a newer call replaced, and edits a turn's other card already covers.
  const replaced = useMemo(() => new Set([...replacedApps(state.items), ...hiddenEditCards(state.items, state.turnOf)]), [state.items, state.turnOf])
  // A sign-in card's Take control: the desktop's own page, on its Screen tab with control, in a new tab so this chat stays put.
  const desktopId = sandboxEnvironmentProp(session?.environment).environmentId
  const signInHandoff = useMemo(
    () => desktopId === undefined ? null : () => { window.open(`/sandboxes/${encodeURIComponent(desktopId)}?screen=control`, '_blank') },
    [desktopId],
  )

  if (missing) {
    return (
      <VStack xstyle={styles.page}>
        <TopBar title="Chat not found" />
        <EmptyState title="This chat does not exist" description="It may have been deleted." headingLevel={2} />
      </VStack>
    )
  }

  const streaming = state.items.some((v) => v.kind === 'assistant' && v.streaming)
  const loading = !loaded || !ready
  // A new chat's session is `idle` until the turn starts, so only a finished turn record ends its wait.
  const turnEnded = state.turns.some((t) => t.status === 'completed' || t.status === 'failed' || t.status === 'cancelled')
  // The history is still arriving, the message is being queued, or the model is thinking
  // before its first visible output. A closed stream or an unavailable server shows its own notice.
  const liveApps = liveAppRows(state.liveCalls)
  const waiting = liveApps.length === 0 && shouldWaitForOutput({
    loading,
    ready,
    status: state.status,
    sent,
    firstSend: firstSend !== null,
    visibleOutput,
    endedInNotice,
    closedReason: closedReason !== null,
    unavailable: Boolean(failure?.unavailable),
    turnEnded,
  })
  const retries = retryTexts(state.items)
  // Continue is offered only on the newest item: a later turn means it already went on.
  const lastItemId = state.items.at(-1)?.id
  // A running turn folds into one live line too, unless "Always show steps" is on.
  const { entries, hasLine } = whileWriting(
    groupTurns(split.items, state.turnOf, state.turns, { live: !showSteps, waitingSubagents: waitingHelpers }),
    running ? state.writing : undefined, state.writing ? writingLabel(state.writing) : '',
  )
  const teams = teamPlaces(entries, state.turnOf, trajectory.turns)
  const changesAt = changesPlacement(entries, state.turnOf, state.turns)
  const placedTurns = new Set([...changesAt.values()].map((c) => c.turnId))
  const unplacedFiles = [...deliverables.byTurn].filter(([turnId]) => !placedTurns.has(turnId)).flatMap(([, files]) => files)
  // A chat with nothing in it yet has no trajectory to switch to (unknown while its history loads).
  const blank = loaded && state.items.length === 0 && state.turns.length === 0 && state.taken.length === 0
  const takenAt = takenLines(state.taken, state.log, entries)
  const takenLine = (at: number) => takenAt.get(at)?.map((group) => <TakenBack key={`taken-${group.key}`} messages={group.messages} />) ?? []
  const shown: View = blank ? 'chat' : view

  // `floating`: the second composer, the one Ask chat opens over a canvas.
  const composerFor = (floating: boolean) => (
        <Composer
          placeholder="Reply…"
          tucked={floating}
          quote={quote}
          extraActions={<HelpersButton />}
          modeControl={
          <>
            {session && !blank && outside === null && <ApprovalLevelChip sessionId={session.id} mode={session.approval_mode} />}
          </>
        }
          onSend={onSend}
          isLoading={!loaded || session === null || (chatBrain === undefined && defaultTool === undefined)}
          canAttach={outside === null}
          coding={outside === null ? { tools: codingMentions, run: runCoding, brain: { tool: brain, model: brainModel, inChat: answersInChat, onChange: setBrain } } : undefined}
          onStop={onStop}
          onCancelSend={cancelSend}
          isRunning={running}
          autoFocus
          commands={outside === null ? commands : NO_COMMANDS}
          dshCommands={dshCommands}
          appHandlers={appHandlers}
          onRunCommand={onRunCommand}
          settings={outside !== null ? {
            models: [],
            model: '',
            outside: { value: outside, harnesses: harnessList },
            effort: 'auto',
            hint: `This chat stays with ${brainName(outside, harnessList)}`,
          } : {
            models: modelOptions,
            model: settings.model,
            onModelChange: settings.setModel,
            effort: settings.effort,
            onEffortChange: settings.setEffort,
          }}
          status={failure && !failure.unavailable && !failure.limit ? { type: 'error', message: failure.message } : undefined}
        />
  )
  const composer = composerFor(false)
  const openInChat = () => {
    // The chat opens with the same thing beside it: `?app=` is what opens the panel.
    const shownApp = new URLSearchParams(window.location.search).get('app') ?? panelData.canvas?.filter((g) => g.kind !== 'app').at(-1)?.appId
    const beside = focusFile !== null ? `?file=${encodeURIComponent(focusFile)}` : shownApp ? `?app=${encodeURIComponent(shownApp)}` : ''
    window.history.replaceState(null, '', `/c/${encodeURIComponent(sessionId)}${beside}`)
    setFocused(false)
    setFocusFile(null)
  }
  const openFileCanvas = (path: string) => {
    setFocusFile(path)
    setComposerOpen(true)
    setFocused(true)
  }
  // The way back from "Open in chat": offered while the chat has something made for the canvas.
  const canvasMade = panelData.canvas?.filter((g) => g.kind !== 'app').at(-1)
  const openCanvas = () => {
    const app = canvasApp ?? canvasMade?.appId
    window.history.replaceState(null, '', `/c/${encodeURIComponent(sessionId)}?${app ? `app=${encodeURIComponent(app)}&` : ''}focus=canvas`)
    setComposerOpen(true)
    setFocused(true)
  }
  const last = state.items.at(-1)

  const chatLayout = (
          <ChatLayout
            xstyle={styles.chat}
            density={focused ? 'balanced' : 'spacious'}
            scrollButton={<StreamScrollButton />}
            composer={
              <VStack gap={2}>
              {/* Only beside a canvas: elsewhere the chat and the Stop button say it. */}
              {focused && state.status === 'in_progress' && <CanvasProgressCard label="Working…" live onStop={onStop} />}
              {composer}
              </VStack>
            }
          >
            <ReplacedApps.Provider value={replaced}>
            <SubagentItems.Provider value={subagentItems}>
              <SubagentActions.Provider value={split.bySubagent}>
              <ChatMessageList isStreaming={streaming}>
                <OpenApps sessionId={sessionId} canvas={panelData.canvas} place="before" startedAt={state.turns[0]?.created_at} />
                {entries.map((entry, entryIndex) => {
                  const team = teams.get(entryIndex)
                  const picture = team ? [<TeamPicture key={`team-${team.id}`} turn={team} agentName={agentName} waiting={waitingWork} />] : []
                  const changes = changesAt.get(entryIndex)
                  const turnFiles = changes ? deliverables.byTurn.get(changes.turnId) : undefined
                  const files = turnFiles ? <DeliveredFiles key={`files-${changes!.turnId}`} files={turnFiles} label="Files from this reply" /> : null
                  const changesCard = changes && sessionId && ready ? <ChangesCard key={`changes-${changes.turnId}`} shownPages={turnFiles?.map((f) => f.path) ?? []} sessionId={sessionId} turnId={changes.turnId} completed={changes.completed} isWorking={running || sent || (firstSend !== null && !turnEnded)} /> : null
                  const card = files || changesCard ? [files, changesCard].filter(Boolean) : null
                  const row = (view: MessageView, hasActions = false) => {
                    const retryText = retries.get(view.id)
                    return (
                      <Message
                        key={view.id}
                        view={view}
                        hasActions={hasActions}
                        highlighted={highlight === view.id}
                        answer={onAnswer}
                        onRetry={retryText !== undefined && !running ? () => void onSend(retryText).catch(() => {}) : undefined}
                        onContinue={view.id === lastItemId && !running && outside === null ? () => void onSend(CONTINUE_AFTER_RESTART).catch(() => {}) : undefined}
                        onSend={running ? undefined : (text) => void onSend(text).catch(() => {})}
                        rewind={rewindFor(view)}
                      />
                    )
                  }
                  if (entry.type === 'view') return [...takenLine(entryIndex), ...picture, row(entry.view, true), ...(card ?? [])]
                  const group = (
                    <TurnGroup
                      key={`group-${entry.id}`}
                      group={entry}
                      open={expanded.has(entry.id) !== showSteps || entry.views.some((v) => v.id === reveal || v.id === highlight)}
                      onOpenChange={(open) =>
                        setExpanded((cur) => {
                          const next = new Set(cur)
                          if (open !== showSteps) next.add(entry.id)
                          else next.delete(entry.id)
                          return next
                        })
                      }
                    >
                      {renderRows(entry.views, (view) => row(view))}
                    </TurnGroup>
                  )
                  return [...takenLine(entryIndex), ...picture, group, ...(card ?? [])]
                })}
                {takenLine(entries.length)}
                <OpenApps sessionId={sessionId} canvas={panelData.canvas} place="after" startedAt={state.turns[0]?.created_at} />
                <LearningNotices notices={state.learning} dismissed={dismissedLearning} onDismiss={(id) => setDismissedLearning((cur) => new Set(cur).add(id))} onReview={(agentId) => router.push(`/agents?agent=${encodeURIComponent(agentId)}#learning`)} />
                {liveApps}
                {state.writing && running && <WritingNow writing={state.writing} hasLine={hasLine} />}
                {!waiting && !state.writing && state.status === 'in_progress' && isQuiet(entries) && <Thinking label="Thinking…" />}
                {waiting && !(state.writing && running) && <Thinking label={waitingLabel(loading, state.status, firstSend, ready, sent)} />}
                {/* Delivered files whose turn is not in the list (an older backend without turn ids). */}
                <DeliveredFiles files={unplacedFiles} />
                <TurnRoom at={sends} />
              </ChatMessageList>
              </SubagentActions.Provider>
            </SubagentItems.Provider>
            </ReplacedApps.Provider>
          </ChatLayout>
  )

  if (focused) {
    return (
      <SignInHandoffContext.Provider value={signInHandoff}>
      <PreviewPanelProvider sessionId={session?.id ?? null}>
      <PanelConversationContext.Provider value={{ ...panel, isWorking: running || sent || (firstSend !== null && !turnEnded) }}>
      <SessionFilesContext.Provider value={session?.id ?? null}>
      <ChatProjectContext.Provider value={chatProject}>
      <VStack xstyle={styles.page}>
        <TopBar
          title={session ? <ChatTitleMenu sessionId={session.id} metadata={session.metadata} /> : undefined}
          end={
            <HStack gap={2} vAlign="center">
              <CanvasLayoutToggle layout={canvasLayout} onChange={setCanvasLayout} />
              <IconButton label="Close canvas" tooltip="Close canvas" variant="ghost" size="sm" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={openInChat} />
              <ConnectionPill connection={connection} />
            </HStack>
          }
        />
        {closedReason && <Banner status="warning" container="section" {...CLOSED_NOTICE[closedReason]} />}
        {failure?.limit && <UsageLimitBanner message={failure.message} />}
        {failure?.unavailable && <ErrorBanner message={failure.message} onRetry={() => failure.retry?.()} />}
        <CanvasFocus
          layout={canvasLayout}
          onLayoutChange={setCanvasLayout}
          chat={chatLayout}
          canvas={panelData.canvas ?? []}
          {...(focusFile !== null && session ? { file: <FileFocus key={focusFile} sessionId={session.id} path={focusFile} /> } : {})}
          wanted={canvasApp ?? null}
          running={running || sent || (firstSend !== null && !turnEnded)}
          needsYou={state.status === 'requires_action' && !waitingOnSubagentsOnly(state)}
          reply={last?.kind === 'assistant' ? last.text : last?.kind === 'notice' ? 'The reply stopped. Open in chat to see why.' : ''}
          onOpenInChat={() => setCanvasLayout('split')}
          onStop={onStop}
          composerOpen={composerOpen}
          onShowComposer={showComposer}
          onHideComposer={hideComposer}
        >
          {composerFor(true)}
        </CanvasFocus>
        <RenameDialog session={renaming} onClose={() => setRenaming(null)} />
      </VStack>
      </ChatProjectContext.Provider>
      </SessionFilesContext.Provider>
      </PanelConversationContext.Provider>
      </PreviewPanelProvider>
      </SignInHandoffContext.Provider>
    )
  }

  return (
    <SignInHandoffContext.Provider value={signInHandoff}>
    <PreviewPanelProvider sessionId={session?.id ?? null}>
    <PanelConversationContext.Provider value={panel}>
    <BrowserAutoOpen loaded={loaded && ready} run={state.subagents.find((r) => r.subagent.run_status === 'running' && r.subagent.used_browser === true)?.subagent.id} />
    {session && <CanvasAutoOpen key={session.id} />}
    <SessionFilesContext.Provider value={session?.id ?? null}>
      <ChatProjectContext.Provider value={chatProject}>
    <HStack gap={0} xstyle={styles.page}>
    <VStack xstyle={[styles.page, styles.column]}>
      <OpenLinkedFile />
      <ChatTopBar
        session={session}
        isBlank={blank}
        view={shown}
        onView={setView}
        onOpenCanvas={canvasMade !== undefined || canvasApp !== undefined ? openCanvas : undefined}
        connection={<ConnectionPill connection={connection} />}
        isAboutOpen={isAboutOpen}
        onAbout={setAboutOpen}
      />
      {closedReason && <Banner status="warning" container="section" {...CLOSED_NOTICE[closedReason]} />}
      {failure?.limit && <UsageLimitBanner message={failure.message} />}
      {failure?.unavailable && <ErrorBanner message={failure.message} onRetry={() => failure.retry?.()} />}
      <VStack xstyle={styles.views}>
        {/* A phone has the choice behind ⋯; the pill is its way back. */}
        {!blank && isPhone && shown === 'trajectory' && <ViewTabs views={VIEWS} value={view} onChange={setView} isFloating />}
        <VStack xstyle={[styles.chat, shown !== 'chat' && styles.inactive]} inert={shown !== 'chat'} data-testid="chat-pane">
          {chatLayout}
        </VStack>
        {!blank && (
          <VStack xstyle={[styles.chat, isPhone && styles.belowChips, shown !== 'trajectory' && styles.inactive]} inert={shown !== 'trajectory'} data-testid="trajectory-pane">
            <TrajectoryView trajectory={trajectory} agentName={agentName} waiting={waitingWork} selectedId={shown === 'trajectory' ? selected : null} onSelect={setSelected} onShowInChat={showInChat} />
          </VStack>
        )}
      </VStack>
      <RenameDialog session={renaming} onClose={() => setRenaming(null)} />
    </VStack>
    {session && !blank && <AboutPanel isOpen={isAboutOpen} onOpenChange={setAboutOpen}><ChatOverview sessionId={session.id} environment={session.environment} projectId={session.project_id} answeredBy={chatBrain != null ? brainLabel(chatBrain, harnessList) : agentName === 'Agent' ? undefined : agentName} /></AboutPanel>}
    {session && <PreviewPanel sessionId={session.id} idle={!running} onOpenCanvas={openFileCanvas} {...sandboxEnvironmentProp(session.environment)} />}
    </HStack>
    </ChatProjectContext.Provider>
      </SessionFilesContext.Provider>
    </PanelConversationContext.Provider>
    </PreviewPanelProvider>
    </SignInHandoffContext.Provider>
  )
}
