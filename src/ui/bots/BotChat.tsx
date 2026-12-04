'use client'

/** One of a bot's chats: the one in `?chat=`, else the latest (creating the first), then shows it. */
import { Banner } from '@astryxdesign/core/Banner'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { announceBotRosterChanged } from './bot-roster-events'
import { BotRoom } from './BotRoom'
import { botChats, openPrivateRoom } from './room-navigation'

export function BotChat({ botId }: { botId: string }) {
  const [opened, setOpened] = useState<{ key: string; roomId?: string; error?: string } | null>(null)
  const chat = useSearchParams().get('chat')
  const key = `${botId} ${chat ?? ''}`

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [bot, rooms] = await Promise.all([api.getBot(botId), api.listRooms()])
        const asked = botChats(bot.id, rooms.data).find((room) => room.id === chat)?.id
        const roomId = asked ?? await openPrivateRoom(bot, rooms.data)
        if (!rooms.data.some((room) => room.id === roomId)) announceBotRosterChanged()
        if (alive) setOpened({ key, roomId })
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        if (alive) setOpened({ key, error: err instanceof ApiError ? err.message : 'Could not open this chat.' })
      }
    })()
    return () => { alive = false }
  }, [botId, chat, key])

  const current = opened?.key === key ? opened : null
  if (current?.roomId !== undefined) return <BotRoom key={current.roomId} roomId={current.roomId} />
  return (
    <VStack padding={6} gap={3} hAlign="center">
      {current?.error !== undefined
        ? <Banner status="error" title={current.error} />
        : <Spinner label="Opening chat…" aria-label="Opening chat" />}
    </VStack>
  )
}
