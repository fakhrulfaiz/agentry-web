'use client'

/** Monitoring → Metrics: Prometheus text on the API's `/metrics`, with its own token that is shown once. */
import { Banner } from '@astryxdesign/core/Banner'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { MetricsSettings } from '@/api/types'
import { CopyButton } from '@/ui/shared/CopyButton'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { failureText } from '../ops-words'

/** The browser never knows the API's address (the web server does), so the snippet names a placeholder. */
const API_HOST = 'AGENTRY_API_HOST:3080'

export const scrapeConfig = (path: string, token: string) => `scrape_configs:
  - job_name: agentry
    metrics_path: ${path}
    authorization:
      credentials: ${token}
    static_configs:
      - targets: ['${API_HOST}']`

export function MetricsTab() {
  // Local state only: the token must be gone once this tab is left.
  const [metrics, setMetrics] = useState<MetricsSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    api.getMetrics().then((next) => { if (live) setMetrics(next) }, (e) => { if (live) setError(failureText(e, 'Could not load metrics.')) })
    return () => { live = false }
  }, [])

  async function toggle(enabled: boolean) {
    setBusy(true)
    setError(null)
    try {
      setMetrics(await api.setMetrics(enabled))
    } catch (e) {
      setError(failureText(e, 'Could not change metrics.'))
    } finally {
      setBusy(false)
    }
  }

  if (metrics === null) return error === null ? <Skeleton height={120} /> : <Banner status="error" title={error} />
  const address = `http://${API_HOST}${metrics.path}`

  return (
    <VStack gap={4}>
      <Switch label="Offer metrics to Prometheus" value={metrics.enabled} isLoading={busy} onChange={(on) => void toggle(on)} />
      {error !== null && <Banner status="error" title={error} />}
      {metrics.enabled && (
        <>
          <SettingList label="Metrics address">
            <SettingRow title="Address" description={address} control={<CopyButton text={address} label="Copy address" />} />
          </SettingList>
          {metrics.token !== undefined && (
            <VStack gap={2}>
              <Banner status="warning" title="Shown only once. Copy the token now." />
              <HStack gap={2} vAlign="center">
                <StackItem size="fill"><TextInput label="Token" value={metrics.token} onChange={() => {}} isReadOnly width="100%" autoComplete="off" /></StackItem>
                <CopyButton text={metrics.token} label="Copy token" />
              </HStack>
            </VStack>
          )}
          <VStack gap={2}>
            <Text weight="medium">Prometheus scrape config</Text>
            <CodeBlock code={scrapeConfig(metrics.path, metrics.token ?? 'YOUR_TOKEN')} language="yaml" width="100%" isWrapped hasLanguageLabel={false} />
          </VStack>
        </>
      )}
    </VStack>
  )
}
