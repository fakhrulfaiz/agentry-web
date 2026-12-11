'use client'

/**
 * The Network tab of a sandbox: shows and changes this sandbox's own network policy (mode and site list),
 * and for "Only these sites" the hosts it reached (blocked first). "Allow this site" adds to the template.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { NetworkLogHost, SandboxTemplate } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { templateNetworkMode } from './format'
import { ago, blockedHostCount } from './overview'

/** Blocked hosts first, then the most recent. */
export function sortHosts(hosts: NetworkLogHost[]): NetworkLogHost[] {
  const at = (h: NetworkLogHost) => (typeof h.last_at === 'number' ? h.last_at : Date.parse(h.last_at) / 1000) || 0
  return [...hosts].sort((a, b) => Number(a.allowed) - Number(b.allowed) || at(b) - at(a))
}

const lastSeen = (value: NetworkLogHost['last_at']): string => {
  const seconds = typeof value === 'number' ? value : Date.parse(value) / 1000
  return Number.isFinite(seconds) ? ago(seconds) : ''
}

const MODE_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'sites', label: 'Only these sites' },
  { value: 'off', label: 'No internet' },
]

type Mode = 'open' | 'sites' | 'off'

/** One host per line (commas also work), as the API's `allowed_sites` list. */
function sitesFromText(value: string): string[] {
  return [...new Set(value.split(/[\n,]+/).map((s) => s.trim()).filter((s) => s !== ''))]
}

