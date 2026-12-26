'use client'

/**
 * The Sandboxes page: Environments (where agents run, with their state and
 * files), Templates (reusable setups) and Machines (where an
 * environment can run, with an admin's controls, and what each kind gives you).
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Layout, LayoutContent, LayoutFooter, StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { VStack } from '@astryxdesign/core/VStack'
import { CircleStackIcon, CommandLineIcon, CubeTransparentIcon, DocumentDuplicateIcon, ExclamationTriangleIcon, FolderOpenIcon, MagnifyingGlassIcon, PencilIcon, PlusIcon, ServerIcon, Square3Stack3DIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState, useMemo } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { EnvironmentSnapshot, Me, SandboxEnvironment, SandboxPlace, SandboxProvider, SandboxRuntimes, SandboxServiceList, SandboxTemplate } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard, Fact } from '@/ui/cards/EntityCard'
import { IconTile } from '@/ui/shared/IconTile'
import { environmentName, fieldWords, providerBlurb, providerTitle, templateSummary, placesToRun, initialPlace, placeKindTitle, gpuLabel } from './format'
import { HERE, locationOf, locationsOf, markUnreachable, namePlaces, newSandboxLocations, placeOf, startLocation, type Location } from '@/sandboxes/services'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { WhereField } from './WhereField'
import { TemplateDetailsDialog } from './TemplateDetails'
import { TemplateEditorDialog } from './TemplateEditorDialog'
import { EnvironmentCard, Section } from './EnvironmentCard'
import { filterEnvironments, groupEnvironments, summarize, type ListFilter } from './overview'
import { useEnvironmentChats } from './use-environment-chats'
import { DeleteEnvironmentDialog } from './DeleteEnvironmentDialog'
import { ElsewhereSection } from './ElsewhereSection'
import { RenameEnvironmentDialog } from './RenameEnvironmentDialog'
import { NewFromDialog, SnapshotList } from './SnapshotsPanel'
import { levelShort, snapshotSource } from './snapshots'
import { ago } from './overview'
import { useCachedState } from '@/ui/page-cache'
import { Entrance } from '@/ui/shared/Entrance'
import { usePageScope } from '@/ui/shared/page-scope'
import { useInBotMode } from '@/ui/shell/section-href'
import { RunsOnTab } from './RunsOnTab'
import { ComputersSection } from './ComputersSection'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'

const COLUMN_WIDTH = 1000
type View = 'environments' | 'templates' | 'runs-on'
/** While any environment is changing state, the list refreshes this often. */
const SETTLING_POLL_MS = 3000

function Meta({ icon, children }: { icon: typeof FolderOpenIcon; children: string }) {
  return <Fact icon={<Icon icon={icon} size="sm" color="secondary" />}>{children}</Fact>
}

const providerIcon = (name: string) => (name === 'local' ? ServerIcon : CubeTransparentIcon)
const settling = (env: SandboxEnvironment) => env.status === 'pending' || env.sandbox?.state === 'provisioning' || env.sandbox?.state === 'deleting'

type NewEnvironmentInput = { templateId?: string; provider?: string; serviceId?: string; name?: string; place?: string; snapshotId?: string }

