'use client'

/**
 * Settings → Usage, top half: what was spent in a range and where it went. The total with its change against the
 * stretch before, each model's share, spend per day, the facts behind it (turns, tokens, cache), then a ranked
 * breakdown by model, bot, agent or day. Spend or tokens is one switch for the whole section.
 */
import { useModelName } from '@/coding/use-harnesses'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Divider } from '@astryxdesign/core/Divider'
import { Grid } from '@astryxdesign/core/Grid'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { pixel, Table, type TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { UsageReport, UsageRow } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { HUES } from '@/ui/brand/palette'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { change, preciseMoney, previousDates, rangeDates, share, tokens, USAGE_RANGES, type UsageRange } from '@/usage/format'
import { cached as lastLoaded, remember } from '@/ui/page-cache'
import { DailyChart, dayLabel, type UsageMetric } from './DailyChart'

type Board = 'model' | 'bot' | 'agent' | 'day'
const BOARDS: ReadonlyArray<{ value: Board; label: string }> = [
  { value: 'model', label: 'Models' },
  { value: 'bot', label: 'Bots' },
  { value: 'agent', label: 'Agents' },
  { value: 'day', label: 'Days' },
]
const RANGE_IDS = USAGE_RANGES.map((range) => range.id)

/** Model colours in a fixed, validated order (dataviz check: adjacent pairs stay apart for colour-blind readers). */
const MODEL_COLORS = [HUES.blue, HUES.orange, HUES.green, HUES.violet, HUES.teal] as const
const OTHER_COLOR = HUES.slate

const styles = stylex.create({
  summary: { padding: '1.25rem', columnGap: '2rem', rowGap: '1.5rem', alignItems: 'flex-start' },
  lead: { flexBasis: '15rem', flexShrink: 0, minInlineSize: 0 },
  chart: { flexGrow: 1, flexBasis: '20rem', minInlineSize: 0, paddingBlockStart: '0.5rem' },
  total: { letterSpacing: '-0.02em', lineHeight: 1.05 },
  facts: { paddingBlock: '1rem', paddingInline: '1.25rem' },
  split: { display: 'flex', blockSize: '0.375rem', columnGap: '0.125rem', borderRadius: radiusVars['--radius-full'], overflow: 'hidden' },
  part: { blockSize: '100%' },
  partSize: (percent: number, color: string) => ({ flexBasis: `${percent}%`, backgroundColor: color }),
  dot: { inlineSize: '0.5rem', blockSize: '0.5rem', flexShrink: 0, borderRadius: radiusVars['--radius-full'] },
  dotColor: (color: string) => ({ backgroundColor: color }),
  name: { minInlineSize: 0, flexGrow: 1 },
  meter: { blockSize: '0.125rem', maxInlineSize: '14rem', borderRadius: radiusVars['--radius-full'], backgroundColor: colorVars['--color-accent'] },
  meterSize: (percent: number, color: string) => ({ inlineSize: `max(0.5rem, ${percent}%)`, backgroundColor: color }),
})

const sizeOf = (row: Pick<UsageRow, 'cost_usd' | 'input_tokens' | 'output_tokens'>, metric: UsageMetric) =>
  metric === 'cost' ? row.cost_usd ?? 0 : row.input_tokens + row.output_tokens
const show = (value: number, metric: UsageMetric) => (metric === 'cost' ? preciseMoney(value) : tokens(value))

/** Each model's colour: fixed by name, so a model keeps its colour whatever the range or ranking. */
function modelColors(rows: readonly UsageRow[]): Map<string, string> {
  const keys = [...new Set(rows.map((row) => row.key))].sort()
  return new Map(keys.map((key, index) => [key, MODEL_COLORS[index] ?? OTHER_COLOR]))
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <VStack gap={0.5}>
      <Text type="supporting" color="secondary">{label}</Text>
      <Text size="xl" weight="semibold" hasTabularNumbers>{value}</Text>
      {note !== undefined && <Text type="supporting" color="secondary">{note}</Text>}
    </VStack>
  )
}

