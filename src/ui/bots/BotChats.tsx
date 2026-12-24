'use client'

/** A bot's chats in its own panel, newest first, with New chat on top. Renaming and deleting are in the chat's switcher. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/VStack'
import { ChatBubbleLeftIcon, SparklesIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { PanelList, PanelRow } from '@/ui/shell/panels/PanelList'
import { announceBotRosterChanged } from './bot-roster-events'
import { chatTitle } from './ChatSwitcher'
import { chatHref, everyChat } from './room-navigation'
import { relativeTime } from './room-time'

export function BotChats({ botId }: { botId: string }) {
  const router = useRouter()
  const open = useSearchParams()?.get('chat') ?? null
  const [chats, setChats] = useState<Room[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }
  useEffect(() => {
    let alive = true
    api.listRooms().then((rooms) => { if (alive) setChats(everyChat(botId, rooms.data)) }, (err: unknown) => { if (alive) { setChats([]); fail(err, 'Could not load the chats.') } })
    return () => { alive = false }
  }, [botId, open])
  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      const made = await api.createRoom({ member_bot_ids: [botId] })
      announceBotRosterChanged()
      router.push(chatHref(botId, undefined, made.id))
    } catch (err) {
      fail(err, 'Could not start a new chat.')
    } finally {
      setBusy(false)
    }
  }
  // Without a chat in the address the latest one is open.
  const current = open ?? chats?.find((chat) => chat.place === undefined)?.id
  return (
    <VStack gap={3}>
      <Button label="New chat" variant="secondary" icon={<PlusIcon />} isLoading={busy} onClick={() => void start()} />
      {error !== null && <Banner status="error" title={error} />}
      {chats === null ? <Skeleton height={96} /> : (
        <PanelList>
          {chats.map((chat) => <PanelRow key={chat.id} label={chatTitle(chat)} icon={chat.place === 'app' ? SparklesIcon : ChatBubbleLeftIcon} end={relativeTime(chat.updated_at, new Date())} href={chatHref(botId, undefined, chat.id)} isSelected={chat.id === current} />)}
        </PanelList>
      )}
    </VStack>
  )
}
