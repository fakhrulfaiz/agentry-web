'use client'

/**
 * Plugins > Tools: every tool Agentry knows about in one searchable list (built-in groups, saved app tools and the
 * tools of MCP servers), with the chosen tool's description, inputs and actions beside it. `?tool=<key>` opens one.
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { List, ListItem } from '@astryxdesign/core/List'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowLeftIcon, PlayIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { AppToolEntry, McpServer, ToolGroupInfo } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { fieldsOf, kindWords } from '@/plugins/tool-schema'
import { FilterChips, type FilterChip } from '@/ui/shared/FilterChips'
import { useCachedState } from '@/ui/page-cache'
import { ToolTry, type ToolRun } from './ToolTry'

const WIDE = '@media (min-width: 1024px)'

const styles = stylex.create({
  split: {
    display: 'grid',
    gap: 24,
    alignItems: 'start',
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  splitOpen: {
    gridTemplateColumns: { default: 'minmax(0, 1fr)', [WIDE]: 'minmax(0, 1fr) minmax(0, 1fr)' },
  },
  hiddenWhenNarrow: { display: { default: 'none', [WIDE]: 'block' } },
  onlyNarrow: { display: { default: 'flex', [WIDE]: 'none' } },
  onlyWide: { display: { default: 'none', [WIDE]: 'flex' } },
  detail: {
    minWidth: 0,
    position: { default: 'static', [WIDE]: 'sticky' },
    top: 16,
    maxHeight: { default: 'none', [WIDE]: 'calc(100dvh - 32px)' },
    overflowY: { default: 'visible', [WIDE]: 'auto' },
  },
  column: { minWidth: 0 },
  fill: { flexGrow: 1, minWidth: 0 },
  wrap: { overflowWrap: 'anywhere' },
  numeric: { fontVariantNumeric: 'tabular-nums' },
  prose: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
})

type Source = 'builtin' | 'app' | 'mcp'

interface ToolEntry {
  key: string
  name: string
  source: Source
  /** The heading it is listed under. */
  section: string
  sectionNote?: string
  description: string | null
  tokens: number | null
  parameters: Record<string, unknown> | null
  write?: boolean
  usedBy?: string[]
  appTool?: AppToolEntry
  run?: ToolRun
}

interface Loaded {
  groups: ToolGroupInfo[]
  appTools: AppToolEntry[]
  servers: McpServer[]
  /** Sources that could not be read; the others still show. */
  failed: string[]
}

function entriesOf({ groups, appTools, servers }: Loaded): ToolEntry[] {
  const out: ToolEntry[] = []
  for (const group of groups) {
    for (const tool of group.tools) {
      out.push({ key: `builtin:${tool.name}`, name: tool.name, source: 'builtin', section: group.title, ...(group.locked ? { sectionNote: 'Always on' } : {}), description: tool.description ?? null, tokens: tool.tokens || null, parameters: tool.parameters ?? null })
    }
  }
  for (const tool of [...appTools].sort((a, b) => a.app.localeCompare(b.app) || a.name.localeCompare(b.name))) {
    out.push({
      key: `app:${tool.slug}`, name: tool.name, source: 'app', section: tool.app, sectionNote: 'App tools', description: tool.description, tokens: null,
      parameters: tool.parameters ?? null, write: tool.write, appTool: tool,
      run: (args) => api.runAppTool(tool.id, args),
    })
  }
  for (const server of servers) {
    for (const tool of server.tools ?? []) {
      out.push({
        key: `mcp:${server.id}:${tool.name}`, name: tool.name, source: 'mcp', section: server.server_label, sectionNote: 'MCP server', description: tool.description, tokens: tool.tokens,
        parameters: tool.parameters ?? null, usedBy: server.used_by.map((u) => u.name),
        run: (args) => api.callMcpServerTool(server.id, { tool: tool.name, arguments: args }),
      })
    }
  }
  return out
}

function load(): Promise<Loaded> {
  const failed: string[] = []
  const or = <T,>(what: string, promise: Promise<{ data: T[] }>): Promise<T[]> =>
    promise.then(
      (list) => list.data,
      (e: unknown) => {
        if (isSignedOut(e)) goToLogin()
        failed.push(what)
        return []
      },
    )
  return Promise.all([or('built-in tools', api.listToolGroups()), or('app tools', api.listAppTools()), or('MCP servers', api.listMcpServers())]).then(([groups, appTools, servers]) => ({ groups, appTools, servers, failed }))
}

