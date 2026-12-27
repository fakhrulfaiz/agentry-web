'use client'

/**
 * The shared bot/room roster: one load of contacts, rooms and the live needs
 * behind them, with status words derived once so the launcher and sidebar agree.
 */
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotComputer, BotDepartment, Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { onSnoozes } from '@/inbox/snoozes'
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
  /** The last spoken line of each room. */
  lastTextByRoomId: Record<string, string>
  routineByBotId: Record<string, string>
  needs: Need[]
  /** What would need you, but sleeps until later. */
  snoozed: Need[]
  /** Every bot's computer and its state, from one call; empty on an API without computers. */
  computers: BotComputer[]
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
  lastTextByRoomId: {},
  routineByBotId: {},
  needs: [],
  snoozed: [],
  computers: [],
  loaded: false,
  error: null,
}

let lastData: RosterData = EMPTY
let inFlight: Promise<RosterData> | null = null
let loadedAt = 0
const ROSTER_TTL_MS = 30_000

/** For tests: clear the module cache so each case starts cold. */
export function resetBotRosterCache(): void {
  lastData = EMPTY
  inFlight = null
  loadedAt = 0
}

async function readRoster(): Promise<RosterData> {
  try {
    // Folders load alongside the rooms; routine labels start as soon as the bots are known.
    const departmentsPromise: Promise<BotDepartment[]> = (async () => {
      try {
        return (await api.listBotDepartments()).data
      } catch {
        return [] // Folders are optional; the roster works without them.
      }
    })()
    // The computers list is optional too, and one call serves every row.
    const computersPromise: Promise<BotComputer[]> = (async () => {
      try {
        return (await api.listBotComputers()).data
      } catch {
        return []
      }
    })()
    const snapshot = await collectNeeds()
    // Routine copy is optional; it must never turn into a roster error.
    const [departments, computers, routineByBotId] = await Promise.all([
      departmentsPromise,
      computersPromise,
      (async () => {
        try {
          return await loadRoutineLabels(snapshot.bots)
        } catch {
          return {} as Record<string, string>
        }
      })(),
    ])
    const statusByRoomId: Record<string, RoomStatus> = {}
    for (const room of snapshot.rooms) {
      const activeId = room.member_bot_ids[0]
      const active = snapshot.bots.find((bot) => bot.id === activeId)
      statusByRoomId[room.id] = roomStatus({
        // A bot that waits for an answer you put off is not working.
        busy: room.busy && !snapshot.snoozed.some((need) => need.roomId === room.id),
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
      lastTextByRoomId: Object.fromEntries(snapshot.lastText),
      routineByBotId,
      needs: snapshot.needs,
      snoozed: snapshot.snoozed,
      computers,
      loaded: true,
      error: null,
    }
    loadedAt = Date.now()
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
function loadRoster(force = false): Promise<RosterData> {
  if (!force && lastData.loaded && Date.now() - loadedAt < ROSTER_TTL_MS) return Promise.resolve(lastData)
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
  const [data, setData] = useState<RosterData>(() => lastData)

  const load = useCallback(async (force = false) => {
    const fresh = lastData.loaded && Date.now() - loadedAt < ROSTER_TTL_MS
    setData(await loadRoster(force))
    // A fresh cache is shown first, then revalidated so status isn't stale for long.
    if (!force && fresh) void loadRoster(true).then(setData)
  }, [])

  useEffect(() => {
    void load(false)
    const onChange = () => { void load(true) }
    window.addEventListener(BOT_ROSTER_CHANGED, onChange)
    const off = onSnoozes(onChange)
    return () => { off(); window.removeEventListener(BOT_ROSTER_CHANGED, onChange) }
  }, [load])

  const refresh = useCallback(async () => {
    announceBotRosterChanged()
    await load(true)
  }, [load])

  return { ...data, refresh }
}
