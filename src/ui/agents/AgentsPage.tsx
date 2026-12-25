'use client'

/**
 * The Agents page: Yours (cards of the user's saved agents and of the external agents, or the empty state) and Library
 * (built-in and source agents to add), with Import (from a link or pasted text) and New agent.
 */
import { usePanelState } from '@/ui/shell/panels/panel-feed'
import { usePanelVisible } from '@/ui/shell/panels/use-panel-visible'
import { avatarOf } from '@/agents/avatar'
import { AgentAvatar } from './AgentAvatar'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { AcademicCapIcon, ArrowDownTrayIcon, EllipsisHorizontalIcon, MagnifyingGlassIcon, PlusIcon, PuzzlePieceIcon, UserGroupIcon, UsersIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { IconButton } from '@astryxdesign/core/IconButton'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { OAIAgent } from '@/api/types'
import { useFeature } from '@/ui/shell/features'
import { brainLabel, isOutside, modelName } from '@/coding/brain'
import { useExternalAgents, useHarnesses } from '@/coding/use-harnesses'
import { agentToForm, descriptionOf } from '@/agents/form'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard, Fact } from '@/ui/cards/EntityCard'
import { AgentEditorDialog, editorTargetOf } from './AgentEditorDialog'
import { useCachedState } from '@/ui/page-cache'
import { PresetsDialog } from './PresetsDialog'
import { ImportAgentDialog } from './ImportAgentDialog'
import { setPendingDraft, type PendingDraft } from '@/agents/draft'
import { LibraryTab } from './LibraryTab'
import { download, slugOf, toAgentJson, toAgentMarkdown } from '@/agents/export'
import { Entrance } from '@/ui/shared/Entrance'
import { useViewMode, ViewToggle } from '@/ui/shared/ViewToggle'
import { ExternalAgentCards } from './ExternalAgentCards'
import { ExternalAgentDialog } from './ExternalAgentDialog'
import { frameworkName } from '@/agents/external'
import { EvolutionDialog } from './EvolutionDialog'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'

const COLUMN_WIDTH = 880

/**
 * The editor is opened and closed by changing the URL in place: no server
 * round trip, and the list stays mounted. Opening adds one history entry, so
 * Back closes the dialog; closing never adds one. An editor the page opened is
 * closed with Back; one that came from a link replaces its URL.
 */
export function closeEditor(openedHere: boolean) {
  if (openedHere) window.history.back()
  else window.history.replaceState(null, '', '/agents')
}

