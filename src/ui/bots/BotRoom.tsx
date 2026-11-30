'use client'

/**
 * One room: the stored transcript with author attribution, the active bot's
 * live turn, and a composer that posts to the room (never to a private chat).
 * Approvals are answered on the acting bot's own session.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { UserIcon } from '@heroicons/react/24/outline'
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

function TranscriptLine({ state, line }: { state: RoomState; line: ReturnType<typeof selectLines>[number] }) {
  const botId = 'bot_id' in line.author ? line.author.bot_id : undefined
  const bot: Bot | undefined = botId === undefined ? undefined : state.bots.find((b) => b.id === botId)
  const label = bot?.name ?? 'You'
  return (
    <HStack gap={2} vAlign="start">
      {bot !== undefined ? (
        <AgentAvatar avatar={avatarOf(bot)} size="sm" label={bot.name} />
      ) : (
        <IconTile icon={UserIcon} hue="slate" size="sm" label="You" />
      )}
      <VStack gap={0}>
        <Text type="supporting" color="secondary">
          {label}{line.queued === true ? ' · queued' : ''}
        </Text>
        {line.role === 'activity' ? <Text type="supporting">{line.text}</Text> : <Markdown text={line.text} />}
      </VStack>
    </HStack>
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
    <Layout height="auto" padding={4} contentWidth={900}>
      <VStack gap={4}>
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
            {`${responder.name} · ${status}${queuedCount > 0 && status !== 'queued' ? ' · queued' : ''} — `}
            {state.room?.busy === true ? 'new lines wait until this turn ends.' : 'answers next.'}
          </Text>
        )}
        {state.error !== null && <Banner status="error" title={state.error} />}
        <VStack gap={3}>
          {selectLines(state).map((line) => <TranscriptLine key={line.id} state={state} line={line} />)}
          {sessionId !== null && streamBot !== undefined && <LiveTurn sessionId={sessionId} botId={streamBot.id} onLive={onLive} />}
        </VStack>
        <Text type="supporting" color="secondary">
          {state.room?.kind === 'group'
            ? `Address one bot with ${state.bots.filter((bot) => state.room?.member_bot_ids.includes(bot.id)).map((bot) => `@${bot.handle}`).join(', ')}. Use @everyone to wake them in turn.`
            : 'Just write — the bot will answer.'}
        </Text>
        <Composer
          onSend={send}
          isRunning={state.room?.busy === true}
          placeholder={state.room?.kind === 'dm' ? 'Message your bot…' : 'Message the room…'}
        />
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
