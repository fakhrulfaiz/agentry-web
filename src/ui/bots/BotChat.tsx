'use client'

/** One bot's own chat: finds (or creates) the room that stores it, then shows it. */
import { Banner } from '@astryxdesign/core/Banner'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { announceBotRosterChanged } from './bot-roster-events'
import { BotRoom } from './BotRoom'
import { openPrivateRoom } from './room-navigation'

export function BotChat({ botId }: { botId: string }) {
  const [opened, setOpened] = useState<{ botId: string; roomId?: string; error?: string } | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [bot, rooms] = await Promise.all([api.getBot(botId), api.listRooms()])
        const roomId = await openPrivateRoom(bot, rooms.data)
        if (!rooms.data.some((room) => room.id === roomId)) announceBotRosterChanged()
        if (alive) setOpened({ botId, roomId })
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        if (alive) setOpened({ botId, error: err instanceof ApiError ? err.message : 'Could not open this chat.' })
      }
    })()
    return () => { alive = false }
  }, [botId])

  const current = opened?.botId === botId ? opened : null
  if (current?.roomId !== undefined) return <BotRoom key={current.roomId} roomId={current.roomId} />
  return (
    <VStack padding={6} gap={3} hAlign="center">
      {current?.error !== undefined
        ? <Banner status="error" title={current.error} />
        : <Spinner label="Opening chat…" aria-label="Opening chat" />}
    </VStack>
  )
}
