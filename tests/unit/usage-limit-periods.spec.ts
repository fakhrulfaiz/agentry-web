import { describe, expect, it } from 'vitest'
import { limitReset, utcRangeDates } from '@/usage/format'

// 23:30 UTC on the last day of the year: already the next year east of UTC.
const now = new Date('2026-12-31T23:30:00Z')
const local = (iso: string, month: boolean) => new Date(iso).toLocaleString(undefined, { ...(month ? { month: 'short', day: 'numeric' } as const : {}), hour: 'numeric', minute: '2-digit' })

describe('limit periods', () => {
  it('counts UTC days and months', () => {
    expect(utcRangeDates('today', now)).toEqual({ from: '2026-12-31', to: '2026-12-31' })
    expect(utcRangeDates('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('says when each limit resets, in local time', () => {
    expect(limitReset('daily', now)).toBe(`Resets ${local('2027-01-01T00:00:00Z', false)}`)
    expect(limitReset('monthly', new Date('2026-12-10T05:00:00Z'))).toBe(`Resets ${local('2027-01-01T00:00:00Z', true)}`)
  })
})
