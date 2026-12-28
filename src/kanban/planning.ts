/** Labels, due days and search on the board. Pure; imports nothing from the bots. */
import type { KanbanCard } from '@/api/types'

const COLORS = ['blue', 'green', 'purple', 'pink', 'yellow', 'cyan'] as const
export type LabelColor = (typeof COLORS)[number]

export const MAX_LABELS = 10
export const MAX_LABEL_LENGTH = 30

/** A label keeps its colour everywhere: it comes from the word. Red and orange stay free for what needs you. */
export function labelColor(label: string): LabelColor {
  let sum = 7
  for (const letter of label.toLowerCase()) sum = (sum * 71 + letter.codePointAt(0)!) % 9973
  return COLORS[sum % COLORS.length]!
}

/** Every label on the cards, once whatever its capitals, by name. */
export function labelsOf(cards: readonly KanbanCard[]): string[] {
  const found = new Map<string, string>()
  for (const label of cards.flatMap(c => c.labels ?? [])) if (!found.has(label.toLowerCase())) found.set(label.toLowerCase(), label)
  return [...found.values()].sort((a, b) => a.localeCompare(b))
}

export function hasLabel(card: KanbanCard, label: string): boolean {
  return (card.labels ?? []).some(one => one.toLowerCase() === label.toLowerCase())
}

/** Whether every word is somewhere in the card: title, text, labels, comments or results. The API's `q` does the same. */
export function matchesSearch(card: KanbanCard, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/u).filter(Boolean)
  if (words.length === 0) return true
  const text = [card.title, card.body, ...(card.labels ?? []), ...card.comments.map(c => c.text), ...card.runs.map(r => r.summary ?? '')].join('\n').toLowerCase()
  return words.every(word => text.includes(word))
}

/** This person's day as `YYYY-MM-DD`. */
export function dayOf(date: Date): string {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

/** The due day in words, and whether it has passed; `null` without one or when the card is finished. */
export function dueWords(card: KanbanCard, now = new Date()): { text: string; isLate: boolean } | null {
  const day = card.due_on
  if (day == null || card.status === 'done' || card.status === 'archived') return null
  const today = dayOf(now)
  const tomorrow = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  if (day === today) return { text: 'Due today', isLate: false }
  if (day === tomorrow) return { text: 'Due tomorrow', isLate: false }
  const date = new Date(`${day}T00:00:00`)
  const words = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
  return day < today ? { text: `Late, due ${words}`, isLate: true } : { text: `Due ${words}`, isLate: false }
}

/** Higher priority, then the earlier due day (none is last), then the older card: the order in which cards are started. */
export function byUrgency(a: KanbanCard, b: KanbanCard): number {
  const [one, two] = [a.due_on ?? '9999', b.due_on ?? '9999']
  return b.priority - a.priority || (one < two ? -1 : one > two ? 1 : a.created_at - b.created_at)
}
