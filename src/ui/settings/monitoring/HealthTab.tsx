'use client'

/** Monitoring → Health: the checks and a few numbers, asked again every 15 s while the tab is visible. */
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import type { HealthReport, HealthStatus } from '@/api/types'
import { useCachedState } from '@/ui/page-cache'
import { formatBytes } from '@/ui/sandboxes/format'
import { ago } from '@/ui/sandboxes/overview'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { countWords, failureText } from '../ops-words'

export const HEALTH_POLL_MS = 15_000

const STATE: Record<HealthStatus, { dot: 'success' | 'warning' | 'error'; word: string; overall: string }> = {
  ok: { dot: 'success', word: 'OK', overall: 'All good' },
  warning: { dot: 'warning', word: 'Warning', overall: 'Needs a look' },
  failed: { dot: 'error', word: 'Failed', overall: 'Something is broken' },
}
const NAMES: Record<string, string> = { database: 'Database', disk: 'Disk', answers: 'Answers', tracing: 'Tracing' }

const seconds = (value: number | null) => (value === null ? '—' : `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} s`)

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Card padding={3}>
      <VStack gap={0.5}>
        <Text type="supporting" color="secondary">{label}</Text>
        <Text size="xl" weight="semibold" hasTabularNumbers>{value}</Text>
        {note !== undefined && <Text type="supporting" color="secondary">{note}</Text>}
      </VStack>
    </Card>
  )
}

export function HealthTab({ onShowErrors }: { onShowErrors(): void }) {
  const [health, setHealth] = useCachedState<HealthReport>('settings.health')
  const [error, setError] = useState<string | null>(null)
  const [services, setServices] = useState<Record<string, string>>({})

  useEffect(() => {
    let live = true
    const load = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await api.getHealth()
        if (!live) return
        setHealth(next)
        setError(null)
      } catch (e) {
        if (live) setError(failureText(e, 'Could not load health.'))
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), HEALTH_POLL_MS)
    document.addEventListener('visibilitychange', load)
    // Names for the sandbox checks; without them the id is shown.
    api.listSandboxServices().then((list) => { if (live) setServices(Object.fromEntries(list.data.map((s) => [s.id, s.name]))) }, () => {})
    return () => {
      live = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [setHealth])

  const checkName = (id: string) => {
    if (!id.startsWith('sandbox:')) return NAMES[id] ?? id
    const service = id.slice('sandbox:'.length)
    return `Sandbox service: ${services[service] ?? service}`
  }

  return (
    <VStack gap={5}>
      {error !== null && <Banner status="error" title={error} />}
      {health === null ? (error === null && <Skeleton height={160} />) : (
        <>
          <HStack gap={2} vAlign="center" role="status">
            <StatusDot variant={STATE[health.status].dot} label={STATE[health.status].word} />
            <Text size="lg" weight="semibold">{STATE[health.status].overall}</Text>
          </HStack>
          <SettingList label="Checks">
            {health.checks.map((check) => (
              <SettingRow
                key={check.id}
                media={<StatusDot variant={STATE[check.status].dot} label={STATE[check.status].word} />}
                title={checkName(check.id)}
                description={check.detail}
                control={<Text type="supporting" color="secondary">{STATE[check.status].word}</Text>}
              />
            ))}
          </SettingList>
          <Grid columns={{ minWidth: 150, repeat: 'fill' }} gap={3}>
            <Stat label="Answers, last hour" value={health.turns.hour.total} note={`${health.turns.hour.failed} failed`} />
            <Stat label="Answers, last day" value={health.turns.day.total} note={`${health.turns.day.failed} failed`} />
            <Stat label="Half take less than" value={seconds(health.turn_seconds.p50)} />
            <Stat label="19 of 20 take less than" value={seconds(health.turn_seconds.p95)} />
            <Stat label="Errors, last day" value={health.errors_day} note={health.errors_day > 0 ? <Link onClick={onShowErrors}>{`Show ${countWords(health.errors_day, 'error')}`}</Link> : undefined} />
            <Stat label="Running now" value={health.running} />
            <Stat label="Waiting for you" value={health.waiting} />
            <Stat label="Memory" value={formatBytes(health.memory_bytes)} />
            <Stat label="Up since" value={ago(health.started_at)} />
            <Stat label="Version" value={health.version} />
          </Grid>
        </>
      )}
    </VStack>
  )
}
