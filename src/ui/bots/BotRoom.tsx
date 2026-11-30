'use client'

/**
 * One room: the stored transcript with author attribution, the active bot's
 * live turn, and a composer that posts to the room (never to a private chat).
 * Approvals are answered on the acting bot's own session.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatMessageMetadata, ChatSystemMessage } from '@astryxdesign/core/Chat'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { VStack } from '@astryxdesign/core/VStack'
import { UserIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { avatarOf } from '@/agents/avatar'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, OAIApprovalAction } from '@/api/types'
import type { MessageView } from '@/chat/reducer'
import { goToLogin, useConversation } from '@/chat/use-conversation'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { Composer } from '@/ui/chat/Composer'
import { Markdown } from '@/ui/chat/Markdown'
import { FormDialog } from '@/ui/shared/FormDialog'
import { IconTile } from '@/ui/shared/IconTile'
import { activeBot, handoffTargets, initialRoomState, roomReducer, selectLines, type RoomState } from './room-reducer'
import { approvalsIn, roomStatus } from './room-status'

/** Subscribes to only the current responder's session and folds its live items into the transcript. */
function LiveTurn({ sessionId, botId, onLive }: { sessionId: string; botId: string; onLive: (sessionId: string, botId: string, views: readonly MessageView[]) => void }) {
  const { state, answer } = useConversation(sessionId)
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

/** Corner grouping for consecutive bubbles from the same speaker, with a name on every one. */
function bubbleGroup(lines: readonly RoomLine[], index: number): 'first' | 'middle' | 'last' {
  const line = lines[index]!
  let previous: RoomLine | undefined
  for (let i = index - 1; i >= 0; i--) {
    if (isBubble(lines[i]!)) { previous = lines[i]!; break }
  }
  if (previous === undefined || authorKey(previous) !== authorKey(line)) return 'first'
  let next: RoomLine | undefined
  for (let i = index + 1; i < lines.length; i++) {
    if (isBubble(lines[i]!)) { next = lines[i]!; break }
  }
  return next !== undefined && authorKey(next) === authorKey(line) ? 'middle' : 'last'
}

function TranscriptLine({ state, line, group }: { state: RoomState; line: RoomLine; group: 'first' | 'middle' | 'last' }) {
  const botId = 'bot_id' in line.author ? line.author.bot_id : undefined
  const bot: Bot | undefined = botId === undefined ? undefined : state.bots.find((b) => b.id === botId)
  const label = bot?.name ?? 'You'
  const avatar = bot !== undefined
    ? <AgentAvatar avatar={avatarOf(bot)} size="sm" label={bot.name} />
    : <IconTile icon={UserIcon} hue="slate" size="sm" label="You" />

  if (line.role === 'activity' || line.role === 'approval' || line.queued === true) {
    return (
      <ChatSystemMessage>
        {line.queued === true ? `Queued · waiting for the current turn: ${line.text}` : line.text}
      </ChatSystemMessage>
    )
  }
  return (
    <ChatMessage sender={bot === undefined ? 'user' : 'assistant'} avatar={avatar}>
      <ChatMessageBubble
        group={group}
        name={<Text type="supporting" weight="semibold" color="secondary">{label}</Text>}
        metadata={line.created_at ? <ChatMessageMetadata timestamp={<Timestamp value={line.created_at} format="time" />} /> : undefined}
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
        return
      }
      const botId = addressed.current ?? room.active_bot_id ?? room.lead_bot_id ?? room.member_bot_ids[0] ?? null
      if (botId !== null) {
        try {
          const sessions = await api.listSessions({ metadata: { room_id: roomId, bot_id: botId }, limit: 1 })
          setSessionId(sessions.data[0]?.id ?? null)
        } catch {
          // The transcript still works without a live stream.
          setSessionId(null)
        }
      } else setSessionId(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      dispatch({ type: 'error', message: err instanceof ApiError ? err.message : 'Could not load this room.' })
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
    <Layout padding={4} contentWidth={900}>
      <VStack gap={3} xstyle={styles.chat}>
        <VStack gap={2}>
          <HStack gap={2} vAlign="center">
            <Link href="/bots">Bots</Link>
            <Text type="supporting" color="secondary">/</Text>
            <Heading level={1} type="display-2">{state.room?.name ?? 'Private room'}</Heading>
            <StackItem size="fill" />
            {responder !== undefined && targets.length > 0 && (
              <DropdownMenu
                renderTrigger={(props) => <Button {...props} label="Hand off to…" size="sm" variant="secondary" />}
                alignment="end"
                items={targets.map((bot) => ({ label: bot.name, onClick: () => void handoff(bot.id) }))}
              />
            )}
            {state.room?.busy === true && <Button label="Stop" size="sm" variant="secondary" onClick={() => setConfirmStop(true)} />}
          </HStack>
          {responder !== undefined && (
            <Text type="supporting" color="secondary">
              {`${responder.name} · ${status}${queuedCount > 0 && status !== 'queued' ? ' · queued' : ''}`}
            </Text>
          )}
          {state.error !== null && <Banner status="error" title={state.error} />}
        </VStack>
        <ChatLayout
          xstyle={styles.chat}
          density="compact"
          composer={
            <Composer
              onSend={send}
              isRunning={state.room?.busy === true}
              placeholder={state.room?.kind === 'group'
                ? `Message the room · ${state.bots.filter((bot) => state.room?.member_bot_ids.includes(bot.id)).map((bot) => `@${bot.handle}`).join(', ')}, @everyone…`
                : 'Message your bot…'}
            />
          }
        >
          <ChatMessageList align="top" gap={1}>
            {lines.map((line, index) => (
              <TranscriptLine key={line.id} state={state} line={line} group={bubbleGroup(lines, index)} />
            ))}
            {sessionId !== null && streamBot !== undefined && <LiveTurn sessionId={sessionId} botId={streamBot.id} onLive={onLive} />}
          </ChatMessageList>
        </ChatLayout>
      </VStack>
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
    </Layout>
  )
}
