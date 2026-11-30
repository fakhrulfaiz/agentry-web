'use client'

/**
 * The Bot launcher: a calm list of contacts and shared rooms. Talking to a
 * contact opens its private room, creating one first if needed.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { Layout } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { announceBotRosterChanged } from './bot-roster-events'
import { BotContactCard } from './BotContactCard'
import { openPrivateRoom } from './room-navigation'
import { roomTitle } from './room-status'
import { useBotRoster } from './use-bot-roster'

export function BotsPage() {
  const router = useRouter()
  const { bots, rooms, statusByRoomId, queuedByRoomId, error, refresh } = useBotRoster()
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const talk = (bot: Bot) => {
    if (busy !== null) return
    setBusy(bot.id)
    void (async () => {
      try {
        const id = await openPrivateRoom(bot, rooms)
        announceBotRosterChanged()
        router.push(`/bots/rooms/${encodeURIComponent(id)}`)
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        setActionError(err instanceof ApiError ? err.message : `Could not open a room with ${bot.name}.`)
      } finally {
        setBusy(null)
      }
    })()
  }

  const shownError = actionError ?? error
  return (
    <Layout height="auto" padding={4} contentWidth={900}>
      <VStack gap={5} paddingBlock={6}>
        <VStack gap={1}>
          <Heading level={1} type="display-2">Bot</Heading>
          <Text color="secondary">Talk to a bot, or open a room you share.</Text>
        </VStack>
        {shownError !== null && <Banner status="error" title={shownError} endContent={<Text type="supporting">Try again.</Text>} />}
        {bots.length === 0 ? (
          <Text type="supporting" color="secondary">No bots yet.</Text>
        ) : (
          <CardGrid label="Your bots" layout="compact">
            {bots.map((bot) => (
              <BotContactCard
                key={bot.id}
                bot={bot}
                bots={bots}
                onTalk={talk}
                onChanged={() => { void refresh() }}
              />
            ))}
          </CardGrid>
        )}
        {rooms.length === 0 ? (
          <Text type="supporting" color="secondary">No rooms yet.</Text>
        ) : (
          <CardGrid label="Rooms" layout="compact">
            {rooms.map((room) => (
              <EntityCard
                key={room.id}
                href={`/bots/rooms/${encodeURIComponent(room.id)}`}
                title={roomTitle(room, bots)}
                footer={
                  <Text type="supporting" color="secondary">
                    {statusByRoomId[room.id] ?? 'available'}
                    {(queuedByRoomId[room.id] ?? 0) > 0 && statusByRoomId[room.id] !== 'queued' ? ' · queued' : ''}
                    {' · '}
                    {room.kind === 'dm' ? 'Private' : `${room.member_bot_ids.length} bots`}
                  </Text>
                }
              />
            ))}
          </CardGrid>
        )}
      </VStack>
    </Layout>
  )
}
