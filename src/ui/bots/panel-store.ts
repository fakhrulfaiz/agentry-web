/** Which bot panel is docked beside the chat. One store, so the sidebar and the header open the same slot. */
import { useSyncExternalStore } from 'react'

import type { BotReplay } from '@/api/types'

export type BotPanelView = 'details' | 'inbox' | 'watch' | 'replay' | 'about' | null

/** The replay the docked player shows, with the bot it belongs to. */
export interface OpenReplay { botId: string; botName: string; replay: BotReplay }

let view: BotPanelView = null
let replayOpen: OpenReplay | null = null
const listeners = new Set<() => void>()

function set(next: BotPanelView) {
  if (next === view) return
  view = next
  for (const listener of listeners) listener()
}

export const botPanel = {
  open: (next: Exclude<BotPanelView, null | 'replay'>) => set(next),
  /** Opens (or switches) the replay player. */
  openReplay: (next: OpenReplay) => {
    replayOpen = next
    if (view === 'replay') { for (const listener of listeners) listener() } else set('replay')
  },
  toggle: (next: Exclude<BotPanelView, null | 'replay'>) => set(view === next ? null : next),
  close: () => set(null),
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useBotPanelView(): BotPanelView {
  return useSyncExternalStore(subscribe, () => view, () => null)
}

const replaySnapshot = () => replayOpen

export function useOpenReplay(): OpenReplay | null {
  return useSyncExternalStore(subscribe, replaySnapshot, () => null)
}
