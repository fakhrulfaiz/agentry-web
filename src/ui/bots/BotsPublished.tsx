'use client'

/** Bot mode's Published: the shared page, with your bots offered as the builders of a new site. */
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { Bot } from '@/api/types'
import { PublishedPage } from '@/ui/published/PublishedPage'
import { chatHref, openPrivateRoom } from './room-navigation'

export function BotsPublished() {
  const router = useRouter()
  const [bots, setBots] = useState<Bot[]>([])
  useEffect(() => {
    // Without the list the page only says there is no bot to build with.
    api.listBots().then((page) => setBots(page.data), () => undefined)
  }, [])
  const builders = useMemo(() => ({
    options: bots.map((bot) => ({ value: bot.id, label: bot.name })),
    async send(botId: string, message: string) {
      const bot = bots.find((one) => one.id === botId)!
      const roomId = await openPrivateRoom(bot, (await api.listRooms()).data)
      await api.sendRoomMessage(roomId, message)
      router.push(chatHref(botId, undefined, roomId))
    },
  }), [bots, router])
  return <PublishedPage builders={builders} />
}
