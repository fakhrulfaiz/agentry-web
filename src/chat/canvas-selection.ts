/** What the person has selected in the open spreadsheet or document, for the composer to send along with a message. */
import { useSyncExternalStore } from 'react'

export interface CanvasSelection {
  /** Short name for the chip. */
  label: string
  /** What goes under the message (so a new chat is still named after the message), as a Markdown quote. */
  quote: string
}

const TEXT_MAX = 2000
const LABEL_MAX = 40

/** Null for one cell: a sheet always has a cell active, so only a dragged range says the person picked something. */
export function cellsSelection(sheet: string, range: string): CanvasSelection | null {
  const [from, to] = range.split(':')
  if (to === undefined || from === to) return null
  const where = `${sheet}!${range}`
  return { label: where, quote: `> Selected: ${where}` }
}

/** Null for a selection with no words in it. */
export function textSelection(raw: string): CanvasSelection | null {
  // Univer marks paragraphs with \r and tables and blocks with other control characters.
  const text = raw.replace(/\r/gu, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/gu, '').replace(/\n{2,}/gu, '\n').trim()
  if (text === '') return null
  const line = text.replace(/\s+/gu, ' ')
  const cut = text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}…` : text
  return {
    label: line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX)}…` : line,
    quote: ['> Selected in the document:', ...cut.split('\n').map((l) => `> ${l}`)].join('\n'),
  }
}

let current: CanvasSelection | null = null
const listeners = new Set<() => void>()

export function setCanvasSelection(next: CanvasSelection | null): void {
  if (next?.quote === current?.quote) return
  current = next
  for (const listener of listeners) listener()
}

export const clearCanvasSelection = (): void => setCanvasSelection(null)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useCanvasSelection(): CanvasSelection | null {
  return useSyncExternalStore(subscribe, () => current, () => null)
}
