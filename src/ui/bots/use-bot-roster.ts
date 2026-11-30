'use client'

/**
 * The shared bot/room roster: one load of contacts, rooms and the live needs
 * behind them, with status words derived once so the launcher and sidebar agree.
 */
import { useCallback, useEffect, useState } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import type { Bot, Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { collectNeeds, type Need } from './NeedsYouPanel'
import { roomStatus, type RoomStatus } from './room-status'

export interface BotRosterState {
  bots: Bot[]
  rooms: Room[]
  statusByRoomId: Record<string, RoomStatus>
  queuedByRoomId: Record<string, number>
  needs: Need[]
  loaded: boolean
  error: string | null
  refresh(): Promise<void>
}

type RosterData = Omit<BotRosterState, 'refresh'>

const EMPTY: RosterData = {
  bots: [],
  rooms: [],
  statusByRoomId: {},
  queuedByRoomId: {},
  needs: [],
  loaded: false,
  error: null,
}

export function useBotRoster(): BotRosterState {
  const [data, setData] = useState<RosterData>(EMPTY)

  const load = useCallback(async () => {
    try {
      const snapshot = await collectNeeds()
      const statusByRoomId: Record<string, RoomStatus> = {}
      for (const room of snapshot.rooms) {
        const activeId = room.active_bot_id ?? room.lead_bot_id ?? room.member_bot_ids[0]
        const active = snapshot.bots.find((bot) => bot.id === activeId)
        statusByRoomId[room.id] = roomStatus({
          busy: room.busy,
          queued: snapshot.queued.get(room.id) ?? 0,
          needsYou: snapshot.needs.some((need) => need.roomId === room.id),
          activePresence: active?.presence ?? 'available',
        })
      }
      setData({
        bots: snapshot.bots,
        rooms: snapshot.rooms,
        statusByRoomId,
        queuedByRoomId: Object.fromEntries(snapshot.queued),
        needs: snapshot.needs,
        loaded: true,
        error: null,
      })
    } catch (err) {
      if (isSignedOut(err)) {
        goToLogin()
        return
      }
      setData((prev) => ({ ...prev, error: err instanceof ApiError ? err.message : 'Could not load your bots.' }))
    } finally {
      setData((prev) => ({ ...prev, loaded: true }))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return { ...data, refresh: load }
}