/** The models as one split bar, then a labelled row each (identity never rests on colour alone). */
function ModelShares({ rows, metric, colors, nameOf }: { rows: readonly UsageRow[]; metric: UsageMetric; colors: Map<string, string>; nameOf(id: string): string }) {
  const ranked = [...rows].sort((a, b) => sizeOf(b, metric) - sizeOf(a, metric)).filter((row) => sizeOf(row, metric) > 0)
  const whole = ranked.reduce((sum, row) => sum + sizeOf(row, metric), 0)
  if (ranked.length === 0) return null
  return (
    <VStack gap={3}>
      <HStack aria-hidden xstyle={styles.split}>
        {ranked.map((row) => <HStack key={row.key} xstyle={[styles.part, styles.partSize((sizeOf(row, metric) / whole) * 100, colors.get(row.key) ?? OTHER_COLOR)]} />)}
      </HStack>
      <VStack gap={2} role="list" aria-label="Models">
        {ranked.map((row) => (
          <HStack key={row.key} role="listitem" gap={2} vAlign="center">
            <HStack aria-hidden xstyle={[styles.dot, styles.dotColor(colors.get(row.key) ?? OTHER_COLOR)]} />
            <Text size="sm" maxLines={1} xstyle={styles.name}>{nameOf(row.label)}</Text>
            <Text size="sm" color="secondary" hasTabularNumbers>{share(sizeOf(row, metric), whole)}</Text>
            <Text size="sm" weight="medium" hasTabularNumbers>{show(sizeOf(row, metric), metric)}</Text>
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}

type BoardRow = { key: string; rank: number; label: string; turns: number; size: number; other: string; share: string; color: string; bar: number }

export function UsageOverview({ onSetPrice }: { onSetPrice?: () => void }) {
  const [range, setRange] = useStoredChoice<UsageRange>('usage-range', 'month', RANGE_IDS)
  const [metric, setMetric] = useStoredChoice<UsageMetric>('usage-metric', 'cost', ['cost', 'tokens'])
  const [board, setBoard] = useState<Board>('model')
  const [days, setDays] = useState<UsageReport | null>(null)
  const [models, setModels] = useState<UsageReport | null>(null)
  const [before, setBefore] = useState<UsageReport | null>(null)
  const [grouped, setGrouped] = useState<UsageReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const chosen = USAGE_RANGES.find((entry) => entry.id === range) ?? USAGE_RANGES[2]!

  const fail = useCallback((err: unknown) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : 'Could not load usage.')
  }, [])

  const load = useCallback(() => {
    let live = true
    setError(null)
    const dates = rangeDates(range)
    const key = `usage.${range}`
    const apply = ([nextDays, nextModels, nextBefore]: [UsageReport, UsageReport, UsageReport | null]) => {
      setDays(nextDays)
      setModels(nextModels)
      setBefore(nextBefore)
    }
    const last = lastLoaded<[UsageReport, UsageReport, UsageReport | null]>(key)
    if (last !== undefined) apply(last)
    Promise.all([
      api.getUsage({ ...dates, group: 'day' }),
      api.getUsage({ ...dates, group: 'model' }),
      api.getUsage({ ...previousDates(range), group: 'day' }).catch(() => null),
    ]).then((next) => {
      remember(key, next)
      if (live) apply(next)
    }, (err) => { if (live) fail(err) })
    return () => { live = false }
  }, [range, fail])
  useEffect(load, [load])

  useEffect(() => {
    if (board !== 'bot' && board !== 'agent') return
    let live = true
    setGrouped(null)
    api.getUsage({ ...rangeDates(range), group: board }).then((next) => { if (live) setGrouped(next) }, (err) => { if (live) fail(err) })
    return () => { live = false }
  }, [board, range, fail])

  const nameOf = useModelName()
  const colors = useMemo(() => modelColors(models?.data ?? []), [models])
  const total = days === null ? null : metric === 'cost' ? days.total.cost_usd : days.total.input_tokens + days.total.output_tokens
  const earlier = before === null ? 0 : metric === 'cost' ? before.total.cost_usd : before.total.input_tokens + before.total.output_tokens
  const delta = total === null ? null : change(total, earlier)

  const source = board === 'model' ? models : board === 'day' ? days : grouped
  const boardRows: BoardRow[] = useMemo(() => {
    if (source === null) return []
    const rows = board === 'day' ? [...source.data].reverse().filter((row) => row.turns > 0) : [...source.data].sort((a, b) => sizeOf(b, metric) - sizeOf(a, metric))
    const whole = rows.reduce((sum, row) => sum + sizeOf(row, metric), 0)
    const peak = Math.max(0, ...rows.map((row) => sizeOf(row, metric)))
    return rows.map((row, index) => ({
      key: row.key,
      rank: index + 1,
      label: board === 'day' ? dayLabel(row.key) : board === 'model' ? nameOf(row.label) : row.label,
      turns: row.turns,
      size: sizeOf(row, metric),
      other: metric === 'cost' ? tokens(row.input_tokens + row.output_tokens) : preciseMoney(row.cost_usd),
      share: share(sizeOf(row, metric), whole),
      color: board === 'model' ? colors.get(row.key) ?? OTHER_COLOR : HUES.blue,
      bar: peak > 0 ? (sizeOf(row, metric) / peak) * 100 : 0,
    }))
  }, [source, board, metric, colors, nameOf])

  const columns: TableColumn<BoardRow>[] = [
    { key: 'rank', header: '#', width: pixel(40), align: 'end', renderCell: (row) => <Text type="supporting" color="secondary" hasTabularNumbers>{row.rank}</Text> },
    {
      key: 'label',
      header: BOARDS.find((entry) => entry.value === board)?.label ?? '',
      renderCell: (row) => (
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            {board === 'model' && <HStack aria-hidden xstyle={[styles.dot, styles.dotColor(row.color)]} />}
            <Text size="sm" maxLines={1}>{row.label}</Text>
          </HStack>
          <HStack aria-hidden xstyle={[styles.meter, styles.meterSize(row.bar, row.color)]} />
        </VStack>
      ),
    },
    { key: 'turns', header: 'Turns', width: pixel(72), align: 'end', renderCell: (row) => <Text size="sm" color="secondary" hasTabularNumbers>{row.turns}</Text> },
    { key: 'share', header: 'Share', width: pixel(72), align: 'end', renderCell: (row) => <Text size="sm" color="secondary" hasTabularNumbers>{row.share}</Text> },
    { key: 'other', header: metric === 'cost' ? 'Tokens' : 'Spend', width: pixel(96), align: 'end', renderCell: (row) => <Text size="sm" color="secondary" hasTabularNumbers>{row.other}</Text> },
    { key: 'size', header: metric === 'cost' ? 'Spend' : 'Tokens', width: pixel(104), align: 'end', renderCell: (row) => <Text size="sm" weight="medium" hasTabularNumbers>{show(row.size, metric)}</Text> },
  ]

  const cached = days?.total.cached_tokens ?? 0
  const input = days?.total.input_tokens ?? 0
  const unpriced = days?.total.unpriced_turns ?? 0

  return (
    <VStack gap={5}>
      <HStack gap={3} wrap="wrap" vAlign="center">
        <Selector label="Range" isLabelHidden size="sm" variant="secondary" value={range} onChange={(value) => value !== null && setRange(value as UsageRange)} options={USAGE_RANGES.map((entry) => ({ value: entry.id, label: entry.label }))} />
        <SegmentedControl label="Measure" size="sm" value={metric} onChange={(value) => setMetric(value as UsageMetric)}>
          <SegmentedControlItem value="cost" label="Spend" />
          <SegmentedControlItem value="tokens" label="Tokens" />
        </SegmentedControl>
      </HStack>

      {error !== null && <Banner status="error" title={error} endContent={<Button label="Try again" size="sm" onClick={load} />} />}

      <Card padding={0}>
        <HStack wrap="wrap" xstyle={styles.summary}>
          <VStack gap={4} xstyle={styles.lead}>
            <VStack gap={1}>
              <Text type="supporting" color="secondary">{metric === 'cost' ? 'Spent' : 'Tokens used'} · {chosen.label.toLowerCase()}</Text>
              {total === null ? <Skeleton width="9rem" height="2.75rem" /> : <Text size="3xl" weight="semibold" hasTabularNumbers xstyle={styles.total}>{show(total, metric)}</Text>}
              {days !== null && (
                <Text type="supporting" color="secondary">
                  {days.total.turns} {days.total.turns === 1 ? 'turn' : 'turns'}
                  {delta !== null ? ` · ${delta.text} vs ${chosen.previous}` : before !== null ? ` · nothing ${metric === 'cost' ? 'spent' : 'used'} ${chosen.previous}` : ''}
                </Text>
              )}
            </VStack>
            {models !== null && <ModelShares rows={models.data} metric={metric} colors={colors} nameOf={nameOf} />}
          </VStack>
          <VStack xstyle={styles.chart}>
            {days === null ? <Skeleton width="100%" height="10rem" /> : <DailyChart rows={days.data} metric={metric} />}
          </VStack>
        </HStack>
        <Divider />
        <Grid columns={{ minWidth: 140, repeat: 'fit' }} gap={4} xstyle={styles.facts}>
          <Fact label="Turns" value={String(days?.total.turns ?? '—')} />
          <Fact label="Tokens in" value={tokens(input)} />
          <Fact label="Tokens out" value={tokens(days?.total.output_tokens ?? 0)} />
          <Fact label="Read from cache" value={input > 0 ? share(cached, input) : '—'} note={input > 0 ? `${tokens(cached)} of ${tokens(input)} tokens in` : undefined} />
        </Grid>
      </Card>

      <VStack gap={1}>
        {unpriced > 0 && (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text type="supporting" color="secondary">{unpriced} {unpriced === 1 ? 'turn' : 'turns'} ran when the model had no price, so {unpriced === 1 ? 'it is' : 'they are'} counted in tokens only.</Text>
            {onSetPrice !== undefined && <Button label="Set a price" size="sm" variant="ghost" onClick={onSetPrice} />}
          </HStack>
        )}
      </VStack>

      <VStack gap={3}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Heading level={3}>Breakdown</Heading>
          <Selector label="Break down by" isLabelHidden size="sm" variant="secondary" value={board} onChange={(value) => value !== null && setBoard(value as Board)} options={BOARDS.map((entry) => ({ value: entry.value, label: entry.label }))} />
        </HStack>
        {source === null ? <Skeleton width="100%" height="6rem" /> : boardRows.length === 0
          ? <Text type="supporting" color="secondary">Nothing in this range.</Text>
          : <Table<BoardRow> aria-label={`Usage by ${board}`} density="compact" data={boardRows} columns={columns} idKey="key" hasHover />}
      </VStack>
    </VStack>
  )
}
