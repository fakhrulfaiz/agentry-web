'use client'

/**
 * Which screen shows beside a bot's chat: its own desktop or browser, or a window of the person's own computer. The newest
 * choice counts, the person's (remembered in this browser) or the bot's, which is the screen it worked on last. A whole
 * screen shows only when the person picks it. The bot never gets it, only which computer is meant.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Bot, OwnComputer, Room, RoomScreen, SharedWindow } from '@/api/types'
import { usePanelConversation } from '@/chat/panel-data'
import { useOwnComputers } from '@/computers/use-own-computers'
import { allShared } from '@/ui/computers/window-screen'
import { computerOf } from './computer'
import { useBotPanelView } from './panel-store'
import { chatHref } from './room-navigation'

export const DESKTOP = 'desktop'
export const BROWSER = 'browser'

/** `after`: the bot's newest call when the person chose; a newer one counts more. */
interface Choice { id: string; after: string | null }

export interface BotScreenOption { id: string; computer?: OwnComputer; window?: SharedWindow }

const KEY = 'agentry_bot_screens'
const NOTHING: Record<string, Choice> = {}
let choices: Record<string, Choice> | null = null
const listeners = new Set<() => void>()

function read(): Record<string, Choice> {
  if (choices === null) {
    try { choices = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, Choice> } catch { choices = {} }
  }
  return choices
}
function choose(botId: string, choice: Choice): void {
  choices = { ...read(), [botId]: choice }
  try { window.localStorage.setItem(KEY, JSON.stringify(choices)) } catch { /* only for this tab then */ }
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

const NOBODY: ReadonlySet<string> = new Set()
/** Bots whose chat, as last seen in this tab, is on a computer of the person. */
let onYours = NOBODY
export function noteScreen(botId: string, isYours: boolean): void {
  if (onYours.has(botId) === isYours) return
  onYours = new Set(isYours ? [...onYours, botId] : [...onYours].filter((id) => id !== botId))
  for (const listener of listeners) listener()
}
export const useBotsOnYours = (): ReadonlySet<string> => useSyncExternalStore(subscribe, () => onYours, () => NOBODY)

/** Bots that need no small picture of their desktop in a list: they are on another screen, or theirs is open beside the chat. */
export function useNoPicture(pathname: string | null, botIds: readonly string[]): ReadonlySet<string> {
  const yours = useBotsOnYours()
  const isOpen = useBotPanelView() === 'watch'
  const shown = isOpen ? botIds.find((id) => chatHref(id) === pathname) : undefined
  return shown === undefined ? yours : new Set([...yours, shown])
}

/** For tests. */
export function forgetBotScreens(): void { choices = null; onYours = NOBODY }

/** Whether the bot went on with a window of the computer whose whole screen the person watches: they see it there already. */
function isOnIt(options: readonly BotScreenOption[], chosen: BotScreenOption | undefined, usedId: string): boolean {
  if (chosen?.window?.isScreen !== true || usedId === DESKTOP) return false
  const used = options.find((one) => one.id === usedId)
  return used === undefined || used.computer?.id === chosen.computer?.id
}

/** What to show. */
export function pickScreen(options: readonly BotScreenOption[], choice: Choice | undefined, used: { key: string; id: string } | null): BotScreenOption | undefined {
  const chosen = options.find((one) => one.id === choice?.id)
  if (chosen !== undefined && (used === null || choice?.after === used.key || isOnIt(options, chosen, used.id))) return chosen
  const own = options.filter((one) => one.window?.isScreen !== true)
  return own.find((one) => one.id === used?.id) ?? own.find((one) => one.window?.minimized !== true) ?? own[0]
}

/** What a message tells the bot about the screen of the chat; nothing for its own browser. */
export function screenForMessage(chosen: BotScreenOption | undefined): RoomScreen | undefined {
  if (chosen === undefined || chosen.id === BROWSER) return undefined
  if (chosen.window === undefined) return { kind: 'desktop' }
  const computer = chosen.computer!.name
  return chosen.window.isScreen === true ? { kind: 'computer', computer } : { kind: 'window', window: chosen.window.id, title: chosen.window.title, computer }
}

export function useBotScreen(bot: Bot | undefined, room: Pick<Room, 'computer'> | null, hasSession: boolean, everyMs: number, isOpen = false) {
  const { list } = useOwnComputers(everyMs)
  const { usedScreen: last = null } = usePanelConversation()
  const choice = useSyncExternalStore(subscribe, read, () => NOTHING)[bot?.id ?? '']
  // A chat that picked its own sandbox is not on the bot's desktop.
  const hasDesktop = bot !== undefined && computerOf(bot).kind === 'desktop' && (room?.computer ?? null) === null
  const options = useMemo<BotScreenOption[]>(() => [
    ...(hasDesktop ? [{ id: DESKTOP }] : hasSession ? [{ id: BROWSER }] : []),
    ...(list?.data ?? []).filter((computer) => computer.connected).flatMap((computer) => allShared(computer).map((window) => ({ id: window.id, computer, window }))),
  ], [hasDesktop, hasSession, list])
  const used = last === null ? null : { key: last.key, id: last.screen.kind === 'desktop' ? DESKTOP : last.screen.window }
  const current = pickScreen(options, choice, used)
  const after = used?.key ?? null
  const botId = bot?.id
  const pick = useCallback((id: string) => { if (botId !== undefined) choose(botId, { id, after }) }, [botId, after])
  const isYours = current?.window !== undefined
  useEffect(() => { if (botId !== undefined && list !== null) noteScreen(botId, isYours) }, [botId, isYours, list])
  /** The bot works on the screen that is open; with the panel closed it decides itself. */
  const forMessage = isOpen ? screenForMessage(current) : undefined
  /** Computers with nothing to choose now: they are named all the same, with the reason. */
  const without = (list?.data ?? []).filter((computer) => !computer.connected || allShared(computer).length === 0)
  return { options, without, current, pick, hasDesktop, hasComputers: (list?.data ?? []).length > 0, forMessage }
}
