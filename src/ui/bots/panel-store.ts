/** Which bot panel is docked beside the chat. One store, so the sidebar and the header open the same slot. */
import { useSyncExternalStore } from 'react'

export type BotPanelView = 'details' | 'inbox' | 'watch' | null

let view: BotPanelView = null
const listeners = new Set<() => void>()

function set(next: BotPanelView) {
  if (next === view) return
  view = next
  for (const listener of listeners) listener()
}

export const botPanel = {
  open: (next: Exclude<BotPanelView, null>) => set(next),
  toggle: (next: Exclude<BotPanelView, null>) => set(view === next ? null : next),
  close: () => set(null),
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useBotPanelView(): BotPanelView {
  return useSyncExternalStore(subscribe, () => view, () => null)
}
