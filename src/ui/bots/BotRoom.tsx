'use client'

/**
 * One room: the stored transcript with author attribution, the active bot's
 * live turn, and a composer that posts to the room (never to a private chat).
 * Approvals are answered on the acting bot's own session.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage } from '@astryxdesign/core/Chat'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { type ReactNode, useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { avatarOf } from '@/agents/avatar'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, OAIApprovalAction } from '@/api/types'
import { EMPTY_PANEL, PanelConversationContext, type PanelConversation } from '@/chat/panel-data'
import type { MessageView } from '@/chat/reducer'
import { usePanelData } from '@/chat/use-panel-data'
import { PreviewPanelProvider } from '@/preview/store'
import { sandboxEnvironmentId } from '@/ui/chat/environment-chip'
import { SessionFilesContext } from '@/ui/chat/session-files'
import { PreviewPanel } from '@/ui/preview/PreviewPanel'
import { goToLogin, useConversation } from '@/chat/use-conversation'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { Composer } from '@/ui/chat/Composer'
import { Markdown } from '@/ui/chat/Markdown'
import { FormDialog } from '@/ui/shared/FormDialog'
import { BotDock } from './BotDock'
import { announceBotRosterChanged } from './bot-roster-events'
import { RoomHeader } from './RoomHeader'
import { activeBot, handoffTargets, initialRoomState, roomReducer, selectLines, type RoomState } from './room-reducer'
import { dividerLabel, needsDivider } from './room-time'
import { approvalsIn, roomStatus } from './room-status'

/** Subscribes to only the current responder's session and folds its live items into the transcript. */
function LiveTurn({ sessionId, botId, agentName, onLive, onPanel }: {
  sessionId: string
  botId: string
  agentName: string
  onLive: (sessionId: string, botId: string, views: readonly MessageView[]) => void
  onPanel: (panel: PanelConversation) => void
}) {
  const { state, answer } = useConversation(sessionId)
  // The one stream subscription of this page also feeds the workspace panel.
  const { panel } = usePanelData(agentName, state, answer)
  useEffect(() => onPanel(panel), [panel, onPanel])
  useEffect(() => onLive(sessionId, botId, state.items), [sessionId, botId, state.items, onLive])
  return (
    <>
      {state.items
        .filter((view): view is Extract<MessageView, { kind: 'action' }> & { action: OAIApprovalAction } => view.kind === 'action' && view.action.type === 'approval')
        .map((view) => <ApprovalCard key={view.id} action={view.action} answer={answer} />)}
    </>
  )
}

type RoomLine = ReturnType<typeof selectLines>[number]

