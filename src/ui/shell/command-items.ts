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
    /** A piece of the message or step that matched, and whose it is. */
    said?: { by: 'user' | 'assistant' | 'step'; text: string }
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

/** The words and `"words together"` of a search as the API reads them, without the signs around them. */
const termsOf = (query: string): string[] => [...new Set([...query.matchAll(/"([^"]*)"|(\S+)/gu)]
  .map((match) => fold(match[1] ?? match[2] ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s+/gu, ' ')).filter((term) => term !== ''))]

/** `text` cut into parts, those that a word of `query` is found in marked. */
export function marked(text: string, query: string): { text: string; isMatch: boolean }[] {
  const letters = [...text]
  // Folding can drop or add letters, so each folded letter remembers where it came from.
  const from: number[] = []
  const folded = letters.map((letter, at) => { const plain = fold(letter); for (let i = 0; i < plain.length; i++) from.push(at); return plain }).join('')
  const hit = new Set<number>()
  for (const term of termsOf(query)) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) for (let i = at; i < at + term.length; i++) hit.add(from[i]!)
  }
  const parts: { text: string; isMatch: boolean }[] = []
  letters.forEach((letter, at) => {
    const last = parts.at(-1)
    if (last !== undefined && last.isMatch === hit.has(at)) last.text += letter
    else parts.push({ text: letter, isMatch: hit.has(at) })
  })
  return parts
}
