import { describe, expect, it } from 'vitest'
import { dividerLabel, needsDivider, relativeTime } from '@/ui/bots/room-time'

const now = new Date('2026-11-30T12:00:00Z')

describe('relativeTime', () => {
  it('shortens recent activity into now, minutes and hours', () => {
    expect(relativeTime('2026-11-30T11:59:30Z', now, 'UTC')).toBe('now')
    expect(relativeTime('2026-11-30T11:55:00Z', now, 'UTC')).toBe('5m')
    expect(relativeTime('2026-11-30T09:00:00Z', now, 'UTC')).toBe('3h')
  })

  it('uses a weekday this week and a date beyond it', () => {
    expect(relativeTime('2026-11-27T09:00:00Z', now, 'UTC')).toBe('Fri')
    expect(relativeTime('2026-11-03T09:00:00Z', now, 'UTC')).toBe('Nov 3')
  })

  it('has no label for missing or unparsable times', () => {
    expect(relativeTime('', now, 'UTC')).toBe('')
    expect(relativeTime('not a date', now, 'UTC')).toBe('')
  })
})

describe('dividerLabel', () => {
  it('names the weekday and time this week, and the date beyond it', () => {
    expect(dividerLabel('2026-11-30T06:00:00Z', now, 'UTC')).toBe('Monday 6:00 AM')
    expect(dividerLabel('2026-11-03T06:00:00Z', now, 'UTC')).toBe('Nov 3, 6:00 AM')
  })

  it('has no label for missing or unparsable times', () => {
    expect(dividerLabel('', now, 'UTC')).toBe('')
    expect(dividerLabel('not a date', now, 'UTC')).toBe('')
  })
})

describe('needsDivider', () => {
  it('starts a group at the first dated line and after a gap over an hour', () => {
    expect(needsDivider(undefined, '2026-11-30T06:00:00Z')).toBe(true)
    expect(needsDivider('2026-11-30T06:00:00Z', '2026-11-30T06:30:00Z')).toBe(false)
    expect(needsDivider('2026-11-30T06:00:00Z', '2026-11-30T07:00:01Z')).toBe(true)
  })

  it('does not divide on an empty or unparsable line time', () => {
    expect(needsDivider('2026-11-30T06:00:00Z', '')).toBe(false)
    expect(needsDivider('2026-11-30T06:00:00Z', 'not a date')).toBe(false)
  })
})
