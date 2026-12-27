'use client'

/**
 * Settings → Storage: what chats take on disk, the largest ones, leftovers of deleted chats and auto-delete.
 * Sizes are measured by the API; while it measures, the page asks again every 2 s.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowPathIcon, TrashIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { AutoDelete, AutoDeleteDays, StoragePartId, StorageReport } from '@/api/types'
import { HUES } from '@/ui/brand/palette'
import { useCachedState } from '@/ui/page-cache'
import { formatBytes } from '@/ui/sandboxes/format'
import { ago } from '@/ui/sandboxes/overview'
import { PageSkeleton } from '@/ui/shared/PageSkeleton'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { DeleteDialog, type SessionRef } from '@/ui/shell/session-actions'
import { countWords, failureText } from './ops-words'

export const MEASURE_POLL_MS = 2000
const DAY_CHOICES = [30, 90, 180, 365]

/** The parts, each with its own fixed colour (validated for colour-blind readers); the legend names them too. */
const PARTS: ReadonlyArray<{ id: StoragePartId; label: string; color: string; unit: string }> = [
  { id: 'folders', label: 'Work folders', color: HUES.blue, unit: 'folder' },
  { id: 'history', label: 'Chat history', color: HUES.orange, unit: 'chat' },
  { id: 'files', label: 'Files from agents', color: HUES.violet, unit: 'file' },
  { id: 'projects', label: 'Project files', color: HUES.teal, unit: 'file' },
]

const styles = stylex.create({
  bar: { display: 'flex', blockSize: '0.625rem', columnGap: '0.125rem', borderRadius: radiusVars['--radius-full'], overflow: 'hidden' },
  part: (size: number, color: string) => ({ flexGrow: size, flexBasis: 0, minInlineSize: '0.25rem', backgroundColor: color }),
  dot: (color: string) => ({ inlineSize: '0.5rem', blockSize: '0.5rem', flexShrink: 0, borderRadius: radiusVars['--radius-full'], backgroundColor: color }),
  name: { minInlineSize: 0 },
  shrink: { flexShrink: 0 },
})

export function StoragePage() {
  const [report, setReport] = useCachedState<StorageReport>('settings.storage')
  const [error, setError] = useState<string | null>(null)
  const [isOld, setIsOld] = useState(false)

  const load = useCallback(async (fresh = false) => {
    try {
      setReport(await api.getStorage(fresh))
      setError(null)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return setIsOld(true)
      setError(failureText(e, 'Could not load storage.'))
    }
  }, [setReport])

  useEffect(() => { void load() }, [load])
  // Every answer is a new object, so each one still measuring asks again.
  useEffect(() => {
    if (!report?.measuring) return
    const timer = window.setTimeout(() => void load(), MEASURE_POLL_MS)
    return () => window.clearTimeout(timer)
  }, [report, load])

  if (!isOld && report === null && error === null) return <PageSkeleton label="Loading storage" />

  return (
    <VStack gap={8} padding={4} width="100%" maxWidth={860}>
      <Heading level={2}>Storage</Heading>
      {isOld ? <Banner status="info" title="Update the Agentry API to see storage here." /> : (
        <>
          {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
          {report !== null && (
            <>
              <Used report={report} onMeasure={() => void load(true)} />
              <Largest chats={report.largest_chats} onChanged={() => void load(true)} />
              <Leftovers leftovers={report.leftovers} onCleared={() => void load(true)} />
              <AutoDeleteRows />
            </>
          )}
        </>
      )}
    </VStack>
  )
}

function Used({ report, onMeasure }: { report: StorageReport; onMeasure(): void }) {
  const parts = PARTS.map((part) => ({ ...part, ...(report.parts.find((p) => p.id === part.id) ?? { bytes: 0, count: 0 }) }))
  const total = parts.reduce((sum, part) => sum + part.bytes, 0)
  const server = report.server
  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="end" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={0.5}>
            <Text type="supporting" color="secondary">Used</Text>
            <Text type="display-3" hasTabularNumbers>{report.measured_at === null && report.measuring ? '…' : formatBytes(total)}</Text>
          </VStack>
        </StackItem>
        <HStack gap={2} vAlign="center" role="status">
          {report.measuring && <Spinner size="sm" />}
          <Text type="supporting" color="secondary">
            {report.measuring ? 'Measuring…' : report.measured_at === null ? 'Not measured yet' : `Measured ${ago(report.measured_at)}`}
          </Text>
        </HStack>
        <IconButton variant="ghost" label="Measure again" tooltip="Measure again" icon={<Icon icon={ArrowPathIcon} size="sm" />} size="sm" isDisabled={report.measuring} onClick={onMeasure} />
      </HStack>
      {total > 0 && (
        <HStack aria-hidden xstyle={styles.bar}>
          {parts.filter((part) => part.bytes > 0).map((part) => <HStack key={part.id} xstyle={styles.part(part.bytes / total, part.color)} />)}
        </HStack>
      )}
      <SettingList label="Used space by kind">
        {parts.map((part) => (
          <SettingRow key={part.id}>
            <HStack gap={2} vAlign="center">
              <HStack aria-hidden xstyle={styles.dot(part.color)} />
              <StackItem size="fill" xstyle={styles.name}><Text>{part.label}</Text></StackItem>
              <Text type="supporting" color="secondary" hasTabularNumbers>{countWords(part.count, part.unit)}</Text>
              <Text weight="medium" hasTabularNumbers>{formatBytes(part.bytes)}</Text>
            </HStack>
          </SettingRow>
        ))}
      </SettingList>
      {server !== null && (
        <SettingList label="Server">
          <SettingRow title="Free disk space" control={<Text hasTabularNumbers>{formatBytes(server.disk_free_bytes)} of {formatBytes(server.disk_total_bytes)}</Text>} />
          <SettingRow title="Database" control={<Text hasTabularNumbers>{formatBytes(server.database_bytes)}</Text>} />
          <SettingRow title="Logs" control={<Text hasTabularNumbers>{formatBytes(server.log_bytes)}</Text>} />
        </SettingList>
      )}
    </VStack>
  )
}

