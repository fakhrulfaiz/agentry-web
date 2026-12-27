'use client'

/** Settings → Monitoring (admins): health, logs, tracing and metrics, one tab each. */
import { Heading } from '@astryxdesign/core/Heading'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import type { LogLevel } from '@/api/types'
import { HealthTab } from './HealthTab'
import { LogsTab } from './LogsTab'
import { MetricsTab } from './MetricsTab'
import { TracingTab } from './TracingTab'

const TABS = [['health', 'Health'], ['logs', 'Logs'], ['tracing', 'Tracing'], ['metrics', 'Metrics']] as const
type TabId = (typeof TABS)[number][0]

export function MonitoringPage() {
  const [tab, setTab] = useState<TabId>('health')
  const [level, setLevel] = useState<LogLevel>('info')
  return (
    <VStack gap={5} padding={4} width="100%" maxWidth={860}>
      <Heading level={2}>Monitoring</Heading>
      <TabList value={tab} onChange={(value) => { setLevel('info'); setTab(value as TabId) }} role="tablist" hasDivider aria-label="Monitoring">
        {TABS.map(([value, label]) => <Tab key={value} value={value} label={label} />)}
      </TabList>
      {tab === 'health' && <HealthTab onShowErrors={() => { setLevel('error'); setTab('logs') }} />}
      {tab === 'logs' && <LogsTab initialLevel={level} />}
      {tab === 'tracing' && <TracingTab />}
      {tab === 'metrics' && <MetricsTab />}
    </VStack>
  )
}
