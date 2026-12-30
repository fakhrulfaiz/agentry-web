'use client'

/**
 * One bot chat. `compact` is the same chat without its header, panels and screen, for a narrow place such as the
 * Ask Agentry drawer.
 *
 * One room: the stored transcript with author attribution, the active bot's
 * live turn, and a composer that posts to the room (never to a private chat).
 * Approvals are answered on the acting bot's own session.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage } from '@astryxdesign/core/Chat'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { api, ApiError, isSignedOut, isUsageLimit } from '@/api/client'
import { ReplyActions } from '@/ui/shared/ReplyActions'
import { UsageLimitBanner } from '@/ui/shared/UsageLimitBanner'
import type { Bot, BotReplay, OAIAgentSession, OAIApprovalAction, OAISubagent, RoomPage, RoomScreen, RewindChoice } from '@/api/types'
import type { UserFile } from '@/chat/attachments'
import { brainOf, isOutside, type Brain } from '@/coding/brain'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ArrowUpCircleIcon, PlayCircleIcon } from '@heroicons/react/24/outline'
import { clockText } from '@/preview/replay'
import { matchReplays } from './replay-match'
import { EMPTY_PANEL, PanelConversationContext, type PanelConversation } from '@/chat/panel-data'
import { ActionRecordLine } from '@/ui/chat/ActionRecordLine'
import type { MessageView } from '@/chat/reducer'
import { usePanelData } from '@/chat/use-panel-data'
import { miniAppFromLine, replacedAppLines } from '@/chat/mini-app'
import { PreviewPanelProvider } from '@/preview/store'
import { sandboxEnvironmentId } from '@/ui/chat/environment-chip'
import { SessionFilesContext } from '@/ui/chat/session-files'
import { buildTrajectory } from '@/ui/trajectory/build-trajectory'
import { TeamPicture } from '@/ui/chat/TeamPicture'
import { BrowserAutoOpen } from '@/ui/preview/BrowserView'
import { PreviewPanel } from '@/ui/preview/PreviewPanel'
import { goToLogin, useConversation, type ActionAnswer } from '@/chat/use-conversation'
import { AppCard, ReplacedApps } from '@/ui/chat/AppCard'
import { PublishCard } from '@/ui/chat/PublishCard'
import { DeliveredFiles } from '@/ui/chat/SessionArtifacts'
import type { Artifact } from '@/api/types'
import { artifactUrl } from '@/artifacts/kind'
import { publishResult } from '@/chat/publish-site'
import { filesFromLine } from '@/chat/room-files'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { SignInHandoffContext } from '@/ui/chat/sign-in-handoff'
import { screenControlRequest } from '@/ui/shared/screen-control-request'
import { BrainWorking, CodingRunEntry, isBrainRun } from '@/ui/chat/CodingRunLine'
import { useCodingMentions } from '@/ui/chat/use-coding-mentions'
import { useSkillCommands, useSkillsLoader } from '@/skills/skills-store'
import { botPanel, type OpenReplay } from './panel-store'
import { Composer } from '@/ui/chat/Composer'
import { Markdown } from '@/ui/chat/Markdown'
import { MessageFiles } from '@/ui/chat/MessageFiles'
import { TakenBack } from '@/ui/chat/TakenBack'
import { UserMessage, type Rewinding } from '@/ui/chat/UserMessage'
import { QuestionCard, isApprovalQuestion, typedAnswer } from '@/ui/chat/QuestionCard'
import { ToNewest } from '@/ui/chat/StreamScrollButton'
import { Thinking } from '@/ui/chat/Thinking'
import { TurnRoom } from '@/ui/chat/TurnRoom'
import { WritingNow } from '@/ui/chat/WritingNow'
import { activityWords } from '@/chat/activity-words'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { FormDialog } from '@/ui/shared/FormDialog'
import { BotDock } from './BotDock'
import { announceBotRosterChanged } from './bot-roster-events'
import { InPhoneBar } from '@/ui/shell/PhoneBar'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { RoomHeader } from './RoomHeader'
import { chatHref } from './room-navigation'
import { StarterCard } from './StarterCard'
import { ScreenCard } from './ScreenCard'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { mentionTrigger } from './bot-mention'
import { activeBot, initialRoomState, roomReducer, selectLines, type RoomState } from './room-reducer'
import { dividerLabel, needsDivider } from './room-time'
import { approvalPrompt, approvalsIn, roomStatus } from './room-status'

/** Subscribes to only the current responder's session and folds its live items into the transcript. */
/** The bot's open question and how to answer it, while one waits. */
type OpenQuestion = { action: OAIApprovalAction; answer: (actionId: string, a: ActionAnswer) => Promise<void> }

const NO_SKILLS: never[] = []