/** Keeps the open tool in the address without a navigation, so a reload or a shared link reopens it. */
function rememberInAddress(key: string | null) {
  const url = new URL(window.location.href)
  if (key === null) url.searchParams.delete('tool')
  else url.searchParams.set('tool', key)
  window.history.replaceState(window.history.state, '', url)
}

function Detail({ tool, onClose, onDelete }: { tool: ToolEntry; onClose(): void; onDelete(): void }) {
  const [trying, setTrying] = useState(false)
  const fields = tool.parameters === null ? null : fieldsOf(tool.parameters)
  return (
    <VStack gap={3} xstyle={styles.detail}>
      <HStack xstyle={styles.onlyNarrow}>
        <Button label="All tools" variant="ghost" size="sm" icon={<Icon icon={ArrowLeftIcon} size="sm" />} onClick={onClose} />
      </HStack>
      <Card padding={5}>
        <VStack gap={4}>
          <VStack gap={1}>
            <HStack gap={2} vAlign="start">
              <VStack xstyle={styles.fill}>
                <Heading level={2} xstyle={styles.wrap}>{tool.name}</Heading>
              </VStack>
              <HStack xstyle={styles.onlyWide}>
                <Button label="Close" isIconOnly variant="ghost" size="sm" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={onClose} />
              </HStack>
            </HStack>
            <Text type="supporting" color="secondary">
              {[tool.section, tool.sectionNote, tool.write ? 'Writes, asks first' : null, tool.tokens ? `About ${String(tool.tokens)} tokens` : null].filter(Boolean).join(' · ')}
            </Text>
          </VStack>
          {tool.description ? <Text xstyle={styles.prose}>{tool.description}</Text> : <Text color="secondary">No description.</Text>}
          {trying && tool.run ? (
            <ToolTry parameters={tool.parameters} run={tool.run} warning={tool.source === 'app' ? (tool.write ? 'This runs for real on your connected account and changes things there. It will not ask again.' : 'This runs for real on your connected account.') : 'This runs for real on the MCP server.'} />
          ) : (
            <VStack gap={2}>
              <Heading level={3}>Inputs</Heading>
              {fields === null ? (
                <Text type="supporting" color="secondary">{tool.source === 'mcp' ? 'Test the server again to see its inputs.' : 'Inputs are not known for this tool.'}</Text>
              ) : fields.length === 0 ? (
                <Text type="supporting" color="secondary">None.</Text>
              ) : (
                <List density="compact" hasDividers aria-label="Inputs">
                  {fields.map((field) => (
                    <ListItem
                      key={field.name}
                      align="start"
                      label={<Text type="code" xstyle={styles.wrap}>{field.name}</Text>}
                      description={field.description ? <Text type="supporting" color="secondary" xstyle={styles.prose}>{field.description}</Text> : undefined}
                      endContent={<Text type="supporting" color="secondary">{field.required ? `${kindWords(field)}, required` : kindWords(field)}</Text>}
                    />
                  ))}
                </List>
              )}
            </VStack>
          )}
          {tool.usedBy !== undefined && (
            <Text type="supporting" color="secondary">{tool.usedBy.length === 0 ? 'Not used by any agent yet.' : `Used by ${tool.usedBy.join(', ')}`}</Text>
          )}
          {(tool.run || tool.appTool) && (
            <HStack gap={2} hAlign="between">
              {tool.run ? (
                trying ? <Button label="Back to inputs" variant="ghost" size="sm" onClick={() => setTrying(false)} /> : <Button label="Try it" variant="secondary" size="sm" icon={<Icon icon={PlayIcon} size="sm" />} onClick={() => setTrying(true)} />
              ) : <span />}
              {tool.appTool && <IconButton label="Delete" tooltip="Delete" icon={<Icon icon={TrashIcon} size="sm" />} variant="ghost" size="sm" onClick={onDelete} />}
            </HStack>
          )}
        </VStack>
      </Card>
    </VStack>
  )
}

type Filter = 'all' | Source

