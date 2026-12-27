/** Plain-words helpers for Settings → Usage (spend, tokens, ranges and limits). */

/** "$3.42"; sub-cent amounts say "<$0.01" so a real cost never reads as zero. */
export function money(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return '—'
  if (usd > 0 && usd < 0.01) return '<$0.01'
  return `$${usd.toFixed(2)}`
}

/** The headline amount: small sums keep two significant digits ("$0.0010") so a real cost never reads as zero. */
export function preciseMoney(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return '—'
  if (usd > 0 && usd < 0.01) return `$${usd.toPrecision(2)}`
  return `$${usd.toFixed(2)}`
}

/** "12.4k", "1.2M"; plain digits below a thousand. */
export function tokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`
  return String(count)
}

export type UsageRange = 'today' | '7d' | 'month' | 'last-month' | '30d'

export const USAGE_RANGES: ReadonlyArray<{ id: UsageRange; label: string; previous: string }> = [
  { id: 'today', label: 'Today', previous: 'yesterday' },
  { id: '7d', label: 'Last 7 days', previous: 'the 7 days before' },
  { id: 'month', label: 'This month', previous: 'the same days last month' },
  { id: 'last-month', label: 'Last month', previous: 'the month before' },
  { id: '30d', label: 'Last 30 days', previous: 'the 30 days before' },
]

const day = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** The `from`/`to` days (inclusive, local dates) a range covers. */
export function rangeDates(range: UsageRange, now: Date = new Date()): { from: string; to: string } {
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()
  if (range === 'today') return { from: day(now), to: day(now) }
  if (range === '7d') return { from: day(new Date(y, m, d - 6)), to: day(now) }
  if (range === '30d') return { from: day(new Date(y, m, d - 29)), to: day(now) }
  if (range === 'month') return { from: day(new Date(y, m, 1)), to: day(now) }
  return { from: day(new Date(y, m - 1, 1)), to: day(new Date(y, m, 0)) }
}

/** Like `rangeDates`, on UTC days and months: the ones the API applies the limits on. */
export function utcRangeDates(range: 'today' | 'month', now: Date = new Date()): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10)
  return { from: range === 'today' ? to : `${to.slice(0, 8)}01`, to }
}

/** "Resets 8:00 AM": when the daily or monthly limit starts again (the next UTC midnight or month), in local time. */
export function limitReset(period: 'daily' | 'monthly', now: Date = new Date()): string {
  const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()]
  const at = new Date(period === 'daily' ? Date.UTC(y, m, d + 1) : Date.UTC(y, m + 1, 1))
  const time: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }
  return `Resets ${at.toLocaleString(undefined, period === 'daily' ? time : { month: 'short', day: 'numeric', ...time })}`
}

/** The stretch just before a range, the same length, to compare against. */
export function previousDates(range: UsageRange, now: Date = new Date()): { from: string; to: string } {
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()
  if (range === 'today') return { from: day(new Date(y, m, d - 1)), to: day(new Date(y, m, d - 1)) }
  if (range === '7d') return { from: day(new Date(y, m, d - 13)), to: day(new Date(y, m, d - 7)) }
  if (range === '30d') return { from: day(new Date(y, m, d - 59)), to: day(new Date(y, m, d - 30)) }
  if (range === 'month') return { from: day(new Date(y, m - 1, 1)), to: day(new Date(y, m - 1, Math.min(d, new Date(y, m, 0).getDate()))) }
  return { from: day(new Date(y, m - 2, 1)), to: day(new Date(y, m - 1, 0)) }
}

/** "+12%" or "−40%" against the earlier stretch; null when there is nothing to compare against. */
export function change(now: number, before: number): { text: string; isUp: boolean } | null {
  if (before <= 0) return null
  const ratio = (now - before) / before
  return { text: `${ratio >= 0 ? '+' : '−'}${Math.round(Math.abs(ratio) * 100)}%`, isUp: ratio >= 0 }
}

/** "62%", "<1%", or "—" when the whole is zero. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return '—'
  const value = part / whole
  return value > 0 && value < 0.01 ? '<1%' : `${Math.round(value * 100)}%`
}

/** "80%" from a 0..1 fraction. */
export const percent = (fraction: number) => `${Math.round(fraction * 100)}%`
