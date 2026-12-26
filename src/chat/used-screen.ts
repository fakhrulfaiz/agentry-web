/** The screen an agent worked on last in a chat: its own desktop, or a window of the person's own computer. */
import type { MessageView } from './reducer'

export type UsedScreen = { kind: 'desktop' } | { kind: 'window'; window: string }

const WINDOW_TOOL = /^mcp__computer(?:_\d+)?__computer_(?!list$)\w+$/u

/** `key` is the call it came from, so that a later choice of the person can be told from it. */
export function usedScreen(items: readonly MessageView[]): { key: string; screen: UsedScreen } | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!
    // A call that failed was perhaps not allowed; one that runs may still wait for the person's answer.
    if (item.kind !== 'tool' || item.status !== 'done') continue
    if (item.name.startsWith('mcp__desktop__')) return { key: item.callId, screen: { kind: 'desktop' } }
    if (!WINDOW_TOOL.test(item.name)) continue
    let args = item.args
    if (typeof args === 'string') { try { args = JSON.parse(args) } catch { continue } }
    const window = (args as { window?: unknown } | null)?.window
    if (typeof window === 'string') return { key: item.callId, screen: { kind: 'window', window } }
  }
  return null
}