const styles = stylex.create({
  // LayoutContent is not a flex column, so the page needs its own height for the composer to dock.
  page: { blockSize: '100%', minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
  column: { flexGrow: 1, blockSize: '100%', minBlockSize: 0, minInlineSize: 0 },
  // ChatLayout needs an explicit bounded box to scroll its transcript and dock the composer.
  chat: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
})

/** A line is a bubble unless it is a notice or a stored approval card. */
function isBubble(line: RoomLine): boolean {
  return line.role !== 'activity' && line.role !== 'approval' && line.queued !== true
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

function TranscriptLine({ state, line, group, isGroupRoom }: {
  state: RoomState
  line: RoomLine
  group: 'first' | 'middle' | 'last'
  isGroupRoom: boolean
}) {
  const botId = 'bot_id' in line.author ? line.author.bot_id : undefined
  const bot: Bot | undefined = botId === undefined ? undefined : state.bots.find((b) => b.id === botId)
  // A private room is just you and one bot: showing names and avatars on every
  // line is noise. Group rooms still need to say who is speaking.
  const showAuthor = isGroupRoom && bot !== undefined

  if (line.role === 'activity' || line.role === 'approval' || line.queued === true) {
    return (
      <ChatSystemMessage>
        {line.queued === true ? `Queued · waiting for the current turn: ${line.text}` : line.text}
      </ChatSystemMessage>
    )
  }
  return (
    <ChatMessage
      sender={bot === undefined ? 'user' : 'assistant'}
      avatar={showAuthor ? <AgentAvatar avatar={avatarOf(bot)} size="sm" label={bot.name} /> : undefined}
    >
      <ChatMessageBubble
        group={group}
        name={showAuthor
          ? <Text type="supporting" weight="semibold" color="secondary">{bot.name}</Text>
          : undefined}
      >
        <Markdown text={line.text} />
      </ChatMessageBubble>
    </ChatMessage>
  )
}

export function BotRoom({ roomId }: { roomId: string }) {
  const [state, dispatch] = useReducer(roomReducer, undefined, initialRoomState)
  const [confirmStop, setConfirmStop] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [model, setModel] = useState<string | undefined>(undefined)
  const [environmentId, setEnvironmentId] = useState<string | undefined>(undefined)
  const [panel, setPanel] = useState<PanelConversation>(EMPTY_PANEL)
  /** The bot the API named in the last send, until a handoff or a reload changes it. */
  const addressed = useRef<string | null>(null)
  /** A needs-you link names the session that owns the approval, not necessarily the active bot's. */
  const linkedSession = useSearchParams().get('session')

  const load = useCallback(async () => {
    try {
      const [room, messages, bots] = await Promise.all([api.getRoom(roomId), api.listRoomMessages(roomId), api.listBots()])
      dispatch({ type: 'loaded', room, messages: messages.data, bots: bots.data })
      if (linkedSession !== null) {
        const linked = messages.data.find((line) => line.session_id === linkedSession && 'bot_id' in line.author)
        const linkedBotId = linked !== undefined && 'bot_id' in linked.author ? linked.author.bot_id : undefined
        addressed.current = linkedBotId ?? null
        setSessionId(linkedSession)
        try {
          const session = await api.getSession(linkedSession)
          setModel(session.agent?.model)
          setEnvironmentId(sandboxEnvironmentId(session.environment))
        } catch {
          // The transcript and the live stream still work without these details.
        }
        return
      }
      const botId = addressed.current ?? room.active_bot_id ?? room.lead_bot_id ?? room.member_bot_ids[0] ?? null
      if (botId !== null) {
        try {
          const sessions = await api.listSessions({ metadata: { room_id: roomId, bot_id: botId }, limit: 20 })
          // The chat session made for where the bot works now; routine runs have sessions of their own.
          const wanted = bots.data.find((bot) => bot.id === botId)?.environment_id ?? ''
          const current = sessions.data.find((session) =>
            session.metadata?.schedule !== 'true' && (session.metadata?.bot_environment_id ?? '') === wanted)
          setSessionId(current?.id ?? null)
          setModel(current?.agent?.model)
          setEnvironmentId(sandboxEnvironmentId(current?.environment))
        } catch {
          // The transcript still works without a live stream.
          setSessionId(null)
        }
      } else setSessionId(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not load this chat.' })
    }
  }, [roomId, linkedSession])
  useEffect(() => {
    void load()
  }, [load])
  // The API has no room event stream yet; refresh while a turn owns the room.
  useEffect(() => {
    if (state.room?.busy !== true) return
    const timer = window.setInterval(() => void load(), 2_000)
    return () => window.clearInterval(timer)
  }, [state.room?.busy, load])
  // A scheduled result is posted by an idle session, so it does not set `busy`; check more slowly for it.
  useEffect(() => {
    if (state.room?.busy !== false) return
    const timer = window.setInterval(() => void load(), 10_000)
    return () => window.clearInterval(timer)
  }, [state.room?.busy, load])

  const onLive = useCallback((sessionId: string, botId: string, views: readonly MessageView[]) => {
    dispatch({ type: 'live', sessionId, botId, views })
  }, [])

  const send = async (text: string) => {
    try {
      const result = await api.sendRoomMessage(roomId, text)
      announceBotRosterChanged()
      dispatch({ type: 'message', message: result.message, queued: result.queued })
      if (result.ambiguous) {
        dispatch({ type: 'error', message: 'More than one bot matched that name. Use a full @handle.' })
        return
      }
      if (result.responders.length > 0) addressed.current = result.responders[0] ?? null
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not send that line.' })
    }
  }

  const stop = async () => {
    setConfirmStop(false)
    try {
      await api.stopRoom(roomId)
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not stop this turn.' })
    }
  }

  const responder = activeBot(state)
  const targets = handoffTargets(state)
  const streamBot = state.bots.find((bot) => bot.id === addressed.current) ?? responder
  const lines = selectLines(state)
  // The API's live lines have no timestamp; only stored lines anchor a divider.
  const dividerBefore: boolean[] = []
  let previousDatedLine: RoomLine | undefined
  for (const line of lines) {
    dividerBefore.push(needsDivider(previousDatedLine?.created_at, line.created_at))
    if (line.created_at) previousDatedLine = line
  }
  const isGroupRoom = state.room?.kind === 'group'
  const dmBot = state.room?.kind === 'dm'
    ? state.bots.find((bot) => bot.id === (state.room?.active_bot_id ?? state.room?.lead_bot_id ?? state.room?.member_bot_ids[0]))
    : undefined
  const greeting = lines.length === 0 ? dmBot?.greeting ?? undefined : undefined
  const queuedCount = lines.filter((line) => line.queued === true).length
  const status = roomStatus({
    busy: state.room?.busy === true,
    queued: queuedCount,
    needsYou: approvalsIn(lines).length > 0,
    activePresence: responder?.presence ?? 'available',
  })

  const handoff = async (botId: string) => {
    try {
      const room = await api.handoffRoom(roomId, botId)
      addressed.current = botId
      dispatch({ type: 'handoff', botId })
      dispatch({ type: 'room', room })
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not hand off this room.' })
    }
  }

  return (
    <PreviewPanelProvider sessionId={sessionId}>
    <PanelConversationContext.Provider value={sessionId === null ? EMPTY_PANEL : panel}>
    <SessionFilesContext.Provider value={sessionId}>
    <BotDock bot={dmBot} bots={state.bots} model={model} onSaved={() => { void load(); announceBotRosterChanged() }}>
    <Layout
      height="fill"
      header={
        <LayoutHeader padding={3} hasDivider>
          <RoomHeader
            room={state.room}
            bots={state.bots}
            responder={responder}
            targets={targets}
            status={status}
            queuedCount={queuedCount}
            model={model}
            hasSession={sessionId !== null}
            onHandoff={(botId) => { void handoff(botId) }}
            onStop={() => setConfirmStop(true)}
          />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <HStack gap={0} xstyle={styles.page}>
          <VStack gap={2} xstyle={styles.column}>
            {state.error !== null && <Banner status="error" title={state.error} />}
            <ChatLayout
              xstyle={styles.chat}
              density="spacious"
              composer={
                <Composer
                  onSend={send}
                  isRunning={state.room?.busy === true}
                  density="compact"
                  placeholder={isGroupRoom
                    ? `Message the room · ${state.bots.filter((bot) => state.room?.member_bot_ids.includes(bot.id)).map((bot) => `@${bot.handle}`).join(', ')}, @everyone…`
                    : dmBot !== undefined ? `Message ${dmBot.name}` : 'Message your bot…'}
                />
              }
            >
              <ChatMessageList align="bottom" gap={2}>
                {lines.flatMap((line, index) => {
                  const entries: ReactNode[] = []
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
                      state={state}
                      line={line}
                      group={bubbleGroup(lines, index, dividerBefore)}
                      isGroupRoom={isGroupRoom}
                    />,
                  )
                  return entries
                })}
                {greeting !== undefined && (
                  <ChatMessage sender="assistant">
                    <ChatMessageBubble><Markdown text={greeting} /></ChatMessageBubble>
                  </ChatMessage>
                )}
                {sessionId !== null && streamBot !== undefined && (
                  <LiveTurn key={sessionId} sessionId={sessionId} botId={streamBot.id} agentName={streamBot.name} onLive={onLive} onPanel={setPanel} />
                )}
              </ChatMessageList>
            </ChatLayout>
            <FormDialog
              isOpen={confirmStop}
              onClose={() => setConfirmStop(false)}
              title="Stop this turn?"
              subtitle="Only the turn in progress is cancelled."
              note="Queued lines are kept and will be seen by the next turn."
              action={{ label: 'Stop turn', variant: 'destructive', onClick: () => void stop() }}
            >
              <Text>The current bot stops working; nothing already queued is lost.</Text>
            </FormDialog>
          </VStack>
          {sessionId !== null && (
            <PreviewPanel
              key={sessionId}
              sessionId={sessionId}
              idle={state.room?.busy !== true}
              {...(environmentId === undefined ? {} : { environmentId })}
            />
          )}
          </HStack>
        </LayoutContent>
      }
    />
    </BotDock>
    </SessionFilesContext.Provider>
    </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )
}
