'use client'

/**
 * Usage: the headline is the answer ("$3.42 this month · $0.61 today"), then a bar per day for the chosen range and a
 * breakdown table (By model / By bot / By agent) with cost, tokens and turns. A model with no price shows "—" and a
 * link to set one. Limits and prices are edited in Settings → Usage & limits.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { UsageReport } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { money, rangeDates, tokens, USAGE_RANGES, usageHeadline, type UsageRange } from '@/usage/format'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { settingsHref } from '@/ui/settings/settings-index'
import { DayBars } from './DayBars'

type Breakdown = 'model' | 'bot' | 'agent'
const BREAKDOWNS: ReadonlyArray<{ id: Breakdown; label: string }> = [{ id: 'model', label: 'By model' }, { id: 'bot', label: 'By bot' }, { id: 'agent', label: 'By agent' }]
const RANGE_IDS = USAGE_RANGES.map((range) => range.id)
const BREAKDOWN_IDS = BREAKDOWNS.map((entry) => entry.id)

const styles = stylex.create({ page: { paddingBlockEnd: 96 } })

export function UsagePage() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [range, setRange] = useStoredChoice<UsageRange>('usage-range', 'month', RANGE_IDS)
  const [group, setGroup] = useStoredChoice<Breakdown>('usage-group', 'model', BREAKDOWN_IDS)
  const [month, setMonth] = useState<UsageReport | null>(null)
  const [days, setDays] = useState<UsageReport | null>(null)
  const [rows, setRows] = useState<UsageReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const now = new Date()
    const chosen = rangeDates(range, now)
    const thisMonth = rangeDates('month', now)
    try {
      const [monthReport, dayReport, groupReport] = await Promise.all([
        api.getUsage({ ...thisMonth, group: 'day' }),
        api.getUsage({ ...chosen, group: 'day' }),
        api.getUsage({ ...chosen, group }),
      ])
      setMonth(monthReport)
      setDays(dayReport)
      setRows(groupReport)
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load usage.')
    }
  }, [range, group])
  useEffect(() => { void load() }, [load])

  const openSettings = () => router.replace(settingsHref(pathname, params?.toString() ?? '', 'usage'), { scroll: false })
  const todayKey = rangeDates('today').from
  const today = month === null ? null : ({ ...month, total: { ...month.total, cost_usd: month.data.find((row) => row.key === todayKey)?.cost_usd ?? 0 } })
  const loaded = month !== null && days !== null && rows !== null
  const empty = loaded && rows.total.turns === 0

  return (
    <Center axis="horizontal" paddingBlock={6} paddingInline={4}>
      <VStack gap={6} width="100%" maxWidth={960} xstyle={styles.page} aria-busy={!loaded && error === null}>
        <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
          <VStack gap={1}>
            <Heading level={1} type="display-1">{loaded ? usageHeadline(month, today) : 'Usage'}</Heading>
            {loaded && month.total.unpriced_turns > 0 && (
              <Text color="secondary">{month.total.unpriced_turns} {month.total.unpriced_turns === 1 ? 'turn has' : 'turns have'} no price, so {month.total.unpriced_turns === 1 ? 'it is' : 'they are'} not counted in the cost.</Text>
            )}
          </VStack>
          <Button label="Limits and prices" variant="secondary" onClick={openSettings} />
        </HStack>
        {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
        <SegmentedControl label="Range" size="sm" value={range} onChange={(value) => setRange(value as UsageRange)}>
          {USAGE_RANGES.map((entry) => <SegmentedControlItem key={entry.id} value={entry.id} label={entry.label} />)}
        </SegmentedControl>
        {!loaded && error === null && <VStack gap={2}><Skeleton height={200} /><Skeleton height={48} index={1} /><Skeleton height={48} index={2} /></VStack>}
        {empty && <EmptyState isCompact title="No usage in this range." description="Chats, bots and scheduled runs show up here once they use a model." />}
        {loaded && !empty && (
          <>
            <DayBars rows={days.data} />
            <VStack gap={3}>
              <SegmentedControl label="Break down by" size="sm" value={group} onChange={(value) => setGroup(value as Breakdown)}>
                {BREAKDOWNS.map((entry) => <SegmentedControlItem key={entry.id} value={entry.id} label={entry.label} />)}
              </SegmentedControl>
              <Table density="compact" aria-label="Usage breakdown">
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>{group === 'model' ? 'Model' : group === 'bot' ? 'Bot' : 'Agent'}</TableHeaderCell>
                    <TableHeaderCell>Cost</TableHeaderCell>
                    <TableHeaderCell>Tokens in / out</TableHeaderCell>
                    <TableHeaderCell>Turns</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.data.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>{row.label}</TableCell>
                      <TableCell>
                        {row.cost_usd === null
                          ? <HStack gap={2} hAlign="end"><Text>—</Text>{group === 'model' && <Link href="#set-price" onClick={(e) => { e.preventDefault(); openSettings() }}>Set a price</Link>}</HStack>
                          : money(row.cost_usd)}
                      </TableCell>
                      <TableCell>{tokens(row.input_tokens)} / {tokens(row.output_tokens)}</TableCell>
                      <TableCell>{row.turns}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Text type="supporting" color="secondary">Chat turns only, counted as they finish; helper agents and self-learning are not counted yet. Tokens read from the cache are included in the totals.</Text>
            </VStack>
          </>
        )}
      </VStack>
    </Center>
  )
}
