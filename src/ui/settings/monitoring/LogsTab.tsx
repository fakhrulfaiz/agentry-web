'use client'

/** Monitoring → Logs: the kept lines newest first, with filter, search, download, clear and what is kept. */
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { typographyVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { LogEntry, LogLevel, LogSettings } from '@/api/types'
import { formatBytes } from '@/ui/sandboxes/format'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { failureText } from '../ops-words'

const PAGE = 100
const FOLD_CHARS = 400
const FOLD_LINES = 4

const SHOWN: Array<{ value: LogLevel; label: string }> = [
  { value: 'error', label: 'Errors' },
  { value: 'warn', label: 'Warnings and up' },
  { value: 'info', label: 'Info and up' },
  { value: 'debug', label: 'Everything' },
]
const WRITTEN: Array<{ value: LogLevel; label: string }> = [
  { value: 'error', label: 'Errors only' },
  { value: 'warn', label: 'Warnings and errors' },
  { value: 'info', label: 'Normal' },
  { value: 'debug', label: 'Everything (debug)' },
]
const BADGE: Record<LogLevel, 'error' | 'warning' | 'info' | 'neutral'> = { error: 'error', warn: 'warning', info: 'info', debug: 'neutral' }

const styles = stylex.create({
  text: { fontFamily: typographyVars['--font-family-code'], whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
})

const when = (ms: number) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(ms)

function Line({ entry }: { entry: LogEntry }) {
  const [open, setOpen] = useState(false)
  const lines = entry.text.split('\n')
  const isLong = entry.text.length > FOLD_CHARS || lines.length > FOLD_LINES
  const shown = isLong && !open ? `${lines.slice(0, FOLD_LINES).join('\n').slice(0, FOLD_CHARS)}…` : entry.text
  return (
    <SettingRow>
      <VStack gap={1} role="listitem">
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Badge variant={BADGE[entry.level]} label={entry.level} />
          <Text type="supporting" color="secondary" hasTabularNumbers>{when(entry.at_ms)}</Text>
          <Text type="supporting" color="secondary">{entry.source}</Text>
        </HStack>
        <Text size="sm" display="block" xstyle={styles.text}>{shown}</Text>
        {isLong && <Text size="sm"><Link onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show all'}</Link></Text>}
      </VStack>
    </SettingRow>
  )
}

export function LogsTab({ initialLevel = 'info' }: { initialLevel?: LogLevel }) {
  const [level, setLevel] = useState<LogLevel>(initialLevel)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<LogEntry[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  // A slower answer for an earlier filter must not replace a newer one.
  const asked = useRef(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const load = useCallback(async (before?: string) => {
    const call = ++asked.current
    setBusy(true)
    try {
      const page = await api.listLogs({ level, q: query || undefined, before, limit: PAGE })
      if (call !== asked.current) return
      setRows((current) => (before ? [...(current ?? []), ...page.data] : page.data))
      setNext(page.next)
      setError(null)
    } catch (e) {
      if (call === asked.current) setError(failureText(e, 'Could not load logs.'))
    } finally {
      if (call === asked.current) setBusy(false)
    }
  }, [level, query])

  useEffect(() => { void load() }, [load])

  async function clear() {
    try {
      await api.clearLogs()
      setAsking(false)
      await load()
    } catch (e) {
      setAsking(false)
      setError(failureText(e, 'Could not clear logs.'))
    }
  }

  return (
    <VStack gap={5}>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Selector label="Level" isLabelHidden size="sm" width="11rem" value={level} options={SHOWN} onChange={(value) => value && setLevel(value as LogLevel)} />
          <StackItem size="fill">
            <TextInput label="Search logs" isLabelHidden size="sm" type="search" startIcon="search" placeholder="Search logs" value={search} onChange={setSearch} width="100%" />
          </StackItem>
        </HStack>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <IconButton label="Refresh" tooltip="Refresh" icon={<Icon icon={ArrowPathIcon} size="sm" />} size="sm" isLoading={busy} onClick={() => void load()} />
          {/* A plain anchor: the router must not prefetch or route the file. */}
          <Link as="a" href={api.logsDownloadUrl} download>Download</Link>
          <StackItem size="fill">{null}</StackItem>
          <Button label="Clear logs" size="sm" variant="ghost" onClick={() => setAsking(true)} />
        </HStack>
        {error !== null && <Banner status="error" title={error} />}
        {rows !== null && (rows.length === 0 ? <Text type="supporting" color="secondary">No lines.</Text> : (
          <SettingList label="Log lines">
            <VStack role="list">{rows.map((entry) => <Line key={entry.id} entry={entry} />)}</VStack>
          </SettingList>
        ))}
        {next !== null && <HStack><Button label="Load older" size="sm" isDisabled={busy} onClick={() => void load(next)} /></HStack>}
      </VStack>
      <Kept />
      <AlertDialog
        isOpen={asking}
        onOpenChange={(open) => !open && setAsking(false)}
        title="Clear logs?"
        description="All kept logs will be permanently deleted."
        actionLabel="Clear"
        onAction={() => void clear()}
      />
    </VStack>
  )
}

/** How much is written and how long it is kept. */
function Kept() {
  const [saved, setSaved] = useState<LogSettings | null>(null)
  const [level, setLevel] = useState<LogLevel>('info')
  const [days, setDays] = useState('')
  const [size, setSize] = useState('')
  const [state, setState] = useState<{ error?: string; saved?: boolean; saving?: boolean }>({})

  const adopt = (next: LogSettings) => {
    setSaved(next)
    setLevel(next.level)
    setDays(String(next.keep_days))
    setSize(String(next.max_mb))
  }
  useEffect(() => {
    let live = true
    api.getLogSettings().then((next) => { if (live) adopt(next) }, (e) => { if (live) setState({ error: failureText(e, 'Could not load log settings.') }) })
    return () => { live = false }
  }, [])

  const within = (text: string, min: number, max: number) => /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max
  const daysOk = within(days, 1, 365)
  const sizeOk = within(size, 10, 5000)

  async function save() {
    setState({ saving: true })
    try {
      adopt(await api.saveLogSettings({ level, keep_days: Number(days), max_mb: Number(size) }))
      setState({ saved: true })
    } catch (e) {
      setState({ error: failureText(e, 'Could not save.') })
    }
  }

  return (
    <VStack gap={3}>
      <Heading level={3}>What is kept</Heading>
      {state.error !== undefined && <Banner status="error" title={state.error} />}
      {saved !== null && (
        <>
          <SettingList label="Log settings">
            <SettingRow title="How much is written" control={<Selector label="How much is written" isLabelHidden size="sm" width="13rem" value={level} options={WRITTEN} onChange={(value) => value && setLevel(value as LogLevel)} />} />
            <SettingRow title="Days to keep" description="1 to 365" control={<TextInput label="Days to keep" isLabelHidden size="sm" width="7rem" inputMode="numeric" value={days} onChange={setDays} status={daysOk ? undefined : { type: 'error' }} />} />
            <SettingRow title="Largest size in MB" description={`10 to 5000. Now ${formatBytes(saved.bytes)}.`} control={<TextInput label="Largest size in MB" isLabelHidden size="sm" width="7rem" inputMode="numeric" value={size} onChange={setSize} status={sizeOk ? undefined : { type: 'error' }} />} />
          </SettingList>
          <HStack gap={3} vAlign="center">
            <Button label="Save" variant="primary" size="sm" isDisabled={!daysOk || !sizeOk} isLoading={state.saving} onClick={() => void save()} />
            {state.saved && <Text type="supporting" color="secondary" role="status">Saved.</Text>}
          </HStack>
        </>
      )}
    </VStack>
  )
}
