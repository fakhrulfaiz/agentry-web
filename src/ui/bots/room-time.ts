const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function parse(iso: string): Date | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

function format(date: Date, options: Intl.DateTimeFormatOptions, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(date)
}

/** Short label for a room's last activity, e.g. `5m`, `Fri` or `Nov 3`. */
export function relativeTime(iso: string, now: Date, timeZone?: string): string {
  const date = parse(iso)
  if (!date) return ''
  const elapsed = now.getTime() - date.getTime()
  if (elapsed < MINUTE) return 'now'
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`
  if (elapsed < 7 * DAY) return format(date, { weekday: 'short' }, timeZone)
  return format(date, { month: 'short', day: 'numeric' }, timeZone)
}

/** Centred transcript divider, e.g. `Monday 6:00 AM` or `Nov 3, 6:00 AM`. */
export function dividerLabel(iso: string, now: Date, timeZone?: string): string {
  const date = parse(iso)
  if (!date) return ''
  const time = format(date, { hour: 'numeric', minute: '2-digit' }, timeZone).replace(/[\u202f\u00a0]/g, ' ')
  const day = format(date, { weekday: 'long' }, timeZone)
  const recent = now.getTime() - date.getTime() < 7 * DAY
  return recent ? `${day} ${time}` : `${format(date, { month: 'short', day: 'numeric' }, timeZone)}, ${time}`
}

/** Whether a transcript line starts a new group after a gap of more than an hour. */
export function needsDivider(previousIso: string | undefined, iso: string): boolean {
  const date = parse(iso)
  if (!date) return false
  if (!previousIso) return true
  const previous = parse(previousIso)
  if (!previous) return true
  return Math.abs(date.getTime() - previous.getTime()) > HOUR
}
