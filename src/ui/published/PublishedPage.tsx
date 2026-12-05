'use client'

/**
 * Published: the sites agents and bots put at a real address. A row per site (name, address, where, when it was
 * last published, by whom) with Open, Copy link and Unpublish (asks first). Shared by Chat mode (`/published`) and
 * Bot mode (`/bots/published`, narrowed to bots through the page scope, with a From picker).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { pixel, Table, type TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { VStack } from '@astryxdesign/core/VStack'
import { GlobeAltIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { PublishedSite } from '@/api/types'
import { destinationLabel, siteSize } from '@/chat/publish-site'
import { goToLogin } from '@/chat/use-conversation'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FormDialog } from '@/ui/shared/FormDialog'
import { usePageScope } from '@/ui/shared/page-scope'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'
import { SourcePicker } from '@/ui/shared/SourcePicker'
import { useInBotMode } from '@/ui/shell/section-href'

/** A site as a table row (a mapped type, so it has the index signature `Table` asks for). */
type SiteRow = { [K in keyof PublishedSite]: PublishedSite[K] }

/** Width of the page column. */
const COLUMN_WIDTH = 960

export function PublishedPage() {
  const scope = usePageScope()
  const inBots = useInBotMode()
  const [sites, setSites] = useState<PublishedSite[] | null>(null)
  const [names, setNames] = useState<Map<string, string | null>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [from, setFrom] = useState('')
  const [asking, setAsking] = useState<PublishedSite | null>(null)
  const [busy, setBusy] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [list, agents, bots] = await Promise.all([
        api.listPublished(),
        api.listAgents().catch(() => ({ data: [] })),
        api.listBots().catch(() => ({ data: [] })),
      ])
      setSites(list.data)
      setNames(new Map([...agents.data.map((agent) => [agent.id, agent.name] as const), ...bots.data.map((bot) => [bot.id, bot.name] as const)]))
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load published sites.')
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function unpublish() {
    if (asking === null) return
    setBusy(true)
    setRemoveError(null)
    try {
      await api.unpublish(asking.id)
      setSites((rows) => rows?.filter((row) => row.id !== asking.id) ?? null)
      setAsking(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setRemoveError(err instanceof ApiError ? err.message : 'Could not unpublish. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const byWhom = (site: PublishedSite) => {
    const id = site.bot_id ?? site.agent_id
    return id === null ? '' : names.get(id) ?? ''
  }
  // In Bot mode only sites a bot published count; the From picker narrows to one bot.
  const shown = (sites ?? []).filter((site) => scope === null || (site.bot_id !== null && (from === '' || site.bot_id === from)))
  const anyHere = (sites ?? []).some((site) => scope === null || site.bot_id !== null)

  const columns: TableColumn<SiteRow>[] = [
    { key: 'name', header: 'Name', renderCell: (site) => (
      <VStack gap={0.5}>
        <Text weight="medium" maxLines={1}>{site.name}</Text>
        <Text type="supporting" color="secondary">{siteSize(site.files, site.size_bytes)}</Text>
      </VStack>
    ) },
    { key: 'url', header: 'Address', renderCell: (site) => <Link href={site.url} target="_blank" rel="noopener noreferrer"><Text maxLines={1}>{site.url.replace(/^https?:\/\//u, '')}</Text></Link> },
    { key: 'where', header: 'Where', width: pixel(120), renderCell: (site) => <Text type="supporting">{destinationLabel(site.destination)}</Text> },
    { key: 'when', header: 'Last published', width: pixel(140), renderCell: (site) => <Timestamp value={new Date(site.updated_at * 1000).toISOString()} format="relative" type="supporting" /> },
    { key: 'by', header: 'By', width: pixel(140), renderCell: (site) => <Text type="supporting" color="secondary" maxLines={1}>{byWhom(site) || '—'}</Text> },
    { key: 'actions', header: '', width: pixel(240), align: 'end', renderCell: (site) => (
      <HStack gap={1} vAlign="center" hAlign="end">
        <Button label="Open" size="sm" variant="secondary" href={site.url} target="_blank" rel="noopener noreferrer" />
        <CopyButton text={site.url} label={`Copy link to ${site.name}`} />
        <Button label="Unpublish" size="sm" variant="ghost" onClick={() => { setRemoveError(null); setAsking(site) }} />
      </HStack>
    ) },
  ]

  return (
    <div style={{ width: '100%', maxWidth: COLUMN_WIDTH, margin: '0 auto', padding: PAGE_PADDING }}>
      <VStack gap={4}>
        <VStack gap={1}>
          <PageTitle>Published</PageTitle>
          <Text type="supporting" color="secondary">
            {inBots ? 'Sites your bots put online.' : 'Sites your agents and bots put online. Anyone with the address can open them.'}
          </Text>
        </VStack>
        {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
        {sites === null && error === null ? (
          <VStack gap={3}><Skeleton height={44} index={0} /><Skeleton height={44} index={1} /></VStack>
        ) : sites !== null && !anyHere ? (
          <EmptyState
            icon={<Icon icon={GlobeAltIcon} size="lg" color="secondary" />}
            title="Nothing published yet."
            description={inBots ? 'Ask a bot to publish what it built. It asks you first.' : 'Ask an agent or a bot to publish a site it built. It asks you first.'}
          />
        ) : sites !== null && (
          <VStack gap={3}>
            <SourcePicker value={from} onChange={setFrom} allLabel="all bots" />
            {shown.length === 0
              ? <Text type="supporting" color="secondary">Nothing published by this bot yet.</Text>
              : <Table<SiteRow> aria-label="Published sites" density="compact" data={shown} columns={columns} idKey="id" />}
          </VStack>
        )}
      </VStack>
      <FormDialog
        isOpen={asking !== null}
        onClose={() => setAsking(null)}
        title="Unpublish this site?"
        subtitle={asking?.name}
        isBusy={busy}
        note="The address stops working."
        action={{ label: 'Unpublish', variant: 'destructive', isLoading: busy }}
        onSubmit={(event) => { event.preventDefault(); void unpublish() }}
      >
        <Text>{asking === null ? '' : `${asking.url} will be taken offline${asking.destination === 'netlify' ? ' and its Netlify site deleted' : ''}.`}</Text>
        {removeError !== null && <Banner status="error" title={removeError} />}
      </FormDialog>
    </div>
  )
}