function Largest({ chats, onChanged }: { chats: StorageReport['largest_chats']; onChanged(): void }) {
  const [deleting, setDeleting] = useState<SessionRef | null>(null)
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const router = useRouter()
  const pathname = usePathname()
  const shown = chats.filter((chat) => !gone.has(chat.session_id))
  return (
    <VStack gap={3}>
      <Heading level={3}>Largest chats</Heading>
      {shown.length === 0 ? <Text type="supporting" color="secondary">None.</Text> : (
        <SettingList label="Largest chats">
          {shown.map((chat) => (
            <SettingRow key={chat.session_id}>
              <HStack gap={3} vAlign="center">
                <StackItem size="fill" xstyle={styles.name}>
                  <Link href={`/c/${encodeURIComponent(chat.session_id)}`} color="primary" maxLines={1} display="block">{chat.title || 'New chat'}</Link>
                </StackItem>
                <Text type="supporting" color="secondary" hasTabularNumbers xstyle={styles.shrink}>{formatBytes(chat.bytes)}</Text>
                <IconButton label={`Delete ${chat.title || 'New chat'}`} tooltip="Delete" variant="ghost" size="sm" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => setDeleting({ id: chat.session_id, metadata: { title: chat.title } })} />
              </HStack>
            </SettingRow>
          ))}
        </SettingList>
      )}
      <DeleteDialog
        session={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(id) => {
          setGone((current) => new Set(current).add(id))
          // The open chat behind the dialog was the one deleted.
          if (pathname === `/c/${encodeURIComponent(id)}`) router.push('/?settings=storage')
          onChanged()
        }}
      />
    </VStack>
  )
}

