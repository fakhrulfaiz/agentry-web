'use client'

/**
 * The Ask Agentry drawer while bots are on: a chat with the crowned Agentry bot of its own (`place: 'app'`), where it
 * has the tools to set up the app; memory, model and brain are the bot's everywhere. Each line says which page it was
 * sent from, unless the person takes the page off.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { MapPinIcon } from '@heroicons/react/24/outline'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, RoomPage } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import type { HelperChatProps } from '@/ui/shell/AskAgentryLauncher'
import { askAgentryStore } from '@/ui/shell/ask-agentry-store'
import { currentPage } from '@/ui/shell/page-context'
import { PageSkeleton } from '@/ui/shared/PageSkeleton'
import { announceBotRosterChanged } from './bot-roster-events'
import { BotRoom } from './BotRoom'
import { chatHref, openPrivateRoom } from './room-navigation'

/** Pages set their title a moment after they open. */
const TITLE_SETTLES_MS = 800

export function AgentryDrawerChat({ newChats, onHref }: HelperChatProps) {
  const { isOpen } = askAgentryStore.use()
  const pathname = usePathname()
  const [bot, setBot] = useState<Bot | null>(null)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState<RoomPage | undefined>(undefined)
  /** The page the person took off; another page is offered again. */
  const [without, setWithout] = useState<string | null>(null)
  const started = useRef(newChats)

  const fail = useCallback((err: unknown) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : 'Could not open this chat.')
  }, [])

  const open = useCallback(async () => {
    try {
      const [bots, rooms] = await Promise.all([api.listBots(), api.listRooms()])
      const agentry = bots.data.find((one) => one.crowned === true)
      if (agentry === undefined) throw new Error('no Agentry bot')
      const id = await openPrivateRoom(agentry, rooms.data, 'app')
      setBot(agentry)
      setRoomId(id)
      setError(null)
    } catch (err) {
      fail(err)
    }
  }, [fail])

  // Each time the drawer opens: another chat may have been started, or this one deleted, since.
  useEffect(() => { if (isOpen) void open() }, [isOpen, open])

  useEffect(() => {
    if (newChats === started.current || bot === null || roomId === null) return
    started.current = newChats
    void (async () => {
      try {
        // A chat nobody has written in is already a new one.
        if ((await api.listRoomMessages(roomId)).data.length === 0) return
        setRoomId((await api.createRoom({ member_bot_ids: [bot.id], place: 'app' })).id)
        announceBotRosterChanged()
      } catch (err) {
        fail(err)
      }
    })()
  }, [newChats, bot, roomId, fail])

  useEffect(() => { if (bot !== null && roomId !== null) onHref(chatHref(bot.id, undefined, roomId)) }, [bot, roomId, onHref])

  useEffect(() => {
    if (!isOpen) return
    setPage(currentPage())
    const timer = window.setTimeout(() => setPage(currentPage()), TITLE_SETTLES_MS)
    return () => window.clearTimeout(timer)
  }, [isOpen, pathname])

  if (error !== null) {
    return (
      <VStack padding={4}>
        <Banner status="error" title={error} endContent={<Button label="Try again" size="sm" onClick={() => void open()} />} />
      </VStack>
    )
  }
  if (roomId === null) return <PageSkeleton label="Opening chat" />
  const isShown = page !== undefined && page.path !== without
  return (
    <BotRoom
      key={roomId}
      roomId={roomId}
      compact
      page={() => { const now = currentPage(); return now === undefined || now.path === without ? undefined : now }}
      composerTop={isShown ? (
        <HStack>
          <Token label={page.title ?? page.path} size="sm" icon={<Icon icon={MapPinIcon} size="xsm" />} onRemove={() => setWithout(page.path)} />
        </HStack>
      ) : null}
    />
  )
}
