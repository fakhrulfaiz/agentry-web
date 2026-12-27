'use client'

/**
 * Talk to a bot without leaving the office: the latest lines of its chat, its
 * approval and question cards, its Kanban card's work (each card has its own chat), New chat, and a box to type in. Esc closes it.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { ChatMessage, ChatMessageBubble, ChatMessageList } from '@astryxdesign/core/Chat'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowsPointingOutIcon, PencilSquareIcon, ViewColumnsIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, KanbanStatus, Room, RoomMessage } from '@/api/types'
import { goToLogin, useConversation } from '@/chat/use-conversation'
import { STATUS_LABEL } from '@/kanban/columns'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { Composer } from '@/ui/chat/Composer'
import { Markdown } from '@/ui/chat/Markdown'
import { QuestionCard } from '@/ui/chat/QuestionCard'
import { Thinking } from '@/ui/chat/Thinking'
import { BotAvatar, botMascotOf } from '../BotAvatar'
import { announceBotRosterChanged } from '../bot-roster-events'
import { chatHref, openPrivateRoom } from '../room-navigation'
import { OfficePanel } from './OfficePanel'

const styles = stylex.create({
  lines: { flexGrow: 1, minBlockSize: 0, overflowY: 'auto' },
  // Nothing said yet: the greeting sits just above the box, where the first words will go.
  blank: { display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' },
})

/** How many of the latest lines the panel shows; the full chat has the rest. */
const SHOWN = 12
const POLL_MS = 2_000

/** The bot's live turn: what it asks of you, and that it is working. */
function LiveAsks({ sessionId, botName }: { sessionId: string; botName: string }) {
  const { state, answer } = useConversation(sessionId)
  const reply = useCallback(async (...args: Parameters<typeof answer>) => {
    await answer(...args)
    announceBotRosterChanged()
  }, [answer])
  const actions = state.items.flatMap((view) => (view.kind === 'action' && view.action.type === 'approval' ? [view.action] : []))
  return (
    <>
      {actions.map((action) => action.kind === 'user_question'
        ? <QuestionCard key={action.id} action={action} answer={reply} />
        : <ApprovalCard key={action.id} action={action} answer={reply} ownerName={botName} />)}
      {state.status === 'in_progress' && actions.length === 0 && <Thinking label="Working…" />}
    </>
  )
}

export function OfficeChat({ bot, rooms, roomId: preferredRoomId, card, onSent, onGiveCard, onClose }: {
  bot: Bot
  rooms: readonly Room[]
  /** The chat that needs you or is being worked on; else the bot's latest. */
  roomId: string | null
  /** The Kanban card it is on, else the last one it ran: a card has its own chat, so it is shown apart. */
  card?: { title: string; sessionId: string; status: KanbanStatus; summary: string | null }
  onSent(text: string): void
  /** Open a new Kanban card for this bot. */
  onGiveCard?(botId: string): void
  onClose(): void
}) {
  const [roomId, setRoomId] = useState<string | null>(null)
  const [lines, setLines] = useState<RoomMessage[] | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const fail = useCallback((err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }, [])

  // Pick the chat once, when the panel opens.
  const first = useRef({ rooms, preferredRoomId })
  useEffect(() => {
    let alive = true
    const { rooms: known, preferredRoomId: preferred } = first.current
    Promise.resolve(preferred ?? openPrivateRoom(bot, known))
      .then((id) => { if (alive) setRoomId(id) })
      .catch((err) => { if (alive) fail(err, 'Could not open this chat.') })
    return () => { alive = false }
  }, [bot, fail])

  const load = useCallback(async () => {
    if (roomId === null) return
    try {
      const [messages, sessions] = await Promise.all([
        api.listRoomMessages(roomId),
        api.listSessions({ metadata: { room_id: roomId, bot_id: bot.id }, limit: 20 }),
      ])
      setLines(messages.data)
      setSessionId(sessions.data.find((s) => s.metadata?.schedule !== 'true')?.id ?? null)
    } catch (err) {
      fail(err, 'Could not load this chat.')
    }
  }, [roomId, bot.id, fail])

  useEffect(() => {
    void load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [load])

  const lastId = lines?.at(-1)?.id
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [lastId])

  const startChat = async () => {
    setError(null)
    try {
      const room = await api.createRoom({ member_bot_ids: [bot.id] })
      setLines(null)
      setSessionId(null)
      setRoomId(room.id)
      announceBotRosterChanged()
    } catch (err) {
      fail(err, 'Could not start a chat.')
    }
  }

  const send = async (line: string) => {
    if (roomId === null) return
    setError(null)
    try {
      await api.sendRoomMessage(roomId, line)
    } catch (err) {
      fail(err, 'Could not send that line.')
      throw err // the composer keeps the words
    }
    onSent(line)
    announceBotRosterChanged()
    await load()
  }

  const shown = (lines ?? []).filter((line) => line.role === 'user' || line.role === 'assistant').slice(-SHOWN)
  const blank = lines !== null && shown.length === 0 && card === undefined
  return (
    <OfficePanel
      label={`Chat with ${bot.name}`}
      title={bot.name}
      lead={<BotAvatar {...botMascotOf(bot)} size="sm" label={bot.name} />}
      extra={
        <>
          <IconButton label="New chat" tooltip="New chat" size="sm" variant="ghost" icon={<Icon icon={PencilSquareIcon} size="sm" />} onClick={() => void startChat()} />
          {onGiveCard && <IconButton label="Give a card" tooltip="Give a card" size="sm" variant="ghost" icon={<Icon icon={ViewColumnsIcon} size="sm" />} onClick={() => onGiveCard(bot.id)} />}
          <IconButton label="Full chat" tooltip="Full chat" size="sm" variant="ghost" as={Link} href={chatHref(bot.id, undefined, roomId ?? undefined)} icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} />
        </>
      }
      onClose={onClose}
    >
      <div {...stylex.props(styles.lines, blank && styles.blank)}>
        <ChatMessageList gap={2}>
          {lines === null && error === null && <Spinner size="sm" label="Loading the chat…" />}
          {blank && <Text color="secondary">{bot.greeting ?? `Say hello to ${bot.name}.`}</Text>}
          {shown.map((line) => (
            <ChatMessage key={line.id} sender={line.role === 'user' ? 'user' : 'assistant'}>
              <ChatMessageBubble {...(line.role === 'user' ? {} : { variant: 'ghost' as const })}><Markdown text={line.text} /></ChatMessageBubble>
            </ChatMessage>
          ))}
          {sessionId !== null && <LiveAsks key={sessionId} sessionId={sessionId} botName={bot.name} />}
          {card !== undefined && (
            <VStack gap={2}>
              <Text type="supporting" color="secondary">Kanban card: {card.title} · {STATUS_LABEL[card.status]}</Text>
              {card.summary !== null && <Markdown text={card.summary} />}
              {card.status === 'running' && <LiveAsks key={card.sessionId} sessionId={card.sessionId} botName={bot.name} />}
              <Link href={`/bots/chat/${card.sessionId}`}>Open card chat</Link>
            </VStack>
          )}
          <div ref={end} />
        </ChatMessageList>
      </div>
      {error !== null && <Banner status="error" title={error} />}
      <Composer slim density="compact" canAttach={false} autoFocus isDisabled={roomId === null} placeholder={`Message ${bot.name}`} onSend={send} />
    </OfficePanel>
  )
}
