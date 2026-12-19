/** A text with `{{…}}` references, as the parts a field shows: plain text and chips. */

export type Segment = { text: string } | { reference: string }

const REFERENCE = /(\{\{[^{}]+?\}\})/

export const segments = (value: string): Segment[] =>
  value.split(REFERENCE).filter((part) => part !== '').map((part) => (REFERENCE.test(part) ? { reference: part } : { text: part }))

/** Names a reference may start with that are not steps. */
const BUILT_IN: Record<string, string> = { input: 'Input', item: 'Item', index: 'Index' }

export interface Chip {
  step: string
  /** The field inside the step's result; `''` for the whole of it. */
  path: string
  /** Whether that step is there to read from. */
  known: boolean
}

export function chipOf(reference: string, names: readonly string[]): Chip {
  const inner = reference.slice(2, -2).trim()
  if (inner.startsWith('secret:')) return { step: 'Secret', path: inner.slice(7).trim(), known: true }
  // A step's name may hold dots: the longest one that fits wins.
  const name = [...names, ...Object.keys(BUILT_IN)].filter((n) => inner === n || inner.startsWith(`${n}.`)).sort((a, b) => b.length - a.length)[0]
  if (name !== undefined) return { step: names.includes(name) ? name : BUILT_IN[name]!, path: inner.slice(name.length + 1), known: true }
  const dot = inner.indexOf('.')
  return { step: dot < 0 ? inner : inner.slice(0, dot), path: dot < 0 ? '' : inner.slice(dot + 1), known: false }
}

/** For one-line summaries, where chips cannot be drawn. */
export const readable = (value: string): string =>
  segments(value).map((part) => ('text' in part ? part.text : `[${part.reference.slice(2, -2).trim().replace('.', ' › ')}]`)).join('')

export type FieldType = 'text' | 'number' | 'boolean' | 'list' | 'object' | 'date' | 'empty'

export function typeOf(value: string): FieldType {
  if (value === '') return 'empty'
  if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) return 'date'
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return 'text'
  }
  if (Array.isArray(parsed)) return 'list'
  if (parsed === null) return 'empty'
  return typeof parsed === 'number' ? 'number' : typeof parsed === 'boolean' ? 'boolean' : typeof parsed === 'object' ? 'object' : 'text'
}