function NewEnvironmentDialog({
  isOpen, onClose, templates, locations, places, snapshots, environments, onCreate,
}: { isOpen: boolean; onClose(): void; templates: SandboxTemplate[]; locations: Location[]; places: SandboxPlace[]; snapshots: EnvironmentSnapshot[]; environments: SandboxEnvironment[]; onCreate(input: NewEnvironmentInput): void }) {
  const [name, setName] = useState('')
  const [where, setWhere] = useState('')
  const [place, setPlace] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [snapshotId, setSnapshotId] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setName('')
    pick(startLocation(locations)?.id ?? '')
    // Starts over only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const at = locations.find((l) => l.id === where)
  const provider = at?.provider ?? ''
  const machinesAt = (location: Location | undefined) => (location?.provider === 'sandbox' ? places.filter((p) => p.service_id === undefined || p.service_id === location.serviceId) : [])
  const machines = machinesAt(at)
  function pick(id: string) {
    setWhere(id)
    setPlace(initialPlace(machinesAt(locations.find((l) => l.id === id))))
    setTemplateId('')
    setSnapshotId('')
  }
  // Only templates made for the chosen place can start here.
  const fitting = templates.filter((t) => t.provider === provider)
  const chosen = fitting.find((t) => t.id === templateId)
  const names = new Map(environments.map((e) => [e.id, environmentName(e)]))
  // A snapshot starts only on the service that holds it.
  const offered = snapshots.filter((x) => x.service_id === undefined || at?.serviceId === undefined || x.service_id === at.serviceId)
  const snapshot = offered.find((x) => x.id === snapshotId)
  // A disk or running-state snapshot only starts where it was taken.
  const locked = snapshot !== undefined && snapshot.level !== 'workspace'

  // Setting up a sandbox can take minutes: the server answers at once with a record that is still setting up, and the list shows it.
  function create() {
    onCreate({ ...(snapshot ? { snapshotId: snapshot.id } : templateId ? { templateId } : {}), ...(provider ? { provider } : {}), ...(at?.serviceId ? { serviceId: at.serviceId } : {}), ...(provider === 'sandbox' && (locked ? snapshot.place : place) ? { place: locked ? snapshot.place : place } : {}), ...(name.trim() ? { name: name.trim() } : {}) })
    onClose()
  }

  return (
    <Dialog isOpen={isOpen} onOpenChange={(open: boolean) => !open && onClose()} purpose="form" width={520}>
      <Layout
        header={<DialogHeader title="New sandbox" onOpenChange={(open: boolean) => !open && onClose()} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              {locations.length > 1 && <WhereField locations={locations} value={where || undefined} onChange={pick} />}
              {machines.length > 1 && (
                <Selector
                  label="Machine"
                  options={machines.map((pl) => ({ value: pl.id, label: pl.name, description: [placeKindTitle(pl.kind), pl.available ? gpuLabel(pl.gpus?.count) : (pl.reason ?? 'Not available right now.')].filter(Boolean).join(', '), disabled: !pl.available }))}
                  value={place || undefined}
                  onChange={(v) => { if (v) { setPlace(v); setTemplateId(''); setSnapshotId('') } }}
                />
              )}
              <TextInput label="Name" isOptional placeholder="Data analysis" value={name} onChange={setName} />
              <Selector
                label="Template"
                options={[{ value: '', label: 'Start from nothing' }, ...fitting.map((t) => ({ value: t.id, label: t.name || 'Untitled template', description: templateSummary(t) }))]}
                value={templateId}
                onChange={setTemplateId}
                isDisabled={fitting.length === 0 || snapshot !== undefined}
              />
              {provider === 'sandbox' && offered.length > 0 && (
                <Selector
                  label="Start from a snapshot"
                  isOptional
                  options={[{ value: '', label: 'No snapshot' }, ...offered.map((x) => ({ value: x.id, label: x.name, description: `${levelShort[x.level]} · ${snapshotSource(x, names)} · ${ago(x.created_at)}` }))]}
                  value={snapshotId}
                  onChange={setSnapshotId}
                />
              )}
              {chosen && chosen.unsupported_fields.length > 0 && (
                <Banner status="warning" title={`This template sets ${fieldWords(chosen.unsupported_fields)}, which ${providerTitle(chosen.provider).toLowerCase()} cannot apply, so it will not start.`} />
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="ghost" onClick={onClose} />
              <Button label="Create sandbox" variant="primary" isDisabled={at === undefined || at.isDown} onClick={create} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  )
}

/** The Providers tab: one card per place to run, with what each one has. */
function ProviderCard({ provider: p, runtimes }: { provider: SandboxProvider; runtimes: SandboxRuntimes | null }) {
  const down = p.available === false
  const image = p.default_image
  const software: string[] = []
  if (p.name === 'local' && runtimes?.available) {
    if (runtimes.node) software.push(`Node ${runtimes.node}`)
    if (runtimes.python) software.push(`Python ${runtimes.python}`)
    if (runtimes.pnpm) software.push(`pnpm ${runtimes.pnpm}`)
  }
  if (image?.runtimes) software.push(...Object.entries(image.runtimes).map(([k, v]) => `${k === 'node' ? 'Node' : k === 'python' ? 'Python' : k} ${v}`))
  const packages = p.name === 'local' ? Object.keys(runtimes?.python_packages ?? {}) : (image?.python_packages ?? [])
  return (
    <EntityCard
      title={providerTitle(p.name)}
      leading={<IconTile icon={providerIcon(p.name)} hue={down ? 'slate' : p.name === 'local' ? 'teal' : 'blue'} />}
      trailing={
        <HStack gap={2} vAlign="center">
          <StatusDot variant={down ? 'error' : 'success'} label={down ? 'Unavailable' : 'Available'} />
          <Text type="supporting" color="secondary">{down ? 'Unavailable' : p.default ? 'Default' : 'Available'}</Text>
        </HStack>
      }
      footer={software.map((s) => <Meta key={s} icon={CommandLineIcon}>{s}</Meta>)}
    >
      <VStack gap={2}>
        {down ? <Banner status="error" title={p.reason ?? 'Not available right now.'} /> : <Text type="supporting" color="secondary">{providerBlurb(p.name)}</Text>}
        {image && <Text type="supporting" color="secondary">{`Standard image ${image.name}${image.tools?.length ? `, with ${image.tools.join(', ')}` : ''}.`}</Text>}
        {packages.length > 0 && (
          <Text type="supporting" color="secondary">
            {`Python includes ${packages.slice(0, 6).join(', ')}${packages.length > 6 ? ` and ${packages.length - 6} more` : ''}.`}
          </Text>
        )}
        <Text type="supporting" color="secondary">
          {p.capabilities.templateFields.length > 0 ? `Templates can set ${fieldWords(p.capabilities.templateFields)}.` : 'Templates cannot change anything here.'}
          {p.version ? ` Docker ${p.version}.` : ''}
        </Text>
        {!p.capabilities.exec && <Text type="supporting" color="secondary">Cannot run an agent&apos;s tools, so chats cannot use it yet.</Text>}
      </VStack>
    </EntityCard>
  )
}

export function SandboxesPage() {
  const [view, setView] = useState<View>('environments')
  // Settings and bots link straight to where things run.
  useEffect(() => { if (new URLSearchParams(window.location.search).get('view') === 'runs-on') setView('runs-on') }, [])
  const scope = usePageScope()
  const inBots = useInBotMode()
  const [loadedEnvironments, setEnvironments] = useCachedState<SandboxEnvironment[]>('sandboxes.environments')
  const [services, setServices] = useCachedState<SandboxServiceList>('sandboxes.services')
  const environments = useMemo(() => (loadedEnvironments === null ? null : markUnreachable(loadedEnvironments, services)), [loadedEnvironments, services])
  const [templates, setTemplates] = useCachedState<SandboxTemplate[]>('sandboxes.templates')
  const [providers, setProviders] = useCachedState<SandboxProvider[]>('sandboxes.providers')
  const inApp = useInDesktopApp()
  const hasHost = inApp && (providers ?? []).some((p) => p.name === 'host')
  const serverTitle = hasHost ? "Agentry's folder" : 'Without isolation'
  const [runtimes, setRuntimes] = useCachedState<SandboxRuntimes>('sandboxes.runtimes')
  const [me, setMe] = useCachedState<Me>('sandboxes.me')
  const [cachedSnapshots, setSnapshots] = useCachedState<EnvironmentSnapshot[]>('sandboxes.snapshots')
  const snapshots = cachedSnapshots ?? []
  const [snapNewFrom, setSnapNewFrom] = useState<EnvironmentSnapshot | null>(null)
  const [snapDeleting, setSnapDeleting] = useState<EnvironmentSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'environment' | 'template' | null>(null)
  const startCreate = (input: NewEnvironmentInput) => {
    api.createSandboxEnvironment(input).then(
      async (created) => {
        const list = await api.listSandboxEnvironments().catch(() => null)
        if (list) setEnvironments(list.data)
        else setEnvironments((cur) => [created, ...(cur ?? [])])
      },
      (err: unknown) => {
        if (isSignedOut(err)) return goToLogin()
        setError(err instanceof ApiError ? err.message : 'Could not create the sandbox.')
      },
    )
  }
  const [removing, setRemoving] = useState<SandboxTemplate | null>(null)
  const [viewing, setViewing] = useState<SandboxTemplate | null>(null)
  const [editing, setEditing] = useState<{ mode: 'edit' | 'duplicate'; template: SandboxTemplate } | null>(null)
  const [renaming, setRenaming] = useState<SandboxEnvironment | null>(null)
  const [deletingEnv, setDeletingEnv] = useState<SandboxEnvironment | null>(null)
  const [acting, setActing] = useState<string | null>(null)
  const replaceEnvironment = (updated: SandboxEnvironment) => setEnvironments((cur) => (cur ?? []).map((e) => (e.id === updated.id ? updated : e)))

  /** Start or stop a sandbox from its card; the answer is the updated environment. */
  async function lifecycle(env: SandboxEnvironment, action: 'start' | 'stop') {
    setActing(env.id)
    setError(null)
    try {
      replaceEnvironment(action === 'start' ? await api.startSandboxEnvironment(env.id) : await api.stopSandboxEnvironment(env.id))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : `Could not ${action} ${environmentName(env)}.`)
    } finally {
      setActing(null)
    }
  }

  async function removeEnvironment(deleteSnapshots: boolean) {
    const env = deletingEnv
    if (!env) return
    setDeletingEnv(null)
    setActing(env.id)
    try {
      await api.deleteSandboxEnvironment(env.id, { deleteSnapshots })
      setEnvironments((cur) => (cur ?? []).filter((e) => e.id !== env.id))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : `Could not delete ${environmentName(env)}.`)
    } finally {
      setActing(null)
    }
  }

  const load = useCallback(async () => {
    try {
      const [envs, tpls, provs] = await Promise.all([api.listSandboxEnvironments(), api.listSandboxTemplates(), api.listSandboxProviders()])
      setEnvironments(envs.data)
      setTemplates(tpls.data)
      setProviders(provs.data)
      setError(null)
      // The runtimes are informative; an older backend without the endpoint just shows less.
      // Not an admin (or an older API without /me): no admin controls.
      api.getMe().then(setMe, () => setMe(null))
      api.listSandboxRuntimes().then(setRuntimes, () => undefined)
      Promise.resolve().then(() => api.listSandboxServices()).then((list) => { if (list?.data !== undefined) setServices(list) }, () => undefined)
      api.listAllEnvironmentSnapshots().then((page) => setSnapshots(page.data), () => undefined)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load sandboxes.')
      setEnvironments((cur) => cur ?? [])
      setTemplates((cur) => cur ?? [])
      setProviders((cur) => cur ?? [])
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // An environment that is setting up or being deleted settles on its own: refresh until it does.
  const anySettling = environments?.some(settling) ?? false
  useEffect(() => {
    if (!anySettling) return
    const timer = setInterval(() => {
      api.listSandboxEnvironments().then((page) => setEnvironments(page.data), () => undefined)
    }, SETTLING_POLL_MS)
    return () => clearInterval(timer)
  }, [anySettling])

  const places = useMemo(() => namePlaces((providers ?? []).flatMap((p) => p.places ?? []), services), [providers, services])
  const locations = useMemo(() => locationsOf(providers ?? [], services, inApp), [providers, services, inApp])
  // Outside the desktop app a template is for a sandbox; one made for a plain folder keeps that.
  const templateProviders = (own?: string) => {
    const all = providers ?? []
    return inApp || !all.some((p) => p.name === 'sandbox') ? all : all.filter((p) => p.name === 'sandbox' || p.name === own)
  }
  const [query, setQuery] = useState('')
  const [listFilter, setListFilter] = useState<ListFilter>('all')
  const [placeFilter, setPlaceFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  // This computer is not a sandbox: it has its place under Your computers.
  const isHere = (env: SandboxEnvironment) => env.provider === 'host' && scope?.featuredEnvironmentIds.has(env.id) !== true
  const here = inApp ? (environments ?? []).filter(isHere) : []
  const sandboxes = (environments ?? []).filter((env) => !isHere(env) && (inApp || env.provider !== 'host'))
  const shown = filterEnvironments(sandboxes, { query, filter: listFilter, place: placeFilter, location: locationFilter, locations }, places, templates ?? [])
  // In Bot mode the bots' computers come first, in a section of their own.
  const featured = scope === null ? [] : shown.filter((e) => scope.featuredEnvironmentIds.has(e.id))
  const groups = groupEnvironments(scope === null ? shown : shown.filter((e) => !scope.featuredEnvironmentIds.has(e.id)), places)
  // The location is a filter once there are several; a machine only where one service has several.
  const usedLocations = locations.filter((l) => (inApp || l.id !== HERE) && (environments ?? []).some((e) => locationOf(e, locations)?.id === l.id))
  const usedPlaces = usedLocations.length > 1 ? [] : places.filter((p) => (environments ?? []).some((e) => placeOf(e, places) === p))
  const filtering = query.trim() !== '' || listFilter !== 'all' || placeFilter !== '' || locationFilter !== ''
  const clearFilters = () => { setQuery(''); setListFilter('all'); setPlaceFilter(''); setLocationFilter('') }
  const orphans = snapshots.filter((x) => x.environment_id === null || !(environments ?? []).some((e) => e.id === x.environment_id))
  const chatsByEnv = useEnvironmentChats()
  // Coming back to the tab shows the machines' current state.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      api.listSandboxEnvironments().then((page) => setEnvironments(page.data), () => undefined)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const loading = environments === null || templates === null || providers === null

  async function removeSnapshot() {
    const snap = snapDeleting
    if (!snap) return
    setSnapDeleting(null)
    try {
      await api.deleteEnvironmentSnapshot(snap.id)
      setSnapshots((cur) => (cur ?? []).filter((x) => x.id !== snap.id))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not delete the snapshot.')
    }
  }

  async function removeTemplate() {
    if (!removing) return
    try {
      await api.deleteSandboxTemplate(removing.id)
      setRemoving(null)
      void load()
    } catch (err) {
      setRemoving(null)
      setError(err instanceof ApiError ? err.message : 'Could not delete the template.')
    }
  }

  const environmentCard = (env: SandboxEnvironment, isBots = false) => (
    <EnvironmentCard
      key={env.id}
      env={env}
      template={templates?.find((t) => t.id === env.template_id)}
      places={places}
      hasWhere={usedLocations.length > 1 || usedPlaces.length > 1}
      chats={chatsByEnv ? (chatsByEnv.get(env.id)?.length ?? 0) : null}
      busy={acting === env.id}
      {...(isBots && scope?.environmentUsers?.get(env.id) ? { users: scope.environmentUsers.get(env.id)! } : {})}
      onRename={() => setRenaming(env)}
      onDelete={() => setDeletingEnv(env)}
      onLifecycle={(action) => void lifecycle(env, action)}
    />
  )

  return (
    <div style={{ width: '100%', maxWidth: COLUMN_WIDTH, margin: '0 auto', padding: PAGE_PADDING }}>
      <VStack gap={4}>
        <VStack gap={1}>
          <PageTitle>{inBots ? 'Sandboxes & computers' : 'Sandboxes'}</PageTitle>
          {view === 'environments' && sandboxes.length > 0 && <Text type="supporting" color="secondary">{summarize(sandboxes, places)}</Text>}
        </VStack>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <HStack gap={1} vAlign="center" role="group" aria-label="Sandboxes view">
              <ToggleButton label="Sandboxes" size="sm" isPressed={view === 'environments'} onPressedChange={() => setView('environments')} />
              <ToggleButton label="Templates" size="sm" isPressed={view === 'templates'} onPressedChange={() => setView('templates')} />
              <ToggleButton label={inApp ? 'Runs on' : 'Services'} size="sm" isPressed={view === 'runs-on'} onPressedChange={() => setView('runs-on')} />
            </HStack>
          </StackItem>
          {view === 'environments' && <Button label="New sandbox" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" onClick={() => setDialog('environment')} />}
          {view === 'templates' && <Button label="New template" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" onClick={() => setDialog('template')} />}
        </HStack>
        {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}

        {view === 'environments' && <ComputersSection services={services} here={here.map((env) => environmentCard(env))} />}
        <Entrance key={view}>
          {loading ? (
            <Skeleton height={160} />
          ) : view === 'environments' ? (
            sandboxes.length === 0 ? (
              <EmptyState
                icon={<Icon icon={CircleStackIcon} size="lg" color="secondary" />}
                title="No sandboxes yet."
                actions={<Button label="New sandbox" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setDialog('environment')} />}
              />
            ) : (
              <VStack gap={5}>
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <VStack maxWidth={320}>
                    <TextInput label="Search sandboxes" isLabelHidden type="search" size="sm" placeholder="Search sandboxes" startIcon={MagnifyingGlassIcon} value={query} onChange={setQuery} hasClear />
                  </VStack>
                  <HStack gap={1} vAlign="center" role="group" aria-label="Filter sandboxes">
                    {([['all', 'All'], ['running', 'Running'], ['stopped', 'Stopped'], ['server', serverTitle], ['unavailable', 'Unavailable']] as const).filter(([value]) => value !== 'server' || groups.server.length > 0 || listFilter === 'server').map(([value, label]) => (
                      <ToggleButton key={value} label={label} size="sm" isPressed={listFilter === value} onPressedChange={() => setListFilter(value)} />
                    ))}
                  </HStack>
                  {usedLocations.length > 1 && (
                    <Selector label="Where" isLabelHidden size="sm" value={locationFilter} onChange={(v) => setLocationFilter(v ?? '')} options={[{ value: '', label: 'Everywhere' }, ...usedLocations.map((l) => ({ value: l.id, label: l.name }))]} />
                  )}
                  {usedPlaces.length > 1 && (
                    <Selector label="Place" isLabelHidden size="sm" value={placeFilter} onChange={(v) => setPlaceFilter(v ?? '')} options={[{ value: '', label: 'All places' }, ...usedPlaces.map((p) => ({ value: p.id, label: p.name }))]} />
                  )}
                </HStack>
                {filtering && shown.length === 0 && (
                  <HStack gap={2} vAlign="center">
                    <Text type="supporting">No sandboxes match.</Text>
                    <Button label="Clear" size="sm" variant="ghost" onClick={clearFilters} />
                  </HStack>
                )}
                {([['Bot sandboxes', featured], ['Running', groups.running], ['Stopped', groups.stopped], [serverTitle, groups.server], ['Not reachable', groups.unavailable]] as const).map(([title, list]) =>
                  list.length === 0 ? null : (
                    <Section key={title} title={title} count={list.length}>
                      {list.map((env) => environmentCard(env, title === 'Bot sandboxes'))}
                    </Section>
                  ),
                )}
                {orphans.length > 0 && (
                  <VStack gap={2} role="group" aria-label="Saved snapshots">
                    <HStack gap={2} vAlign="center">
                      <Text type="label" weight="medium">Saved snapshots</Text>
                      <Text type="supporting" color="secondary">{orphans.length}</Text>
                    </HStack>
                    <SnapshotList label="Saved snapshots" snaps={orphans} onNewFrom={setSnapNewFrom} onDelete={setSnapDeleting} />
                  </VStack>
                )}
              </VStack>
            )
          ) : view === 'templates' ? (
            templates.length === 0 ? (
              <EmptyState
                icon={<Icon icon={DocumentDuplicateIcon} size="lg" color="secondary" />}
                title="No templates yet."
                actions={<Button label="New template" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setDialog('template')} />}
              />
            ) : (
              <CardGrid label="Templates">
                {templates.map((tpl) => (
                  <EntityCard
                    key={tpl.id}
                    title={tpl.name || 'Untitled template'}
                    href={`#${tpl.id}`}
                    onClick={(event) => { event.preventDefault(); if (tpl.built_in) setViewing(tpl); else setEditing({ mode: 'edit', template: tpl }) }}
                    leading={<IconTile icon={Square3Stack3DIcon} hue="violet" />}
                    trailing={
                      <HStack gap={1} vAlign="center">
                        {!tpl.built_in && <IconButton label={`Edit ${tpl.name || 'template'}`} tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} />} onClick={() => setEditing({ mode: 'edit', template: tpl })} />}
                        <IconButton label={`Duplicate ${tpl.name || 'template'}`} tooltip="Duplicate" size="sm" variant="ghost" icon={<Icon icon={DocumentDuplicateIcon} />} onClick={() => setEditing({ mode: 'duplicate', template: tpl })} />
                        {tpl.built_in ? <Text type="supporting" color="secondary">Built in</Text> : (
                          <MoreMenu label={`More options for ${tpl.name || 'template'}`} size="sm" alignment="end" items={[{ label: 'Delete', variant: 'destructive' as const, onClick: () => setRemoving(tpl) }]} />
                        )}
                      </HStack>
                    }
                    footer={
                      <>
                        <Meta icon={providerIcon(tpl.provider)}>{providerTitle(tpl.provider)}</Meta>
                        {tpl.unsupported_fields.length > 0 && (
                          <Fact icon={<Icon icon={ExclamationTriangleIcon} size="sm" color="warning" />}>
                            {`${providerTitle(tpl.provider)} cannot apply ${fieldWords(tpl.unsupported_fields)}`}
                          </Fact>
                        )}
                      </>
                    }
                  >
                    <Text type="supporting" color="secondary">{templateSummary(tpl)}</Text>
                  </EntityCard>
                ))}
              </CardGrid>
            )
          ) : (
            <RunsOnTab locations={inApp ? locations : locations.filter((l) => l.id !== HERE)} services={services} environments={environments} places={places} me={me} onServices={setServices} onChanged={() => void load()}>
              {providers.length === 0 ? (
                <EmptyState icon={<Icon icon={CommandLineIcon} size="lg" color="secondary" />} title="No providers registered." description="The server has no sandbox provider configured." />
              ) : (
                <VStack gap={2}>
                  <Heading level={2}>What each kind gives you</Heading>
                  <CardGrid label="Providers">
                    {placesToRun(templateProviders()).map((p) => <ProviderCard key={p.name} provider={p} runtimes={runtimes} />)}
                  </CardGrid>
                </VStack>
              )}
            </RunsOnTab>
          )}
        </Entrance>
        {view === 'environments' && !loading && scope === null && <ElsewhereSection services={services} environments={environments} onUsed={(made) => setEnvironments((cur) => [made, ...(cur ?? [])])} />}
      </VStack>

      <NewEnvironmentDialog isOpen={dialog === 'environment'} onClose={() => setDialog(null)} templates={templates ?? []} locations={newSandboxLocations(locations, inApp)} places={places} snapshots={snapshots.filter((x) => x.state === 'ready')} environments={environments ?? []} onCreate={startCreate} />
      <NewFromDialog snapshot={snapNewFrom} onClose={() => setSnapNewFrom(null)} onCreated={() => void load()} />
      <AlertDialog
        isOpen={snapDeleting !== null}
        onOpenChange={(open: boolean) => !open && setSnapDeleting(null)}
        title={`Delete ${snapDeleting?.name ?? 'this snapshot'}?`}
        description="This cannot be undone."
        actionLabel="Delete snapshot"
        onAction={() => void removeSnapshot()}
      />
      <RenameEnvironmentDialog environment={renaming} onClose={() => setRenaming(null)} onRenamed={replaceEnvironment} />
      <DeleteEnvironmentDialog
        environmentId={deletingEnv?.id ?? ''}
        name={deletingEnv ? environmentName(deletingEnv) : 'this sandbox'}
        isElsewhere={deletingEnv?.provider_metadata?.['made_elsewhere'] === '1'}
        isOpen={deletingEnv !== null}
        onClose={() => setDeletingEnv(null)}
        onConfirm={(deleteSnapshots) => void removeEnvironment(deleteSnapshots)}
      />
      <TemplateDetailsDialog template={viewing} onClose={() => setViewing(null)} />
      <TemplateEditorDialog isOpen={dialog === 'template'} onClose={() => setDialog(null)} providers={templateProviders()} onSaved={() => void load()} />
      <TemplateEditorDialog isOpen={editing !== null} onClose={() => setEditing(null)} providers={templateProviders(editing?.template.provider)} mode={editing?.mode} template={editing?.template} onSaved={() => void load()} />
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(open: boolean) => !open && setRemoving(null)}
        title="Delete this template?"
        description="Sandboxes already created from it keep running. You cannot start new ones from it."
        actionLabel="Delete template"
        onAction={() => void removeTemplate()}
      />
    </div>
  )
}