export function AgentsPage() {
  const params = useSearchParams()
  const target = editorTargetOf(new URLSearchParams(params.toString()))
  const openedExternal = target === null ? params.get('external') : null
  const editorOpen = useRef(target !== null)
  editorOpen.current = target !== null
  // Whether this page pushed the editor's URL (then closing goes Back).
  const openedHere = useRef(false)
  useEffect(() => {
    if (target === null && openedExternal === null) openedHere.current = false
  }, [target, openedExternal])
  const go = (url: string) => {
    window.history.pushState(null, '', url)
    openedHere.current = true
  }
  const close = () => {
    const pushed = openedHere.current
    openedHere.current = false
    closeEditor(pushed)
  }
  const [agents, setAgents] = useCachedState<OAIAgent[]>('agents')
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const harnessList = useHarnesses()
  const [external, reloadExternal] = useExternalAgents()
  const [importing, setImporting] = useState(false)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const botsOn = useFeature('bots')
  const [evolving, setEvolving] = useState<OAIAgent | null>(null)
  const [view, setView] = useViewMode('agents')
  // Yours and Library are listed in the section panel too, so the choice is shared with it.
  const [tab, setTab] = usePanelState<'yours' | 'library'>('agents.tab', 'yours')
  const hasPanel = usePanelVisible()
  useEffect(() => { setTab(params.get('tab') === 'library' ? 'library' : 'yours') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const openDraft = (draft: PendingDraft) => {
    setPendingDraft(draft)
    go('/agents?new=1&draft=1')
  }

  const load = useCallback(async () => {
    try {
      // Built-in agents (the Agentry assistant) are not editable; they show in the new-chat Agent menu instead.
      setAgents((await api.listAgents()).data.filter((a) => !a.built_in))
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load your agents.')
      setAgents((cur) => cur ?? [])
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (agents ?? []).filter((a) => !q || `${a.name ?? ''} ${descriptionOf(a)} ${a.instructions ?? ''}`.toLowerCase().includes(q))
  }, [agents, query])
  const externalRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (external ?? []).filter((a) => !q || `${a.name} ${a.description ?? ''} ${a.framework === undefined ? '' : frameworkName(a.framework)}`.toLowerCase().includes(q))
  }, [external, query])
  const hasExternal = external !== null && external.length > 0
  /** A plain click opens in place; with a modifier key the link stays a link. */
  const openInPlace = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    go(href)
  }

  return (
    <div style={{ width: '100%', maxWidth: COLUMN_WIDTH, margin: '0 auto', padding: PAGE_PADDING }}>
      <VStack gap={4}>
        <PageTitle>Agents</PageTitle>
        {/* Wraps on a phone: the tabs keep one row, the view switch and actions move together to the next. */}
        <HStack gap={3} vAlign="center" wrap="wrap">
          {!hasPanel && (
            <TabList value={tab} onChange={(v) => setTab(v === 'library' ? 'library' : 'yours')} size="sm" aria-label="Agent groups">
              <Tab value="yours" label="Yours" />
              <Tab value="library" label="Library" />
            </TabList>
          )}
          <StackItem size="fill" />
          <HStack gap={3} vAlign="center">
            <ViewToggle value={view} onChange={setView} />
            <Button label="Presets" variant="ghost" size="sm" onClick={() => setPresetsOpen(true)} />
            <IconButton label="Import an agent" tooltip="Import from a link or pasted text" variant="ghost" size="sm" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} onClick={() => setImporting(true)} />
            <Button label="New agent" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" onClick={() => go('/agents?new=1')} />
          </HStack>
        </HStack>
        {error !== null && (
          <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />
        )}
        <Entrance key={tab}>
          {tab === 'library' ? (
            <LibraryTab view={view} agents={agents ?? []} onDraft={openDraft} />
          ) : agents === null || (agents.length === 0 && external === null) ? (
            <Skeleton height={160} />
          ) : agents.length === 0 && !hasExternal ? (
            <EmptyState
              icon={<Icon icon={UserGroupIcon} size="lg" color="secondary" />}
              title="No agents yet."
              actions={
                <HStack gap={2}>
                  <Button label="Browse the Library" variant="primary" onClick={() => setTab('library')} />
                  <Button label="Import an agent" onClick={() => setImporting(true)} />
                </HStack>
              }
            />
          ) : (
            <VStack gap={hasExternal ? 5 : 3}>
              <TextInput label="Search agents" isLabelHidden type="search" size="sm" placeholder="Search agents" startIcon={MagnifyingGlassIcon} value={query} onChange={setQuery} />
              {rows.length + externalRows.length === 0 ? (
                <Text type="supporting" color="secondary" role="status">No agents match your search.</Text>
              ) : null}
              {rows.length > 0 && (<VStack gap={3}>
                {hasExternal && <Heading level={3} accessibilityLevel={2}>Agentry agents</Heading>}
                <CardGrid label="Agentry agents" layout={view === 'list' ? 'compact' : 'grid'}>
                  {rows.map((agent) => {
                    const form = agentToForm(agent)
                    const apps = Object.keys(form.apps ?? {})
                    const description = descriptionOf(agent)
                    const own = isOutside(form.brain) ? form.brain : null
                    return (
                      <EntityCard
                        key={agent.id}
                        href={`/agents?agent=${encodeURIComponent(agent.id)}`}
                        onClick={openInPlace(`/agents?agent=${encodeURIComponent(agent.id)}`)}
                        title={agent.name || 'Untitled agent'}
                        leading={<AgentAvatar avatar={avatarOf(agent)} size={view === 'list' ? 'sm' : 'md'} />}
                        trailing={
                          <HStack gap={1} vAlign="center">
                            {(agent.learning_pending ?? 0) > 0 && (
                              <Token
                                label={`${String(agent.learning_pending)} to review`}
                                size="sm"
                                color="yellow"
                                description={`Open ${agent.name || 'this agent'} at Learning`}
                                onClick={() => go(`/agents?agent=${encodeURIComponent(agent.id)}#learning`)}
                              />
                            )}
                            <Text type="supporting" color="secondary" maxLines={1}>{form.brain === null || form.brain === 'default' ? agent.model && modelName(agent.model, harnessList) : brainLabel(form.brain, harnessList)}</Text>
                            <DropdownMenu
                              renderTrigger={(props) => <IconButton {...props} label={`More for ${agent.name || 'agent'}`} icon={<Icon icon={EllipsisHorizontalIcon} size="sm" />} size="sm" variant="ghost" />}
                              alignment="end"
                              items={[
                                ...(botsOn ? [{ label: 'Evolve to bot', onClick: () => setEvolving(agent) }] : []),
                                { label: 'Export as JSON', onClick: () => download(`${slugOf(agent.name)}.json`, toAgentJson(agent), 'application/json') },
                                { label: 'Export as Markdown', description: 'Claude Code agent file', onClick: () => download(`${slugOf(agent.name)}.md`, toAgentMarkdown(agent), 'text/markdown') },
                              ]}
                            />
                          </HStack>
                        }
                        footer={own !== null ? undefined : (
                          <>
                            <Fact icon={<Icon icon={WrenchScrewdriverIcon} size="sm" color="secondary" />}>
                              {form.allTools ? 'All tools' : `${form.tools.length} ${form.tools.length === 1 ? 'tool' : 'tools'}`}
                            </Fact>
                            <Fact icon={<Icon icon={PuzzlePieceIcon} size="sm" color="secondary" />}>
                              {apps.length === 0 ? 'Any app' : apps.length <= 2 ? apps.join(', ') : `${apps.slice(0, 2).join(', ')} +${apps.length - 2}`}
                            </Fact>
                            {form.learning?.enabled && (
                              <Fact icon={<Icon icon={AcademicCapIcon} size="sm" color="secondary" />}>Learns</Fact>
                            )}
                            {form.subagents && (
                              <Fact icon={<Icon icon={UsersIcon} size="sm" color="secondary" />}>Subagents</Fact>
                            )}
                          </>
                        )}
                      >
                        {description ? (
                          <Text type="supporting" color="secondary" maxLines={view === 'list' ? 1 : 2}>{description}</Text>
                        ) : (
                          <Text type="supporting" color="secondary">No description yet.</Text>
                        )}
                      </EntityCard>
                    )
                  })}
                </CardGrid>
              </VStack>)}
              {externalRows.length > 0 && <ExternalAgentCards agents={externalRows} view={view} openInPlace={openInPlace} />}
            </VStack>
          )}
        </Entrance>
      </VStack>
      {botsOn ? <EvolutionDialog agent={evolving} isOpen={evolving !== null} onClose={() => setEvolving(null)} /> : null}
      <ImportAgentDialog
        isOpen={importing}
        onClose={() => setImporting(false)}
        onDraft={(draft) => {
          setImporting(false)
          openDraft(draft)
        }}
      />
      <PresetsDialog isOpen={presetsOpen} onClose={() => setPresetsOpen(false)} />
      <ExternalAgentDialog id={openedExternal} entry={external?.find((agent) => agent.id === openedExternal)} onClose={close} onLookedAgain={reloadExternal} />
      <AgentEditorDialog
        target={target}
        onClose={close}
        onSaved={(change) => {
          void load()
          // A save that lands after the dialog closed (Cancel during create) closes nothing again.
          if (change !== 'updated' && editorOpen.current) close()
        }}
      />
    </div>
  )
}
