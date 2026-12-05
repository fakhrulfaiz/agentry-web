'use client'

/**
 * The Network tab of a sandbox: for "Only these sites" templates, the hosts it reached (requests, last time,
 * allowed or blocked, blocked first) with "Allow this site" on a blocked host; for Open and Off a plain note.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { NetworkLogHost, SandboxTemplate } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { templateNetworkMode } from './format'
import { ago } from './overview'

/** Blocked hosts first, then the most recent. */
export function sortHosts(hosts: NetworkLogHost[]): NetworkLogHost[] {
  const at = (h: NetworkLogHost) => (typeof h.last_at === 'number' ? h.last_at : Date.parse(h.last_at) / 1000) || 0
  return [...hosts].sort((a, b) => Number(a.allowed) - Number(b.allowed) || at(b) - at(a))
}

const lastSeen = (value: NetworkLogHost['last_at']): string => {
  const seconds = typeof value === 'number' ? value : Date.parse(value) / 1000
  return Number.isFinite(seconds) ? ago(seconds) : ''
}

export function NetworkPanel({ environmentId, template, onTemplateChanged }: {
  environmentId: string
  template: SandboxTemplate
  /** Called after "Allow this site" saved the template, so the page reloads it. */
  onTemplateChanged(): void
}) {
  const mode = templateNetworkMode(template)
  const [hosts, setHosts] = useState<NetworkLogHost[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [allowing, setAllowing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setHosts((await api.getEnvironmentNetworkLog(environmentId)).data)
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load what this sandbox reached.')
      setHosts((cur) => cur ?? [])
    }
  }, [environmentId])
  useEffect(() => {
    if (mode === 'sites') void load()
  }, [mode, load])

  if (mode === 'open') return <Text color="secondary">Not logged: this sandbox reaches the internet directly.</Text>
  if (mode === 'off') return <Text color="secondary">No internet.</Text>

  async function allow() {
    if (!allowing) return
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

  const rows = sortHosts(hosts ?? [])
  return (
    <VStack gap={3}>
      <Text color="secondary">Only the sites on the template's list can be reached. Every request is logged by host, never by page or content.</Text>
      {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
      {hosts === null ? (
        <Skeleton width="100%" height={120} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing reached yet" description="Sites the sandbox asks for show up here." isCompact />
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
                  {!h.allowed && <Button label="Allow this site" size="sm" isDisabled={template.built_in === true} onClick={() => setAllowing(h.host)} />}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {template.built_in === true && <Text type="supporting" color="secondary">This is a built-in template, so its list cannot change. Make a copy of the template to allow more sites.</Text>}
      <FormDialog
        isOpen={allowing !== null}
        onClose={() => setAllowing(null)}
        width={440}
        title={`Allow ${allowing ?? 'this site'}?`}
        isBusy={busy}
        action={{ label: 'Allow site', isLoading: busy, onClick: () => void allow() }}
      >
        <Text>{`This adds ${allowing ?? 'the site'} to the template's list. Every sandbox made from the template can then reach it, and running ones pick it up within seconds.`}</Text>
      </FormDialog>
    </VStack>
  )
}
