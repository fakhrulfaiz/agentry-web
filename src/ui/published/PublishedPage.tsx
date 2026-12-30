'use client'

/**
 * Published: put a site online and look after the ones that are. Ask for a new site (an agent or bot builds and
 * publishes it), connect the hosts it can go to, and a row per site (name, address, where, when, by whom) with Open,
 * its chat, Copy link and Unpublish (asks first). Shared by Chat mode (`/published`) and
 * Bot mode (`/bots/published`, narrowed to bots through the page scope, with a From picker).
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { pixel, Table, type TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowTopRightOnSquareIcon, AtSymbolIcon, GlobeAltIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { PublishedSite, VaultSecretList } from '@/api/types'
import { useFeature } from '@/ui/shell/features'
import { setDraft } from '@/chat/draft'
import { destinationLabel, siteSize } from '@/chat/publish-site'
import { goToLogin } from '@/chat/use-conversation'
import { PUBLISH_HOSTS } from '@/publish/hosts'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FormDialog } from '@/ui/shared/FormDialog'
import { useChatHref, usePageScope } from '@/ui/shared/page-scope'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'
import { SourcePicker } from '@/ui/shared/SourcePicker'
import { useCachedState } from '@/ui/page-cache'
import { DomainDialog } from './DomainDialog'
import { PublishHosts } from './PublishHosts'
import { PublishSite, type SiteBuilders } from './PublishSite'

/** A site as a table row (a mapped type, so it has the index signature `Table` asks for). */
type SiteRow = { [K in keyof PublishedSite]: PublishedSite[K] }

/** Where people find it: the person's own domain once that works. */
const addressOf = (site: Pick<PublishedSite, 'url' | 'domain' | 'domain_live'>): string => site.domain && site.domain_live === true ? `https://${site.domain}/` : site.url

/** Below this width the table keeps to name, address and actions. */
const WIDE_QUERY = '(min-width: 720px)'
const canMatch = () => typeof window.matchMedia === 'function'
const subscribeWide = (notify: () => void) => {
  if (!canMatch()) return () => undefined
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}
const useIsWide = () => useSyncExternalStore(subscribeWide, () => !canMatch() || window.matchMedia(WIDE_QUERY).matches, () => true)

/** Width of the page column. */
const COLUMN_WIDTH = 960

