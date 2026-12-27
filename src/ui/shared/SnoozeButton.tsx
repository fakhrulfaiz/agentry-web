'use client'

/** Puts a row of the Inbox to sleep until a time, or wakes it. Nothing where the API cannot keep it. No bot imports. */
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { useToast } from '@astryxdesign/core/Toast'
import { BellAlertIcon, ClockIcon } from '@heroicons/react/24/outline'
import { asleep, snooze, snoozeText, snoozeTimes, useSnoozes } from '@/inbox/snoozes'

export function SnoozeButton({ id, mark = '', name }: { id: string; /** How it looks now: when that changes, it comes back. */ mark?: string; name: string }) {
  const { list, able } = useSnoozes()
  const toast = useToast()
  if (!able) return null
  const change = (until: Date | null) => { snooze(id, until, mark).catch(() => toast({ type: 'error', body: 'That could not be saved. Try again.' })) }
  const sleep = asleep(list, id, mark)
  const now = new Date()
  if (sleep !== undefined) {
    const until = snoozeText(new Date(sleep.until), now)
    return <IconButton label={`Wake ${name}, snoozed until ${until}`} tooltip={`Back ${until}. Wake it now`} size="sm" variant="ghost" icon={<Icon icon={BellAlertIcon} size="sm" />} onClick={() => change(null)} />
  }
  return (
    <DropdownMenu
      button={{ label: `Snooze ${name}`, tooltip: 'Snooze', isIconOnly: true, size: 'sm', variant: 'ghost', icon: <Icon icon={ClockIcon} size="sm" /> }}
      items={snoozeTimes(now).map(({ label, at }) => ({ label, description: snoozeText(at, now), onClick: () => change(at) }))}
    />
  )
}
