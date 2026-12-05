'use client'

/** One quiet bar per day (cost against the busiest day) for the Usage page; days with no cost show an empty bar. */
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import type { UsageRow } from '@/api/types'
import { money } from '@/usage/format'

const styles = stylex.create({
  bar: { flexGrow: 1, minInlineSize: 0 },
  // One line, one width, so every bar starts at the same place.
  day: { flexShrink: 0, inlineSize: '7rem', whiteSpace: 'nowrap' },
})

/** "Fri 5 Dec" from a `YYYY-MM-DD` key; other keys are shown as given. */
function dayLabel(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (match === null) return key
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', month: 'short' }).format(date)
}

export function DayBars({ rows }: { rows: readonly UsageRow[] }) {
  const peak = Math.max(0, ...rows.map((row) => row.cost_usd ?? 0))
  return (
    <List aria-label="Cost per day" density="compact" hasDividers>
      {rows.map((row) => (
        <ListItem
          key={row.key}
          label={<HStack gap={3} vAlign="center"><Text xstyle={styles.day}>{dayLabel(row.key)}</Text><ProgressBar label={`${dayLabel(row.key)} cost`} isLabelHidden value={peak === 0 ? 0 : (row.cost_usd ?? 0)} max={peak === 0 ? 1 : peak} xstyle={styles.bar} /></HStack>}
          endContent={<Text type="supporting" color="secondary">{money(row.cost_usd ?? 0)}</Text>}
        />
      ))}
    </List>
  )
}