export function NetworkPanel({ environmentId, template, network, allowedSites, onTemplateChanged, onSummary, onModeChanged }: {
  environmentId: string
  template: SandboxTemplate | null
  /** The sandbox's own policy, reported by the API; it may differ from its template. */
  network?: Mode
  allowedSites?: string[]
  /** Called after "Allow this site" saved the template, so the page reloads it. */
  onTemplateChanged(): void
  /** Reports the latest log totals so the detail page can show a blocked count. */
  onSummary?: (summary: { total: number; blocked: number }) => void
  /** Called after this sandbox's own policy was changed, so the page reloads the environment. */
  onModeChanged?: () => void
}) {
  const fromTemplate = template ? templateNetworkMode(template) : 'open'
  const [mode, setModeState] = useState<Mode>(network ?? fromTemplate)
  const [sites, setSites] = useState<string[]>(allowedSites ?? template?.allowed_sites ?? template?.network.allowed_domains ?? [])
  useEffect(() => { setModeState(network ?? fromTemplate) }, [network, fromTemplate])
  useEffect(() => { if (allowedSites) setSites(allowedSites) }, [allowedSites])
  const [hosts, setHosts] = useState<NetworkLogHost[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [allowing, setAllowing] = useState<string | null>(null)
  const [editingSites, setEditingSites] = useState(false)
  const [sitesText, setSitesText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<'all' | 'blocked'>('all')
  const [savingMode, setSavingMode] = useState(false)
  const mounted = useRef(true)
  const onSummaryRef = useRef(onSummary)
  onSummaryRef.current = onSummary

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true)
    try {
      const data = (await api.getEnvironmentNetworkLog(environmentId)).data
      if (!mounted.current) return
      setHosts(data)
      setError(null)
      onSummaryRef.current?.({ total: data.length, blocked: blockedHostCount(data) })
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      if (!mounted.current) return
      setError(err instanceof ApiError ? err.message : 'Could not load what this sandbox reached.')
      setHosts((cur) => cur ?? [])
    } finally {
      if (mounted.current) setRefreshing(false)
    }
  }, [environmentId])

  useEffect(() => {
    if (mode !== 'sites') { setHosts([]); onSummaryRef.current?.({ total: 0, blocked: 0 }); return }
    void load()
    const tick = () => { if (document.visibilityState === 'visible') void load(true) }
    const id = window.setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [mode, load])

  async function savePolicy(next: Mode, nextSites: string[]) {
    setSavingMode(true)
    setError(null)
    try {
      await api.updateSandboxEnvironmentNetwork(environmentId, { network: next, allowed_sites: nextSites })
      setModeState(next)
      setSites(nextSites)
      setEditingSites(false)
      onModeChanged?.()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not change the network policy.')
    } finally {
      setSavingMode(false)
    }
  }

  function openSites() {
    setError(null)
    setSitesText(sites.join('\n'))
    setEditingSites(true)
  }

  async function allow() {
    if (!allowing || !template) return
    setBusy(true)
    try {
      const current = template.allowed_sites ?? template.network.allowed_domains
      await api.updateSandboxTemplate(template.id, { network: 'sites', allowed_sites: [...new Set([...current, allowing])] })
      setAllowing(null)
      onTemplateChanged()
      void load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setAllowing(null)
      setError(err instanceof ApiError ? err.message : 'Could not add the site.')
    } finally {
      setBusy(false)
    }
  }

  const sorted = sortHosts(hosts ?? [])
  const blocked = blockedHostCount(sorted)
  const rows = filter === 'blocked' ? sorted.filter((h) => !h.allowed) : sorted
  return (
    <VStack gap={4}>
      <HStack gap={2} align="center" justify="between" wrap="wrap">
        <Selector
          label="Network access"
          isLabelHidden
          width={220}
          options={MODE_OPTIONS}
          value={mode}
          onChange={(v) => { const next = v as Mode; if (next !== mode) void savePolicy(next, sites) }}
          isDisabled={savingMode}
        />
        {mode === 'sites' && <Button label="Edit sites" variant="secondary" onClick={openSites} isDisabled={savingMode} />}
      </HStack>
      {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
      {mode === 'sites' && (
        <>
          {sites.length > 0 && (
            <HStack gap={1} wrap="wrap">
              {sites.map((site) => <Token key={site} label={site} />)}
            </HStack>
          )}
          {hosts === null ? (
            <Skeleton width="100%" height={120} />
          ) : sorted.length === 0 ? (
            <EmptyState title="No requests yet" isCompact />
          ) : (
            <VStack gap={2}>
              <HStack gap={2} align="center" justify="between" wrap="wrap">
                <SegmentedControl label="Show requests" size="sm" value={filter} onChange={(v) => setFilter(v as 'all' | 'blocked')}>
                  <SegmentedControlItem value="all" label={`All ${String(sorted.length)}`} />
                  <SegmentedControlItem value="blocked" label={`Blocked ${String(blocked)}`} />
                </SegmentedControl>
                <IconButton label="Refresh" size="sm" variant="ghost" icon={<Icon icon={ArrowPathIcon} />} onClick={() => void load()} isDisabled={refreshing} />
              </HStack>
              {rows.length === 0 ? (
                <EmptyState title="No blocked sites" isCompact />
              ) : (
                <Table density="compact" hasHover>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell>Site</TableHeaderCell>
                      <TableHeaderCell>Requests</TableHeaderCell>
                      <TableHeaderCell>Last</TableHeaderCell>
                      <TableHeaderCell>Result</TableHeaderCell>
                      <TableHeaderCell />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((h) => (
                      <TableRow key={h.host}>
                        <TableCell><Text>{h.host}</Text></TableCell>
                        <TableCell><Text>{String(h.count)}</Text></TableCell>
                        <TableCell><Text color="secondary">{lastSeen(h.last_at)}</Text></TableCell>
                        <TableCell><Token label={h.allowed ? 'Allowed' : 'Blocked'} color={h.allowed ? 'green' : 'red'} /></TableCell>
                        <TableCell>
                          {!h.allowed && template && template.built_in !== true && <Button label="Allow this site" size="sm" onClick={() => setAllowing(h.host)} />}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </VStack>
          )}
          <FormDialog
            isOpen={editingSites}
            onClose={() => setEditingSites(false)}
            width={480}
            title="Allowed sites"
            isBusy={savingMode}
            action={{ label: 'Save sites', isLoading: savingMode, onClick: () => void savePolicy('sites', sitesFromText(sitesText)) }}
          >
            <VStack gap={2}>
              <TextArea
                label="Hosts"
                description="One per line."
                value={sitesText}
                onChange={setSitesText}
                rows={7}
                placeholder={'github.com\n*.example.com'}
              />
            </VStack>
          </FormDialog>
          <FormDialog
            isOpen={allowing !== null}
            onClose={() => setAllowing(null)}
            width={440}
            title={`Allow ${allowing ?? 'this site'}?`}
            isBusy={busy}
            action={{ label: 'Allow site', isLoading: busy, onClick: () => void allow() }}
          >
            <Text>Adds it to the template, for every sandbox made from it.</Text>
          </FormDialog>
        </>
      )}
    </VStack>
  )
}
