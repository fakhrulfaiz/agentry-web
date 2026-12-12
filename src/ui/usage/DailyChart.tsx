'use client'

/**
 * Spend (or tokens) per day as thin columns on one baseline, with a tooltip per day, faint gridlines at nice steps
 * and the first, middle and last dates underneath. One series, so no legend; the Breakdown's "Days" view is the table.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import type { UsageRow } from '@/api/types'
import { preciseMoney, tokens } from '@/usage/format'

export type UsageMetric = 'cost' | 'tokens'

const styles = stylex.create({
  frame: { position: 'relative', inlineSize: '100%' },
  plot: {
    position: 'relative',
    display: 'grid',
    gridAutoFlow: 'column',
    gridAutoColumns: 'minmax(0, 1fr)',
    alignItems: 'end',
    columnGap: '0.125rem',
    blockSize: '9.5rem',
    borderBlockEndWidth: '1px',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: colorVars['--color-border'],
  },
  grid: {
    position: 'absolute',
    insetInline: 0,
    borderBlockStartWidth: '1px',
    borderBlockStartStyle: 'dashed',
    borderBlockStartColor: colorVars['--color-border'],
    pointerEvents: 'none',
    zIndex: 0,
  },
  gridAt: (fromTop: number) => ({ insetBlockStart: `${fromTop}%` }),
  tick: { position: 'absolute', insetInlineStart: 0, transform: 'translateY(-115%)', pointerEvents: 'none' },
  // The hit area is the whole column, wider and taller than the mark.
  column: {
    position: 'relative',
    zIndex: 1,
    blockSize: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    cursor: 'default',
    borderRadius: radiusVars['--radius-inner'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-overlay-hover'] },
  },
  bar: {
    inlineSize: '100%',
    maxInlineSize: '1.5rem',
    backgroundColor: colorVars['--color-accent'],
    borderStartStartRadius: '0.25rem',
    borderStartEndRadius: '0.25rem',
  },
  barHeight: (percent: number) => ({ blockSize: `${percent}%` }),
  empty: { blockSize: '0.125rem', backgroundColor: colorVars['--color-border'] },
  dates: { justifyContent: 'space-between' },
})

/** 0 and up to four even steps that cover `max` (1, 2 or 5 times a power of ten). */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0]
  const raw = max / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 5, 10].find((factor) => raw / power <= factor) ?? 10) * power
  const ticks: number[] = []
  for (let value = 0; value < max + step * 0.999 && ticks.length <= 4; value += step) ticks.push(Number(value.toPrecision(12)))
  return ticks
}

/** "Fri 5 Dec" from a `YYYY-MM-DD` key. */
export function dayLabel(key: string, style: 'short' | 'long' = 'long'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (match === null) return key
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat('en-GB', style === 'long' ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }).format(date)
}

const valueOf = (row: UsageRow, metric: UsageMetric) => (metric === 'cost' ? row.cost_usd ?? 0 : row.input_tokens + row.output_tokens)
const show = (value: number, metric: UsageMetric) => (metric === 'cost' ? preciseMoney(value) : tokens(value))
/** Axis steps: "$0.0005", "$1", "12k"; no trailing zeros. */
const tickText = (value: number, metric: UsageMetric) => (metric === 'cost' ? `$${Number(value.toPrecision(2))}` : tokens(value))

export function DailyChart({ rows, metric }: { rows: readonly UsageRow[]; metric: UsageMetric }) {
  const values = rows.map((row) => valueOf(row, metric))
  const ticks = niceTicks(Math.max(0, ...values))
  const top = ticks.at(-1) ?? 0
  const middle = rows.length > 2 ? rows[Math.floor((rows.length - 1) / 2)] : undefined
  const busiest = rows.length === 0 ? null : rows[values.indexOf(Math.max(...values))]
  const summary = busiest === null || top === 0
    ? `Nothing ${metric === 'cost' ? 'spent' : 'used'} in this range.`
    : `${rows.length} days; the busiest was ${dayLabel(busiest.key)} at ${show(valueOf(busiest, metric), metric)}.`
  return (
    <VStack gap={2} xstyle={styles.frame}>
      <HStack role="img" aria-label={`${metric === 'cost' ? 'Spend' : 'Tokens'} per day. ${summary}`} xstyle={styles.plot}>
        {top > 0 && ticks.slice(1).map((tick) => (
          <HStack key={tick} aria-hidden xstyle={[styles.grid, styles.gridAt(100 - (tick / top) * 100)]}>
            <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers xstyle={styles.tick}>{tickText(tick, metric)}</Text>
          </HStack>
        ))}
        {rows.map((row, index) => {
          const value = values[index] ?? 0
          const detail = `${dayLabel(row.key)} · ${show(value, metric)} · ${row.turns} ${row.turns === 1 ? 'turn' : 'turns'}`
          return (
            <Tooltip key={row.key} content={detail} hasHoverIndication={false}>
              <VStack xstyle={styles.column} aria-hidden>
                {value > 0 ? <VStack xstyle={[styles.bar, styles.barHeight(Math.max(2, (value / top) * 100))]} /> : <VStack xstyle={[styles.bar, styles.empty]} />}
              </VStack>
            </Tooltip>
          )
        })}
      </HStack>
      {rows.length > 0 && (
        <HStack xstyle={styles.dates} aria-hidden>
          <Text type="supporting" size="xsm" color="secondary">{dayLabel(rows[0]!.key, 'short')}</Text>
          {middle !== undefined && <Text type="supporting" size="xsm" color="secondary">{dayLabel(middle.key, 'short')}</Text>}
          {rows.length > 1 && <Text type="supporting" size="xsm" color="secondary">{dayLabel(rows.at(-1)!.key, 'short')}</Text>}
        </HStack>
      )}
    </VStack>
  )
}
