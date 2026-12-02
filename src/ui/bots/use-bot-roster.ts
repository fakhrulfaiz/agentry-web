'use client'

/**
 * The shared bot/room roster: one load of contacts, rooms and the live needs
 * behind them, with status words derived once so the launcher and sidebar agree.
 */
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotDepartment, Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { announceBotRosterChanged, BOT_ROSTER_CHANGED } from './bot-roster-events'
import { collectNeeds, type Need } from './NeedsYouPanel'
import { loadRoutineLabels } from './routine-labels'
import { roomStatus, type RoomStatus } from './room-status'

export interface BotRosterState {
  bots: Bot[]
  departments: BotDepartment[]
  rooms: Room[]
  statusByRoomId: Record<string, RoomStatus>
  queuedByRoomId: Record<string, number>
  lastAtByRoomId: Record<string, string>
  routineByBotId: Record<string, string>
  needs: Need[]
  loaded: boolean
  error: string | null
  refresh(): Promise<void>
}

type RosterData = Omit<BotRosterState, 'refresh'>

const EMPTY: RosterData = {
  bots: [],
  departments: [],
  rooms: [],
  statusByRoomId: {},
  queuedByRoomId: {},
  lastAtByRoomId: {},
  routineByBotId: {},
  needs: [],
  loaded: false,
  error: null,
}

let lastData: RosterData = EMPTY
let inFlight: Promise<RosterData> | null = null

async function readRoster(): Promise<RosterData> {
  try {
    const snapshot = await collectNeeds()
    let departments: BotDepartment[] = []
    try {
      departments = (await api.listBotDepartments()).data
    } catch {
      // Folders are optional; the roster works without them.
    }
    let routineByBotId: Record<string, string> = {}
    try {
      routineByBotId = await loadRoutineLabels(snapshot.bots)
    } catch {
      // Routine copy is optional; it must never turn into a roster error.
    }
    const statusByRoomId: Record<string, RoomStatus> = {}
    for (const room of snapshot.rooms) {
      const activeId = room.member_bot_ids[0]
      const active = snapshot.bots.find((bot) => bot.id === activeId)
      statusByRoomId[room.id] = roomStatus({
        busy: room.busy,
        queued: snapshot.queued.get(room.id) ?? 0,
        needsYou: snapshot.needs.some((need) => need.roomId === room.id),
        activePresence: active?.presence ?? 'available',
      })
    }
    lastData = {
      bots: snapshot.bots,
      departments,
      rooms: snapshot.rooms,
      statusByRoomId,
      queuedByRoomId: Object.fromEntries(snapshot.queued),
      lastAtByRoomId: Object.fromEntries(snapshot.lastAt),
      routineByBotId,
      needs: snapshot.needs,
      loaded: true,
      error: null,
    }
  } catch (err) {
    if (isSignedOut(err)) {
      goToLogin()
      return lastData
    }
    lastData = { ...lastData, error: err instanceof ApiError ? err.message : 'Could not load your bots.' }
  } finally {
    lastData = { ...lastData, loaded: true }
  }
  return lastData
}

/** One outstanding read serves every mounted consumer and every refresh request. */
function loadRoster(): Promise<RosterData> {
  if (inFlight !== null) return inFlight
  let wrapped: Promise<RosterData>
  const pending = readRoster().finally(() => {
    if (inFlight === wrapped) inFlight = null
  })
  wrapped = pending
  inFlight = wrapped
  return wrapped
}

export function useBotRoster(): BotRosterState {
  const [data, setData] = useState<RosterData>(EMPTY)

  const load = useCallback(async () => {
    setData(await loadRoster())
  }, [])

  useEffect(() => {
    void load()
    const onChange = () => { void load() }
    window.addEventListener(BOT_ROSTER_CHANGED, onChange)
    return () => window.removeEventListener(BOT_ROSTER_CHANGED, onChange)
  }, [load])

  const refresh = useCallback(async () => {
    announceBotRosterChanged()
    await load()
  }, [load])

  return { ...data, refresh }
}
