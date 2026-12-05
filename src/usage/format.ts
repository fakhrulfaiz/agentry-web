/** Plain-words helpers for the Usage page and the limits settings. */
import type { UsageReport } from '@/api/types'

/** "$3.42"; sub-cent amounts say "<$0.01" so a real cost never reads as zero. */
export function money(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return '—'
  if (usd > 0 && usd < 0.01) return '<$0.01'
  return `$${usd.toFixed(2)}`
}

/** "12.4k", "1.2M"; plain digits below a thousand. */
export function tokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`
  return String(count)
}

export type UsageRange = 'today' | '7d' | 'month' | 'last-month'

export const USAGE_RANGES: ReadonlyArray<{ id: UsageRange; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
]

const day = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** The `from`/`to` days (inclusive, local dates) a range covers. */
export function rangeDates(range: UsageRange, now: Date = new Date()): { from: string; to: string } {
  const y = now.getFullYear()
  const m = now.getMonth()
  if (range === 'today') return { from: day(now), to: day(now) }
  if (range === '7d') return { from: day(new Date(y, m, now.getDate() - 6)), to: day(now) }
  if (range === 'month') return { from: day(new Date(y, m, 1)), to: day(now) }
  return { from: day(new Date(y, m - 1, 1)), to: day(new Date(y, m, 0)) }
}

/** The page's answer: "$3.42 this month · $0.61 today". */
export function usageHeadline(month: UsageReport | null, today: UsageReport | null): string {
  if (month === null) return ''
  const parts = [`${money(month.total.cost_usd)} this month`]
  if (today !== null) parts.push(`${money(today.total.cost_usd)} today`)
  return parts.join(' · ')
}

/** "80%" from a 0..1 fraction. */
export const percent = (fraction: number) => `${Math.round(fraction * 100)}%`