function LiveTurn({ sessionId, botId, agentName, onLive, onPanel, onActive, onQuestion, onTakeControl }: {
  sessionId: string
  botId: string
  agentName: string
  onLive: (sessionId: string, botId: string, views: readonly MessageView[]) => void
  /** `loaded`: the history is in, so a browser call after it is a new one. */
  onPanel: (panel: PanelConversation, loaded: boolean) => void
  /** True once the stream reports the turn (or its approval card), so the generic waiting row can go. */
  onActive: (active: boolean) => void
  /** The question card now waiting, if any: a line typed meanwhile answers it. */
  onQuestion: (question: OpenQuestion | null) => void
  /** A sign-in card's Take control. */
  onTakeControl: () => void
}) {
  const { state, answer, loaded, ready } = useConversation(sessionId)
  const actions = state.items.filter((view): view is Extract<MessageView, { kind: 'action' }> & { action: OAIApprovalAction } =>
    view.kind === 'action' && view.action.type === 'approval',
  )
  // The one stream subscription of this page also feeds the workspace panel.
  const { panel } = usePanelData(agentName, state, answer)
  useEffect(() => onPanel(panel, loaded && ready), [panel, loaded, ready, onPanel])
  useEffect(() => onLive(sessionId, botId, state.items), [sessionId, botId, state.items, onLive])
  const active = state.status === 'in_progress' || state.status === 'requires_action'
  useEffect(() => onActive(active), [active, onActive])
  // A typed line answers a plain question only: an approval waits for its buttons.
  const question = actions.some((view) => isApprovalQuestion(view.action)) ? undefined : actions.find((view) => view.action.kind === 'user_question')?.action
  useEffect(() => { onQuestion(question === undefined ? null : { action: question, answer }) }, [question, answer, onQuestion])
  useEffect(() => () => onQuestion(null), [onQuestion])
  return (
    <SignInHandoffContext.Provider value={onTakeControl}>
      {actions.map((view) => view.action.kind === 'user_question'
        ? <QuestionCard key={view.id} action={view.action} answer={answer} />
        : <ApprovalCard key={view.id} action={view.action} answer={answer} ownerName={agentName} />)}
      {state.status === 'in_progress' && actions.length === 0 && (
        state.writing ? <WritingNow writing={state.writing} /> : <Thinking label={activityWords(state.items[state.items.length - 1])} />
      )}
    </SignInHandoffContext.Provider>
  )
}

type RoomLine = ReturnType<typeof selectLines>[number]

