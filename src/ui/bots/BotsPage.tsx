'use client'

/**
 * The Bots area: an owner-wide contact roster and the rooms shared with those
 * bots. Talking to a contact opens its private room, creating one first if needed.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout } from '@astryxdesign/core/Layout'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { BotContactCard } from './BotContactCard'
import { collectNeeds } from './NeedsYouPanel'
import { roomStatus, roomTitle, type RoomStatus } from './room-status'

export function BotsPage() {
  const router = useRouter()
  const [bots, setBots] = useState<Bot[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [statuses, setStatuses] = useState<Record<string, RoomStatus>>({})
  const [queued, setQueued] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const snapshot = await collectNeeds()
      setBots(snapshot.bots)
      setRooms(snapshot.rooms)
      const next: Record<string, RoomStatus> = {}
      for (const room of snapshot.rooms) {
        const activeId = room.active_bot_id ?? room.lead_bot_id ?? room.member_bot_ids[0]
        const active = snapshot.bots.find((bot) => bot.id === activeId)
        next[room.id] = roomStatus({
          busy: room.busy,
          queued: snapshot.queued.get(room.id) ?? 0,
          needsYou: snapshot.needs.some((need) => need.roomId === room.id),
          activePresence: active?.presence ?? 'available',
        })
      }
      setStatuses(next)
      setQueued(Object.fromEntries(snapshot.queued))
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load your bots.')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const talk = (bot: Bot) => {
    if (busy !== null) return
    setBusy(bot.id)
    void (async () => {
      try {
        const existing = rooms.find((room) => room.kind === 'dm' && room.member_bot_ids.length === 1 && room.member_bot_ids[0] === bot.id)
        const room = existing ?? await api.createRoom({ kind: 'dm', member_bot_ids: [bot.id] })
        router.push(`/bots/rooms/${encodeURIComponent(room.id)}`)
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        setError(err instanceof ApiError ? err.message : `Could not open a room with ${bot.name}.`)
      } finally {
        setBusy(null)
      }
    })()
  }

  return (
    <Layout height="auto" padding={4} contentWidth={900}>
      <VStack gap={5}>
        <VStack gap={1}>
          <Heading level={1} type="display-2">Bots</Heading>
          <Text color="secondary">Your bots, their contacts and the rooms you share.</Text>
        </VStack>
        {error !== null && <Banner status="error" title={error} endContent={<Text type="supporting">Try again.</Text>} />}
        <VStack gap={2}>
          <HStack gap={2} vAlign="center">
            <Heading level={2} type="display-3">Contacts</Heading>
            <StackItem size="fill" />
            <Text type="supporting" color="secondary">{bots.length} {bots.length === 1 ? 'bot' : 'bots'}</Text>
          </HStack>
          {bots.length === 0 ? (
            <Text type="supporting" color="secondary">No bots yet.</Text>
          ) : (
            <CardGrid label="Bot contacts" layout="rows">
              {bots.map((bot) => (
                <BotContactCard
                  key={bot.id}
                  bot={bot}
                  bots={bots}
                  onTalk={talk}
                  onChanged={(saved) => setBots((prev) => prev.map((current) => (current.id === saved.id ? saved : current)))}
                />
              ))}
            </CardGrid>
          )}
        </VStack>
        <VStack gap={2} id="rooms">
          <HStack gap={2} vAlign="center">
            <Heading level={2} type="display-3">Rooms</Heading>
            <StackItem size="fill" />
            <Text type="supporting" color="secondary">{rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</Text>
          </HStack>
          {rooms.length === 0 ? (
            <Text type="supporting" color="secondary">No rooms yet.</Text>
          ) : (
            <CardGrid label="Rooms" layout="rows">
              {rooms.map((room) => (
                <EntityCard
                  key={room.id}
                  href={`/bots/rooms/${encodeURIComponent(room.id)}`}
                  title={roomTitle(room, bots)}
                  footer={
                    <Text type="supporting" color="secondary">
                      {statuses[room.id] ?? 'available'}
                      {(queued[room.id] ?? 0) > 0 && statuses[room.id] !== 'queued' ? ' · queued' : ''}
                      {' · '}
                      {room.kind === 'dm' ? 'Private' : `${room.member_bot_ids.length} bots`}
                    </Text>
                  }
                />
              ))}
            </CardGrid>
          )}
        </VStack>
      </VStack>
    </Layout>
  )
}
