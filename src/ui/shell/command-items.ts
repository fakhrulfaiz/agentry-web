/** What the Ctrl+K menu offers and how it finds it. Pure: the menu itself is `CommandMenu.tsx`. */
import type { ComponentType, SVGProps } from 'react'
import type { FoundChat } from '@/api/types'

export interface CommandItem {
  id: string
  label: string
  auxiliaryData: {
    group: string
    href?: string
    /** Instead of `href`: something to do. */
    run?: () => void
    icon?: ComponentType<SVGProps<SVGSVGElement>>
    /** Other words that find it. */
    words?: readonly string[]
    /** A piece of the message that matched, and who wrote it. */
    said?: { by: 'user' | 'assistant'; text: string }
    /** Unix seconds. */
    at?: number
  }
}

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const wordsOf = (query: string): string[] => [...new Set(fold(query).match(/[\p{L}\p{N}]+/gu) ?? [])]

/** The items whose name or other words have every word of `query` at the start of a word; names that start with it come first. */
export function matching(items: readonly CommandItem[], query: string): CommandItem[] {
  const words = wordsOf(query)
  if (words.length === 0) return []
  const starts = (text: string) => { const own = wordsOf(text); return words.every((word) => own.some((candidate) => candidate.startsWith(word))) }
  const rank = (item: CommandItem): number => (fold(item.label).startsWith(fold(query.trim())) ? 0 : starts(item.label) ? 1 : (item.auxiliaryData.words ?? []).some(starts) ? 2 : 3)
  return items.map((item) => ({ item, at: rank(item) })).filter(({ at }) => at < 3).sort((a, b) => a.at - b.at).map(({ item }) => item)
}

/** The address of a chat that was found; a bot's chat opens in Bot mode. */
export function foundHref(chat: Pick<FoundChat, 'session_id' | 'bot_id' | 'room_id'>): string {
  if (chat.bot_id === null) return `/c/${encodeURIComponent(chat.session_id)}`
  return `/bots/${encodeURIComponent(chat.bot_id)}${chat.room_id === null ? '' : `?chat=${encodeURIComponent(chat.room_id)}`}`
}

/** `text` cut into parts, those that begin with a word of `query` marked. */
export function marked(text: string, query: string): { text: string; isMatch: boolean }[] {
  const words = wordsOf(query)
  const parts: { text: string; isMatch: boolean }[] = []
  for (const piece of text.split(/([\p{L}\p{N}\p{M}]+)/u)) {
    if (piece === '') continue
    const isMatch = words.some((word) => fold(piece).startsWith(word))
    const last = parts.at(-1)
    if (last !== undefined && last.isMatch === isMatch) last.text += piece
    else parts.push({ text: piece, isMatch })
  }
  return parts
}