const styles = stylex.create({
  // LayoutContent is not a flex column, so the page needs its own height for the composer to dock.
  page: { blockSize: '100%', minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
  // The room (header and chat) beside the workspace panel; the room takes what the panel leaves.
  room: { blockSize: '100%', minBlockSize: 0, inlineSize: '100%', minInlineSize: 0 },
  roomMain: { flexGrow: 1, flexShrink: 1, minInlineSize: 0 },
  column: { flexGrow: 1, blockSize: '100%', minBlockSize: 0, minInlineSize: 0 },
  // ChatLayout needs an explicit bounded box to scroll its transcript and dock the composer.
  chat: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
})

/** A line is a bubble unless it is a notice or a stored approval card. Queued words are still your words. */
function isBubble(line: RoomLine): boolean {
  return line.role !== 'activity' && line.role !== 'approval' && line.role !== 'app' && line.role !== 'files' && line.role !== 'site'
}

function authorKey(line: RoomLine): string {
  return 'bot_id' in line.author ? `bot:${line.author.bot_id}` : 'you'
}

/** Corner grouping for consecutive bubbles from the same speaker; a divider starts a fresh run. */
function bubbleGroup(lines: readonly RoomLine[], index: number, dividerBefore: readonly boolean[]): 'first' | 'middle' | 'last' {
  const line = lines[index]!
  let previous: RoomLine | undefined
  for (let i = index - 1; i >= 0; i--) {
    if (dividerBefore[i] === true) break
    if (isBubble(lines[i]!)) { previous = lines[i]!; break }
  }
  if (previous === undefined || authorKey(previous) !== authorKey(line)) return 'first'
  let next: RoomLine | undefined
  for (let i = index + 1; i < lines.length; i++) {
    if (dividerBefore[i] === true) break
    if (isBubble(lines[i]!)) { next = lines[i]!; break }
  }
  return next !== undefined && authorKey(next) === authorKey(line) ? 'middle' : 'last'
}

/** A sign-in card's Take control: open the Watch panel and take control as soon as its screen shows. */
/** All the bot said in a row, on the last bubble of it: what Copy and Read aloud there take. */
function replyEndingAt(lines: readonly RoomLine[], index: number, dividerBefore: readonly boolean[]): string | undefined {
  const line = lines[index]!
  const said = (other: RoomLine) => isBubble(other) && other.steps === undefined && other.text !== ''
  if (!('bot_id' in line.author) || !said(line)) return undefined
  for (let i = index + 1; i < lines.length && dividerBefore[i] !== true; i++) {
    if (isBubble(lines[i]!) && authorKey(lines[i]!) !== authorKey(line)) break
    if (said(lines[i]!)) return undefined
  }
  const texts = [line.text]
  for (let i = index; i > 0 && dividerBefore[i] !== true; i--) {
    const before = lines[i - 1]!
    if (isBubble(before) && authorKey(before) !== authorKey(line)) break
    if (said(before)) texts.unshift(before.text)
  }
  return texts.join('\n\n')
}

const openWatchWithControl = () => { botPanel.open('watch'); screenControlRequest.ask() }

function TranscriptLine({ line, group, reply, replay, botName, panelSessionId, queuedNote, onSendNow, onSend, rewind }: {
  line: RoomLine
  /** All the bot said up to here, when this line ends it. */
  reply?: string | undefined
  group: 'first' | 'middle' | 'last'
  /** The recording of the turn this reply ends, if it has one. */
  replay?: OpenReplay | undefined
  botName?: string | undefined
  /** The chat the workspace panel shows. */
  panelSessionId: string | null
  /** What a queued line is waiting for. */
  queuedNote?: string | undefined
  /** Gives a queued line to the running turn. */
  onSendNow?: (() => Promise<void>) | undefined
  /** Sends a line of yours again (Retry, Edit); absent while the bot works. */
  onSend?: ((text: string) => void) | undefined
  /** Going back to before this line. */
  rewind?: Rewinding | undefined
}) {
  // A chat is just you and one bot: names and avatars on every line are noise.
  const fromBot = 'bot_id' in line.author

  if (line.role === 'app') {
    const app = miniAppFromLine(line.text)
    if (app !== null) {
      return (
        <ChatMessage sender="assistant">
          <ChatMessageBubble variant="ghost" width="100%"><AppCard viewId={line.id} app={app} /></ChatMessageBubble>
        </ChatMessage>
      )
    }
    return null
  }
  if (line.role === 'files') {
    if (line.session_id === null) return null
    // The panel shows one chat's files; a file from an earlier one opens on its own.
    const elsewhere = line.session_id === panelSessionId ? undefined : (file: Artifact) => { window.open(artifactUrl(file), '_blank', 'noopener') }
    return (
      <ChatMessage sender="assistant">
        <ChatMessageBubble variant="ghost" width="100%">
          <DeliveredFiles files={filesFromLine(line.text, line.session_id)} label="Files from the bot" onOpen={elsewhere} />
        </ChatMessageBubble>
      </ChatMessage>
    )
  }
  if (line.role === 'site') {
    const site = publishResult(line.text)
    if (site === null) return null
    return (
      <ChatMessage sender="assistant">
        <ChatMessageBubble variant="ghost" width="100%"><PublishCard site={site} /></ChatMessageBubble>
      </ChatMessage>
    )
  }
  // The steps between two things the bot said, one line until opened.
  if (line.steps !== undefined) {
    if (line.steps.length === 1) return <Text type="supporting" maxLines={1}>{line.text}</Text>
    return (
      <Collapsible chevronPosition="start" defaultIsOpen={false} trigger={<Text type="supporting">{line.text}</Text>}>
        <VStack gap={1}>
          {line.steps.map((step, index) => <Text key={index} type="supporting" maxLines={1}>{step}</Text>)}
        </VStack>
      </Collapsible>
    )
  }
  if (line.role === 'activity' || line.role === 'approval') {
    return (
      <ChatSystemMessage>
        {line.role !== 'approval' ? line.text
          : <ActionRecordLine prompt={line.action === undefined ? approvalPrompt(line.text) : line.text} action={line.action} />}
      </ChatSystemMessage>
    )
  }
  const files = line.files?.map((file) => ({ id: file.id, name: file.name, bytes: file.bytes, mediaType: file.media_type }))
  if (!fromBot && line.queued !== true) {
    return (
      <UserMessage
        view={{ kind: 'user', id: line.id, text: line.text, ...(files === undefined ? {} : { files }) }}
        group={group}
        onSend={onSend}
        rewind={rewind}
        body={
          <>
            {files !== undefined && <MessageFiles files={files} />}
            {line.text !== '' && <Markdown text={line.text} />}
          </>
        }
      />
    )
  }
  return (
    <ChatMessage
      sender={fromBot ? 'assistant' : 'user'}
    >
      <ChatMessageBubble
        group={group}
        {...(reply === undefined ? {} : { metadata: <ReplyActions text={reply} /> })}
        {...(line.queued !== true ? {} : {
          metadata: onSendNow === undefined ? queuedNote ?? 'Queued' : (
            <HStack gap={1} vAlign="center" hAlign="end">
              <Text type="supporting">{queuedNote ?? 'Queued'}</Text>
              <IconButton label="Send now" tooltip="Send now" size="sm" variant="ghost" icon={<Icon icon={ArrowUpCircleIcon} size="sm" />} clickAction={onSendNow} />
            </HStack>
          ),
        })}
      >
        {files !== undefined && <MessageFiles files={files} />}
        {line.text !== '' && <Markdown text={line.text} />}
        {replay !== undefined && (
          <Button label={`Watch what ${botName ?? 'it'} did (${clockText(replay.replay.duration_seconds)})`} size="sm" variant="ghost" icon={<PlayCircleIcon />} onClick={() => botPanel.openReplay(replay)} />
        )}
      </ChatMessageBubble>
    </ChatMessage>
  )
}

export function BotRoom({ roomId, compact = false, page, composerTop }: {
  roomId: string
  compact?: boolean
  /** Read at each send: the page the line is sent from. */
  page?: (() => RoomPage | undefined) | undefined
  /** Shown right above the composer. */
  composerTop?: ReactNode
}) {
  const router = useRouter()
  const [state, dispatch] = useReducer(roomReducer, undefined, initialRoomState)
  // Tool steps are hidden unless the person asks to see them (remembered in this browser).
  const [steps, setSteps] = useStoredChoice('bot-chat-steps', 'hidden', ['hidden', 'shown'] as const)
  const showSteps = steps === 'shown'
  const isPhone = useIsPhone()
  const [confirmStop, setConfirmStop] = useState(false)
  const [limitMessage, setLimitMessage] = useState<string | null>(null)
  const [starterClosed, setStarterClosed] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  // A just-sent line is waiting for the bot to visibly start; the stream, a stored
  // reply, an error or Stop ends it. It survives a reload so the wait never looks stuck.
  const [awaitingResponse, setAwaitingResponse] = useState(false)
  const awaitingSince = useRef<string | null>(null)
  const awaitingStartedAt = useRef<number | null>(null)
  const loading = useRef(false)
  const currentSession = useRef<string | null>(null)
  const [model, setModel] = useState<string | undefined>(undefined)
  // Which external agent the open session runs on; it stays there when the bot moves. Undefined without a session.
  const [chatBrain, setChatBrain] = useState<Brain | null | undefined>(undefined)
  const readSessionAgent = useCallback((agent: OAIAgentSession['agent'] | undefined) => {
    const own = agent === undefined ? undefined : brainOf(agent) ?? null
    setChatBrain(own === undefined ? undefined : isOutside(own) ? own : null)
    setModel(isOutside(own) ? undefined : agent?.model ?? undefined)
  }, [])
  const [environmentId, setEnvironmentId] = useState<string | undefined>(undefined)
  const [panel, setPanel] = useState<PanelConversation>(EMPTY_PANEL)
  // The session whose history is in `panel`: only what it does from then on opens its browser.
  const [panelOf, setPanelOf] = useState<string | null>(null)
  const onPanel = useCallback((next: PanelConversation, loaded: boolean) => { setPanel(next); setPanelOf(loaded ? sessionId : null) }, [sessionId])
  const [replays, setReplays] = useState<BotReplay[]>([])
  /** The bot the API named in the last send, until a reload changes it. */
  const addressed = useRef<string | null>(null)
  /** A needs-you link names the session that owns the approval, not necessarily the active bot's. */
  const askedSession = useSearchParams().get('session')
  // The page around a compact chat may use that name for something else.
  const linkedSession = compact ? null : askedSession

  const selectSession = useCallback((next: string | null) => {
    if (currentSession.current !== next) {
      currentSession.current = next
      dispatch({ type: 'clear-live' })
    }
    setSessionId(next)
  }, [])

  const settleAwaiting = useCallback(() => {
    awaitingSince.current = null
    awaitingStartedAt.current = null
    setAwaitingResponse(false)
  }, [])

  const runningRef = useRef(false)
  const load = useCallback(async () => {
    if (loading.current) return
    loading.current = true
    try {
      const [room, messages, bots] = await Promise.all([api.getRoom(roomId), api.listRoomMessages(roomId), api.listBots()])
      dispatch({ type: 'loaded', room, messages: messages.data, bots: bots.data })
      // A stored bot line newer than the sent one means the turn has run; the
      // live stream may not be mounted yet (a brand-new chat), so this is the fallback.
      const since = awaitingSince.current
      if (since !== null) {
        const answered = messages.data.some((line) => line.role !== 'user' && line.created_at >= since)
        if (answered) settleAwaiting()
        // A failed turn (e.g. insufficient balance) can leave the room idle with no bot reply; stop the wait.
        // A bot whose brain is an agent works in a run, with the room itself idle.
        else if (room.busy !== true && !runningRef.current && awaitingStartedAt.current !== null && Date.now() - awaitingStartedAt.current > 8_000) {
          settleAwaiting()
          if (compact) dispatch({ type: 'error', message: 'No answer came. Open the full chat to see why.' })
          else botPanel.open('inbox')
        }
      }
      if (linkedSession !== null) {
        const linked = messages.data.find((line) => line.session_id === linkedSession && 'bot_id' in line.author)
        const linkedBotId = linked !== undefined && 'bot_id' in linked.author ? linked.author.bot_id : undefined
        addressed.current = linkedBotId ?? null
        selectSession(linkedSession)
        try {
          const session = await api.getSession(linkedSession)
          readSessionAgent(session.agent)
          setEnvironmentId(sandboxEnvironmentId(session.environment))
        } catch {
          // The transcript and the live stream still work without these details.
        }
        return
      }
      const botId = addressed.current ?? room.member_bot_ids[0] ?? null
      if (botId !== null) {
        try {
          const sessions = await api.listSessions({ metadata: { room_id: roomId, bot_id: botId }, limit: 20 })
          // The chat session made for where the bot works now; routine runs have sessions of their own.
          const wanted = bots.data.find((bot) => bot.id === botId)?.environment_id ?? ''
          const chats = sessions.data.filter((session) => session.metadata?.schedule !== 'true')
          // A bot with no computer of its own on record works where the server puts it (in the desktop app, this computer): its newest chat session then.
          const current = chats.find((session) => (session.metadata?.bot_environment_id ?? '') === wanted) ?? (wanted === '' ? chats[0] : undefined)
          // A question or approval still waiting lives in its own session (the bot may have moved computers since):
          // open that one so its card is in the chat, where you answer it.
          const asked = approvalsIn(messages.data).at(-1)
          const waiting = asked !== undefined && asked.sessionId !== current?.id
            ? await api.getSession(asked.sessionId).then((one) => (one.required_actions.some((a) => a.type === 'approval' && a.id === asked.actionId) ? one : undefined), () => undefined)
            : undefined
          const shown = waiting ?? current
          selectSession(shown?.id ?? null)
          readSessionAgent(shown?.agent)
          setEnvironmentId(sandboxEnvironmentId(shown?.environment))
        } catch {
          // The transcript still works without a live stream.
          selectSession(null)
        }
      } else selectSession(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not load this chat.' })
    } finally {
      loading.current = false
    }
  }, [roomId, linkedSession, selectSession, settleAwaiting, readSessionAgent, compact])
  useEffect(() => {
    void load()
  }, [load])
  // The API has no room event stream yet; refresh while a turn owns the room.
  useEffect(() => {
    if (state.room?.busy !== true) return
    const timer = window.setInterval(() => void load(), 2_000)
    return () => window.clearInterval(timer)
  }, [state.room?.busy, load])
  // A just-sent line can land before the room reports busy; check quickly until the turn starts.
  useEffect(() => {
    if (state.room?.busy === true || !awaitingResponse) return
    const timer = window.setInterval(() => void load(), 1_000)
    return () => window.clearInterval(timer)
  }, [state.room?.busy, awaitingResponse, load])
  // A scheduled result is posted by an idle session, so it does not set `busy`; check more slowly for it.
  useEffect(() => {
    if (state.room?.busy !== false || awaitingResponse) return
    const timer = window.setInterval(() => void load(), 10_000)
    return () => window.clearInterval(timer)
  }, [state.room?.busy, awaitingResponse, load])

  const onLive = useCallback((sessionId: string, botId: string, views: readonly MessageView[]) => {
    dispatch({ type: 'live', sessionId, botId, views })
  }, [])

  // The stream (not the poll) saw the turn start; its own thinking row takes over.
  const onTurnActive = useCallback((active: boolean) => {
    if (active) settleAwaiting()
  }, [settleAwaiting])

  // A line typed while the bot waits on its own question answers it, as a tap would (a line naming
  // someone with @ is a new request, never an answer).
  const openQuestion = useRef<OpenQuestion | null>(null)
  /** The screen picked beside the chat; it goes with the next message. */
  const screenNow = useRef<RoomScreen | undefined>(undefined)
  const onScreen = useCallback((next: RoomScreen | undefined) => { screenNow.current = next }, [])
  const onQuestion = useCallback((question: OpenQuestion | null) => { openQuestion.current = question }, [])

  /** Grows with every message of the person: the chat goes to its end then, wherever it was scrolled. */
  const [sentCount, setSentCount] = useState(0)
  const send = async (text: string, files?: UserFile[], rewind?: RewindChoice & { message_id: string }) => {
    setLimitMessage(null)
    const question = openQuestion.current
    if (question !== null && rewind === undefined && files === undefined && !text.trimStart().startsWith('@')) {
      // A second line sent before the card goes is a new message, not a second answer.
      openQuestion.current = null
      try {
        await question.answer(question.action.id, typedAnswer(question.action, text))
        await load()
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not send your answer.' })
      }
      return
    }
    setSentCount((count) => count + 1)
    try {
      const result = await api.sendRoomMessage(roomId, text, { files, page: page?.(), screen: screenNow.current, rewind })
      announceBotRosterChanged()
      dispatch({ type: 'message', message: result.message, queued: result.queued })
      if (result.ambiguous) {
        settleAwaiting()
        dispatch({ type: 'error', message: 'More than one bot matched that name. Use a full @handle.' })
        return
      }
      if (result.responders.length > 0) addressed.current = result.responders[0] ?? null
      // A line that will run its own turn gets a waiting row at once; a queued line
      // keeps the existing one until the current turn answers.
      if (!result.queued) {
        awaitingSince.current = result.message.created_at
        awaitingStartedAt.current = Date.now()
        setAwaitingResponse(true)
      }
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      settleAwaiting()
      // A refused rewind is said where the line is edited.
      if (rewind !== undefined) throw err
      if (isUsageLimit(err)) setLimitMessage((err as ApiError).message)
      else dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not send that line.' })
      // The composer gives the files back, so they need not be picked again.
      if (files !== undefined) throw err
    }
  }

  const stop = async () => {
    setConfirmStop(false)
    settleAwaiting()
    try {
      await api.stopRoom(roomId)
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not stop this turn.' })
    }
  }

  const sendNow = async (messageId: string) => {
    try {
      const { sent } = await api.sendRoomMessageNow(roomId, messageId)
      await load()
      if (!sent) dispatch({ type: 'error', message: 'This message could not go in now. It runs when this turn ends.' })
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not send this message now.' })
    }
  }

  const responder = activeBot(state)
  const streamBot = state.bots.find((bot) => bot.id === addressed.current) ?? responder
  // While its card is up, the stored question would only repeat it.
  const lines = selectLines(state, { showSteps }).filter((line) => {
    if (line.role !== 'approval') return true
    const [asked] = approvalsIn([line])
    return asked === undefined || !state.approvals.includes(asked.actionId)
  })
  // The API's live lines have no timestamp; only stored lines anchor a divider.
  const dividerBefore: boolean[] = []
  let previousDatedLine: RoomLine | undefined
  for (const line of lines) {
    dividerBefore.push(needsDivider(previousDatedLine?.created_at, line.created_at))
    if (line.created_at) previousDatedLine = line
  }
  const replacedLines = replacedAppLines(lines)
  const replayByLine = useMemo(() => matchReplays(lines, replays), [lines, replays])
  const dmBot = state.bots.find((bot) => bot.id === state.room?.member_bot_ids[0])
  const botBrain = dmBot === undefined ? null : brainOf(dmBot) ?? null
  const isOutsideChat = isOutside(chatBrain ?? undefined) || isOutside(botBrain ?? undefined)
  const ownBrain = isOutsideChat || botBrain === null || isOutside(botBrain) ? null : botBrain.tool
  useSkillsLoader(sessionId ?? undefined)
  const sessionSkills = useSkillCommands(sessionId ?? undefined)
  const skills = sessionId === null || isOutsideChat ? NO_SKILLS : sessionSkills
  // The recordings of this bot's turns; read again when a turn ends so a fresh one shows at once.
  const dmBotId = dmBot?.id
  const roomBusy = state.room?.busy === true
  useEffect(() => {
    if (dmBotId === undefined || roomBusy) return
    let live = true
    api.listBotReplays(dmBotId).then((list) => { if (live) setReplays(list.data) }, () => { if (live) setReplays([]) })
    return () => { live = false }
  }, [dmBotId, roomBusy])
  // Coding runs of this chat: the card while one runs, one line above the bot's reply afterwards (kept after a reload).
  const [runs, setRuns] = useState<OAISubagent[]>([])
  const linesCount = state.lines.length
  const anyRunning = runs.some((r) => r.run_status === 'running')
  runningRef.current = anyRunning
  useEffect(() => {
    if (sessionId === null) { setRuns([]); return }
    let live = true
    const read = () => api.subagents(sessionId).then((list) => { if (live) setRuns(list.filter((r) => r.provider !== undefined)) }, () => undefined)
    void read()
    const timer = anyRunning ? window.setInterval(() => void read(), 3_000) : undefined
    return () => { live = false; if (timer !== undefined) window.clearInterval(timer) }
  }, [sessionId, roomBusy, linesCount, anyRunning])
  // The bot answers while a run goes on, and its result arrives as a new line: look for it sooner than the idle check.
  useEffect(() => {
    if (!anyRunning || state.room?.busy !== false) return
    const timer = window.setInterval(() => void load(), 3_000)
    return () => window.clearInterval(timer)
  }, [anyRunning, state.room?.busy, load])
  const codingMentions = useCodingMentions({
    sandbox: environmentId !== undefined,
    ...(environmentId === undefined ? {} : { environmentId }),
    runs: runs.map((r) => ({ provider: r.provider ?? '', running: r.run_status === 'running', failure: r.failure ?? null })),
    enabled: dmBot !== undefined,
  })
  const mention = useMemo(() => (dmBot === undefined ? null : mentionTrigger(state.bots, dmBot)), [state.bots, dmBot])
  // A finished run goes right above the first reply written after it ended; a running one waits at the end.
  // What the bot's own brain runs is its reply: only work handed to another agent is named. One that failed keeps its card, for the way on.
  const said = new Set(lines.flatMap((l) => ('bot_id' in l.author ? [] : [l.text.trim()])))
  const brainRuns = runs.filter((run) => isBrainRun(run, said))
  const thinking = brainRuns.find((run) => run.run_status === 'running')
  const runsBefore = new Map<number, OAISubagent[]>()
  const runsAtEnd: OAISubagent[] = []
  for (const run of runs.filter((run) => !brainRuns.includes(run) || run.run_status === 'failed').sort((a, b) => a.created_at - b.created_at)) {
    const ended = run.closed_at
    const at = ended === undefined || run.run_status === 'running' ? -1 : lines.findIndex((l) => 'bot_id' in l.author && l.role !== 'activity' && l.created_at !== '' && Date.parse(l.created_at) / 1000 >= ended - 1)
    if (at === -1) runsAtEnd.push(run)
    else runsBefore.set(at, [...(runsBefore.get(at) ?? []), run])
  }
  // A turn with several helpers shows them as in any chat, above the first line the bot wrote in it.
  const history = panel.history
  const teams = useMemo(() => (history === undefined || history.subagents.length < 2 || sessionId === null ? [] : buildTrajectory(history.turns, history.log, history.subagents).turns.filter((turn) => new Set(turn.records.flatMap((r) => (r.subagentId === undefined ? [] : [r.subagentId]))).size > 1)), [history, sessionId])
  const teamsBefore = new Map<number, typeof teams>()
  const teamsAtEnd: typeof teams = []
  for (const turn of teams) {
    const at = lines.findIndex((l) => 'bot_id' in l.author && l.created_at !== '' && Date.parse(l.created_at) / 1000 >= turn.startedAt - 1)
    if (at === -1) teamsAtEnd.push(turn)
    else teamsBefore.set(at, [...(teamsBefore.get(at) ?? []), turn])
  }
  const teamPicture = (turn: (typeof teams)[number]) => <TeamPicture key={`team:${turn.id}`} turn={turn} agentName={dmBot?.name ?? 'Bot'} waiting={new Set(panel.actions.keys())} />
  const greeting = lines.length === 0 ? dmBot?.greeting ?? undefined : undefined
  // Only a bot made from nothing needs to be told its job, and only until the user has said something.
  // The starting points set the bot up with Agentry's tools; one that runs on your own agent has none of them.
  const isNewBot = dmBot !== undefined && !isOutside(brainOf(dmBot)) && dmBot.source_agent_id === null && !lines.some((line) => line.role === 'user')
  const queuedCount = lines.filter((line) => line.queued === true).length
  const status = roomStatus({
    busy: state.room?.busy === true,
    queued: queuedCount,
    // Only a live action on the open session still needs the owner.
    needsYou: approvalsIn(selectLines(state)).some((approval) => state.approvals.includes(approval.actionId)),
    activePresence: responder?.presence ?? 'available',
  })

  const isWorking = state.room?.busy === true || awaitingResponse
  const resend = isWorking ? undefined : (text: string) => void send(text)
  const rewindFor = (line: RoomLine): Rewinding | undefined =>
    line.role !== 'user' || 'bot_id' in line.author ? undefined : {
      preview: () => api.roomRewindPreview(roomId, line.id),
      send: (text, choice) => send(text, undefined, { ...choice, message_id: line.id }),
    }
  // Each folded line of taken-back messages goes before the first line written after them.
  const takenBefore = new Map<number, ReactNode[]>()
  for (const stretch of state.taken) {
    const last = stretch.items.at(-1)!
    const next = lines.findIndex((line) => line.created_at !== '' && line.created_at > last.created_at)
    const at = next === -1 ? lines.length : next
    const messages = stretch.items.flatMap((line) => (line.role === 'user' || line.role === 'assistant') && line.text !== '' ? [{ id: line.id, role: line.role, text: line.text }] : [])
    takenBefore.set(at, [...(takenBefore.get(at) ?? []), <TakenBack key={`taken:${stretch.items[0]!.id}`} messages={messages} />])
  }

  const takeControl = compact
    ? () => { if (dmBot !== undefined) { openWatchWithControl(); router.push(chatHref(dmBot.id, undefined, roomId)) } }
    : openWatchWithControl

  const column = (
    <VStack gap={2} xstyle={styles.column}>
      {limitMessage !== null && <UsageLimitBanner message={limitMessage} />}
      {state.error !== null && <Banner status="error" title={state.error} />}
      <ChatLayout
        xstyle={styles.chat}
        density={compact ? 'balanced' : 'spacious'}
        composer={
          <VStack gap={2}>
            {compact ? composerTop : <ScreenCard bot={dmBot} isBusy={state.room?.busy === true} />}
            <Composer
              onSend={send}
              isRunning={state.room?.busy === true}
              density="compact"
              slim
              canAttach={!isOutsideChat}
              {...(compact ? { autoFocus: true, onStop: () => void stop() } : isPhone ? { onStop: () => setConfirmStop(true) } : {})}
              placeholder={dmBot !== undefined ? `Message ${dmBot.name}` : 'Message your bot…'}
              commands={skills}
              brainTool={ownBrain}
              coding={{ tools: codingMentions, botHandles: state.bots.map((bot) => bot.handle), lead: mention }}
            />
          </VStack>
        }
      >
        <ToNewest at={sentCount} />
        <ReplacedApps.Provider value={replacedLines}>
        <ChatMessageList align="bottom" gap={2}>
          {lines.flatMap((line, index) => {
            if (line.queued === true) return []
            const entries: ReactNode[] = []
            entries.push(...(takenBefore.get(index) ?? []))
            for (const turn of teamsBefore.get(index) ?? []) entries.push(teamPicture(turn))
            for (const run of runsBefore.get(index) ?? []) entries.push(<CodingRunEntry key={`run:${run.id}`} sessionId={sessionId ?? ''} run={run} />)
            if (dividerBefore[index] === true) {
              entries.push(
                <ChatSystemMessage key={`divider:${line.id}`} variant="divider">
                  {dividerLabel(line.created_at, new Date())}
                </ChatSystemMessage>,
              )
            }
            entries.push(
              <TranscriptLine
                key={line.id}
                line={line}
                group={bubbleGroup(lines, index, dividerBefore)}
                reply={replyEndingAt(lines, index, dividerBefore)}
                botName={dmBot?.name}
                panelSessionId={compact ? null : sessionId}
                replay={!compact && replayByLine.has(line.id) && dmBot !== undefined ? { botId: dmBot.id, botName: dmBot.name, replay: replayByLine.get(line.id)! } : undefined}
                onSend={resend}
                rewind={rewindFor(line)}
              />,
            )
            return entries
          })}
          {takenBefore.get(lines.length)}
          {greeting !== undefined && (
            <ChatMessage sender="assistant">
              <ChatMessageBubble><Markdown text={greeting} /></ChatMessageBubble>
            </ChatMessage>
          )}
          {isNewBot && !compact && !starterClosed && (
            <StarterCard name={dmBot.name} onPick={(text) => { setStarterClosed(true); void send(text) }} onDismiss={() => setStarterClosed(true)} />
          )}
          {teamsAtEnd.map(teamPicture)}
          {sessionId !== null && streamBot !== undefined && (
            <LiveTurn key={sessionId} sessionId={sessionId} botId={streamBot.id} agentName={streamBot.name} onLive={onLive} onPanel={onPanel} onActive={onTurnActive} onQuestion={onQuestion} onTakeControl={takeControl} />
          )}
          {thinking !== undefined && sessionId !== null && <BrainWorking key={thinking.id} sessionId={sessionId} run={thinking} />}
          {awaitingResponse && thinking === undefined && (
            <Thinking label="Thinking…" />
          )}
          {/* A running coding run stays last, just above the composer; newer lines are added above it. */}
          {sessionId !== null && runsAtEnd.map((run) => <CodingRunEntry key={`run:${run.id}`} sessionId={sessionId} run={run} />)}
          {/* Your lines waiting for the bot sit below what it is doing now. */}
          {lines.flatMap((line, index) => line.queued !== true ? [] : [
            <TranscriptLine
              key={line.id}
              line={line}
              group={bubbleGroup(lines, index, dividerBefore)}
              panelSessionId={compact ? null : sessionId}
              onSendNow={state.approvals.length > 0 ? undefined : () => sendNow(line.id)}
              queuedNote={state.approvals.length > 0 ? 'Queued · runs after you answer the card above' : 'Queued · runs when this turn ends'}
            />,
          ])}
          {!compact && <TurnRoom at={sentCount} />}
        </ChatMessageList>
        </ReplacedApps.Provider>
      </ChatLayout>
      <FormDialog
        isOpen={confirmStop}
        onClose={() => setConfirmStop(false)}
        title="Stop this turn?"
        action={{ label: 'Stop turn', variant: 'destructive', onClick: () => void stop() }}
      >
        <Text>The current bot stops working; nothing already queued is lost.</Text>
      </FormDialog>
    </VStack>
  )
  if (compact) {
    return (
      <PanelConversationContext.Provider value={sessionId === null ? EMPTY_PANEL : panel}>
        <SessionFilesContext.Provider value={sessionId}>{column}</SessionFilesContext.Provider>
      </PanelConversationContext.Provider>
    )
  }

  const header = (
    <RoomHeader
      onScreen={onScreen}
      room={state.room}
      bots={state.bots}
      status={status}
      queuedCount={queuedCount}
      chatBrain={chatBrain}
      hasSession={sessionId !== null}
      onStop={() => setConfirmStop(true)}
      isEmpty={!lines.some((line) => line.role === 'user')}
      onError={(message) => dispatch({ type: 'error', message })}
      onChanged={() => void load()}
      showSteps={showSteps}
      onShowSteps={(next) => setSteps(next ? 'shown' : 'hidden')}
    />
  )

  return (
    <PreviewPanelProvider sessionId={sessionId}>
    <PanelConversationContext.Provider value={sessionId === null ? EMPTY_PANEL : panel}>
    <SessionFilesContext.Provider value={sessionId}>
    {sessionId !== null && <BrowserAutoOpen key={sessionId} loaded={panelOf === sessionId} run={runs.find((run) => run.run_status === 'running' && run.used_browser === true)?.id} />}
    <BotDock bot={dmBot} room={state.room} sessionId={sessionId} bots={state.bots} model={model} chatBrain={chatBrain} onSaved={(next) => {
      announceBotRosterChanged()
      if (next === null && state.room?.member_bot_ids.length === 1) {
        router.push('/bots')
        return
      }
      void load()
    }}>
    {/* The workspace panel runs the full height beside the room, as in an agent's chat: the header spans the chat only. */}
    <HStack gap={0} xstyle={styles.room}>
    <Layout
      xstyle={styles.roomMain}
      height="fill"
      header={isPhone ? <InPhoneBar>{header}</InPhoneBar> : <LayoutHeader padding={3} hasDivider>{header}</LayoutHeader>}
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <HStack gap={0} xstyle={styles.page}>
          {column}
          </HStack>
        </LayoutContent>
      }
    />
    <PreviewPanel
      key={sessionId ?? 'new'}
      sessionId={sessionId}
      idle={state.room?.busy !== true}
      {...(environmentId === undefined ? {} : { environmentId })}
    />
    </HStack>
    </BotDock>
    </SessionFilesContext.Provider>
    </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )
}