export function ToolsBrowser() {
  const asked = useSearchParams().get('tool')
  const [data, setData] = useCachedState<Loaded>('plugins.tools')
  const [selected, setSelected] = useState<string | null>(asked)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [deleting, setDeleting] = useState<AppToolEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void load().then((loaded) => live && setData(loaded))
    return () => {
      live = false
    }
  }, [setData])

  const entries = useMemo(() => (data === null ? [] : entriesOf(data)), [data])
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matching = entries.filter((t) => {
    const text = `${t.name} ${t.section} ${t.description ?? ''}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const shown = filter === 'all' ? matching : matching.filter((t) => t.source === filter)
  const sections = new Map<string, ToolEntry[]>()
  for (const tool of shown) {
    const id = `${tool.source}:${tool.section}`
    const list = sections.get(id)
    if (list) list.push(tool)
    else sections.set(id, [tool])
  }
  const count = (source: Source) => matching.filter((t) => t.source === source).length
  const chips: FilterChip<Filter>[] = [
    { id: 'all', label: 'All', count: matching.length },
    { id: 'builtin', label: 'Built-in', count: count('builtin') },
    { id: 'app', label: 'Apps', count: count('app') },
    { id: 'mcp', label: 'MCP', count: count('mcp') },
  ]
  const open = entries.find((t) => t.key === selected) ?? null

  function choose(key: string | null) {
    setSelected(key)
    rememberInAddress(key)
  }

  async function remove() {
    if (!deleting || busy) return
    setBusy(true)
    setDeleteError(null)
    try {
      await api.deleteAppTool(deleting.id)
      setData((now) => now && { ...now, appTools: now.appTools.filter((t) => t.id !== deleting.id) })
      setDeleting(null)
      choose(null)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setDeleteError('Could not delete the app tool. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (data === null) {
    return (
      <VStack gap={3} aria-busy="true">
        <Skeleton height={36} />
        <Skeleton height={280} />
      </VStack>
    )
  }

  return (
    <div {...stylex.props(styles.split, open !== null && styles.splitOpen)}>
      <div {...stylex.props(styles.column, open !== null && styles.hiddenWhenNarrow)}>
        <VStack gap={4}>
          <VStack gap={3}>
            <TextInput label="Search tools" isLabelHidden placeholder="Search tools" type="search" value={query} onChange={setQuery} />
            <FilterChips<Filter> label="Tool source" chips={chips} value={filter} onChange={setFilter} />
          </VStack>
          {data.failed.length > 0 && <Banner status="warning" title={`Could not load ${data.failed.join(' and ')}.`} />}
          {shown.length === 0 ? (
            words.length > 0 ? <EmptyState title="No tools match your search" isCompact />
            : filter === 'app' ? <EmptyState title="No app tools yet" description="Open a connector's Tools and choose Make app tool." isCompact />
            : filter === 'mcp' ? <EmptyState title="No MCP tools yet" description="Add an MCP server and test it." isCompact />
            : <EmptyState title="No tools" isCompact />
          ) : (
            [...sections].map(([id, tools]) => (
              <VStack key={id} gap={1.5}>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Heading level={3}>{tools[0]!.section}</Heading>
                  {tools[0]!.sectionNote !== undefined && <Text type="supporting" color="secondary">{tools[0]!.sectionNote}</Text>}
                </HStack>
                <Card padding={1}>
                  <List density="compact" aria-label={tools[0]!.section}>
                    {tools.map((tool) => (
                      <ListItem
                        key={tool.key}
                        label={<Text type="code" xstyle={styles.wrap}>{tool.name}</Text>}
                        isSelected={tool.key === selected}
                        onClick={() => choose(tool.key)}
                        endContent={
                          tool.write ? <Text type="supporting" color="secondary">asks first</Text>
                          : tool.tokens ? <Text type="supporting" color="secondary" xstyle={styles.numeric}>{String(tool.tokens)}</Text>
                          : undefined
                        }
                      />
                    ))}
                  </List>
                </Card>
              </VStack>
            ))
          )}
        </VStack>
      </div>
      {open !== null && <Detail key={open.key} tool={open} onClose={() => choose(null)} onDelete={() => { setDeleteError(null); setDeleting(open.appTool ?? null) }} />}
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete app tool?"
        description={deleteError ?? `Delete app tool ${deleting?.name ?? ''}? Agents stop seeing it in new chats.`}
        actionLabel="Delete"
        onAction={remove}
        isActionLoading={busy}
      />
    </div>
  )
}