export function PublishedPage({ builders }: { builders?: SiteBuilders }) {
  const botsOn = useFeature('bots')
  const isWide = useIsWide()
  const router = useRouter()
  const scope = usePageScope()
  const chatHref = useChatHref()
  const [vault, setVault] = useCachedState<VaultSecretList>('published.vault')
  const loadVault = useCallback(() => {
    // Without the Vault the hosts section stays away; the sites still show.
    api.listVaultSecrets().then(setVault, () => setVault(null))
  }, [])
  useEffect(loadVault, [loadVault])
  const [sites, setSites] = useCachedState<PublishedSite[]>('published.sites')
  const [cachedNames, setNames] = useCachedState<Map<string, string | null>>('published.names')
  const names = useMemo(() => cachedNames ?? new Map<string, string | null>(), [cachedNames])
  const [error, setError] = useState<string | null>(null)
  const [from, setFrom] = useState('')
  const [asking, setAsking] = useState<PublishedSite | null>(null)
  const [domainOf, setDomainOf] = useState<PublishedSite | null>(null)
  const [busy, setBusy] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [list, agents, bots] = await Promise.all([
        api.listPublished(),
        api.listAgents().catch(() => ({ data: [] })),
        botsOn ? api.listBots().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ])
      setSites(list.data)
      setNames(new Map([...agents.data.map((agent) => [agent.id, agent.name] as const), ...bots.data.map((bot) => [bot.id, bot.name] as const)]))
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load published sites.')
    }
  }, [botsOn])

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
    { key: 'url', header: 'Address', renderCell: (site) => <Link href={addressOf(site)} target="_blank" rel="noopener noreferrer"><Text maxLines={1}>{addressOf(site).replace(/^https?:\/\//u, '')}</Text></Link> },
    { key: 'where', header: 'Where', width: pixel(100), renderCell: (site) => <Text type="supporting">{destinationLabel(site.destination)}</Text> },
    { key: 'when', header: 'Last published', width: pixel(125), renderCell: (site) => <Timestamp value={new Date(site.updated_at * 1000).toISOString()} format="relative" type="supporting" /> },
    { key: 'by', header: 'By', width: pixel(105), renderCell: (site) => <Text type="supporting" color="secondary" maxLines={1}>{byWhom(site) || '—'}</Text> },
    { key: 'actions', header: '', width: pixel(330), align: 'end', renderCell: (site) => (
      <HStack gap={1} wrap="wrap" vAlign="center" hAlign="end">
        <IconButton label="Open" tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} size="sm" variant="ghost" href={addressOf(site)} target="_blank" rel="noopener noreferrer" />
        {/* Its chat is where to ask for changes; publishing the same name updates the same address. */}
        {site.session_id !== null && (site.bot_id === null || scope !== null) && <Button label="Change" size="sm" variant="ghost" href={chatHref(site.session_id)} />}
        <CopyButton text={addressOf(site)} label={`Copy link to ${site.name}`} />
        {/* An older API does not know domains; an Agentry link has none. */}
        {site.domain !== undefined && site.destination !== 'agentry' && <IconButton label={`Domain of ${site.name}`} tooltip={site.domain === null || site.domain_live === true ? 'Your own domain' : `${site.domain} does not work yet`} icon={<Icon icon={AtSymbolIcon} size="sm" />} size="sm" variant="ghost" onClick={() => setDomainOf(site)} />}
        <Button label="Unpublish" size="sm" variant="ghost" onClick={() => { setRemoveError(null); setAsking(site) }} />
      </HStack>
    ) },
  ]

  const agentry = (sites ?? []).some((site) => site.destination === 'agentry')
  // Connected hosts first; an Agentry link is the server's setting, which the web cannot see, so it stays on offer.
  const targets = PUBLISH_HOSTS.filter((host) => host.secret === null || vault?.data.some((secret) => secret.name === host.secret)).map((host) => host.id)

  const shownColumns = isWide ? columns : columns.filter((column) => ['name', 'url', 'actions'].includes(column.key))

  return (
    <div style={{ width: '100%', maxWidth: COLUMN_WIDTH, margin: '0 auto', padding: PAGE_PADDING }}>
      <VStack gap={4}>
        <PageTitle>Published</PageTitle>
        <VStack gap={3} as="section" aria-labelledby="published-new">
          <Heading level={2} id="published-new">Publish a site</Heading>
          <PublishSite
            hosts={targets}
            builders={builders}
            onNewChat={(message) => {
              setDraft(message)
              router.push('/')
            }}
          />
        </VStack>
        {vault !== null && (
          <VStack gap={3} as="section" aria-labelledby="published-hosts">
            <Heading level={2} id="published-hosts">Where it can go</Heading>
            <PublishHosts vault={vault} hasAgentryLink={agentry} onChanged={loadVault} />
          </VStack>
        )}
        <Heading level={2}>Your sites</Heading>
        {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
        {sites === null && error === null ? (
          <VStack gap={3}><Skeleton height={44} index={0} /><Skeleton height={44} index={1} /></VStack>
        ) : sites !== null && !anyHere ? (
          <EmptyState
            icon={<Icon icon={GlobeAltIcon} size="lg" color="secondary" />}
            title="Nothing published yet."
          />
        ) : sites !== null && (
          <VStack gap={3}>
            <SourcePicker value={from} onChange={setFrom} allLabel="all bots" />
            {shown.length === 0
              ? <Text type="supporting" color="secondary">Nothing published by this bot yet.</Text>
              : <Table<SiteRow> aria-label="Published sites" density="compact" data={shown} columns={shownColumns} idKey="id" />}
          </VStack>
        )}
      </VStack>
      {domainOf !== null && <DomainDialog key={domainOf.id} site={domainOf} onClose={() => { setDomainOf(null); void load() }} />}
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