function Leftovers({ leftovers, onCleared }: { leftovers: StorageReport['leftovers']; onCleared(): void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ status: 'success' | 'warning' | 'error'; title: string } | null>(null)
  const { count, bytes, newest_at: newest } = leftovers

  async function clear() {
    setBusy(true)
    try {
      const done = await api.clearLeftovers()
      setResult(done.failed > 0
        ? { status: 'warning', title: `Freed ${formatBytes(done.freed_bytes)}. ${done.failed} could not be removed.` }
        : { status: 'success', title: `Freed ${formatBytes(done.freed_bytes)}.` })
      onCleared()
    } catch (e) {
      setResult({ status: 'error', title: failureText(e, 'Could not clear.') })
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  if (count === 0 && result === null) return null
  return (
    <VStack gap={3}>
      <Heading level={3}>Leftovers</Heading>
      {result !== null && <Banner status={result.status} title={result.title} />}
      {count > 0 && (
        <SettingList label="Leftovers">
          <SettingRow
            title="Files of deleted chats"
            description={[formatBytes(bytes), countWords(count, 'chat'), ...(newest === null ? [] : [`newest ${ago(newest)}`])].join(' · ')}
            control={<Button label="Clear" size="sm" onClick={() => setAsking(true)} />}
          />
        </SettingList>
      )}
      <AlertDialog
        isOpen={asking}
        onOpenChange={(open) => !open && setAsking(false)}
        title="Clear leftovers?"
        description={`Files of ${countWords(count, 'deleted chat')} (${formatBytes(bytes)}) will be permanently deleted.`}
        actionLabel="Clear"
        onAction={() => void clear()}
        isActionLoading={busy}
      />
    </VStack>
  )
}

const CHOICES = {
  chat_days: { title: 'Delete chats not used for', thing: 'chats not used' },
  run_days: { title: 'Delete workflow runs older than', thing: 'workflow runs older' },
} as const

function options(saved: number | null) {
  const days = saved === null || DAY_CHOICES.includes(saved) ? DAY_CHOICES : [...DAY_CHOICES, saved].sort((a, b) => a - b)
  return [{ value: 'never', label: 'Never' }, ...days.map((n) => ({ value: String(n), label: `${n} days` }))]
}

/** What the confirm dialog says before auto-delete is turned on or changed. */
function warning(field: keyof AutoDeleteDays, preview: AutoDelete['preview']): string {
  return field === 'chat_days'
    ? `${countWords(preview.chats, 'chat')} would be deleted now, with ${preview.chats === 1 ? 'its' : 'their'} files. This cannot be undone. Starred, running, scheduled, bot and Kanban chats are kept.`
    : `${countWords(preview.runs, 'workflow run')} would be deleted now. This cannot be undone.`
}

function AutoDeleteRows() {
  const [saved, setSaved] = useState<AutoDelete | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<keyof AutoDeleteDays | null>(null)
  const [asking, setAsking] = useState<{ field: keyof AutoDeleteDays; days: number; text: string } | null>(null)

  useEffect(() => {
    let live = true
    api.getAutoDelete().then((next) => { if (live) setSaved(next) }, (e) => { if (live) setError(failureText(e, 'Could not load auto-delete.')) })
    return () => { live = false }
  }, [])

  async function save(field: keyof AutoDeleteDays, days: number | null) {
    setBusy(field)
    setError(null)
    try {
      setSaved(await api.saveAutoDelete({ [field]: days }))
    } catch (e) {
      setError(failureText(e, 'Could not save auto-delete.'))
    } finally {
      setBusy(null)
      setAsking(null)
    }
  }

  async function choose(field: keyof AutoDeleteDays, value: string | null) {
    if (saved === null || value === null) return
    const days = value === 'never' ? null : Number(value)
    if (days === saved[field]) return
    // "Never" deletes nothing, so it needs no confirmation.
    if (days === null) return save(field, null)
    setBusy(field)
    setError(null)
    try {
      const { preview } = await api.getAutoDelete({ [field]: days })
      setAsking({ field, days, text: warning(field, preview) })
    } catch (e) {
      setError(failureText(e, 'Could not check what would be deleted.'))
    } finally {
      setBusy(null)
    }
  }

  const last = saved?.last_run
  return (
    <VStack gap={3}>
      <Heading level={3}>Auto-delete</Heading>
      {error !== null && <Banner status="error" title={error} />}
      {saved !== null && (
        <SettingList label="Auto-delete">
          {(Object.keys(CHOICES) as Array<keyof AutoDeleteDays>).map((field) => (
            <SettingRow
              key={field}
              title={CHOICES[field].title}
              control={(
                <HStack gap={2} vAlign="center">
                  {busy === field && <Spinner size="sm" />}
                  <Selector
                    label={CHOICES[field].title}
                    isLabelHidden
                    size="sm"
                    width="9rem"
                    value={saved[field] === null ? 'never' : String(saved[field])}
                    options={options(saved[field])}
                    isDisabled={busy !== null}
                    onChange={(value) => void choose(field, value)}
                  />
                </HStack>
              )}
            />
          ))}
        </SettingList>
      )}
      {last && <Text type="supporting" color="secondary">Last run {ago(last.at)}: {countWords(last.chats, 'chat')} and {countWords(last.runs, 'workflow run')} deleted.</Text>}
      <AlertDialog
        isOpen={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking ? `Delete ${CHOICES[asking.field].thing} ${asking.field === 'chat_days' ? 'for' : 'than'} ${asking.days} days?` : ''}
        description={asking?.text ?? ''}
        actionLabel="Turn on"
        onAction={() => { if (asking) void save(asking.field, asking.days) }}
        isActionLoading={busy !== null}
      />
    </VStack>
  )
}
