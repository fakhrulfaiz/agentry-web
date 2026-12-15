'use client'

/**
 * The spreadsheet canvas: Univer (loaded here, in the browser, on first use, so no other page carries it) with autosave.
 * A person edits cells and the JSON workbook saves itself about a second and a half after the last real change
 * (`onSave`); a change is a difference from what was loaded or last saved, so opening a sheet never saves it. While the
 * agent writes, the canvas shows "Building" instead of this editor (see `CanvasView`).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { parseWorkbook, stringifyWorkbook, type ComputedValues, type Workbook } from '@/chat/sheet'
import type { SheetHandle } from './univer-host'

/** How long after the last change the sheet is saved. */
export const SHEET_SAVE_DELAY_MS = 1500
/** Univer fires many small commands for one edit (formulas recalculating); they are read together. */
const SETTLE_MS = 150

/** `ok: false` carries why, and `latest` (the newest JSON) when the sheet changed elsewhere. */
export type SheetSaveResult = { ok: true } | { ok: false; message: string; latest?: string }

/** What the canvas header reads to export the sheet as it is now. */
export interface SheetControl {
  workbook: () => Workbook
  values: () => ComputedValues
}

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  bar: { paddingBlockEnd: 4, flexShrink: 0, minBlockSize: 20 },
  status: { marginInlineStart: 'auto', flexShrink: 0 },
  grid: { position: 'relative', flexGrow: 1, minBlockSize: 240, overflow: 'hidden' },
})

type Status = 'saved' | 'saving' | 'unsaved' | 'failed'
const STATUS_WORDS: Record<Status, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', failed: 'Not saved' }

export function SheetEditor({ html, editable, onSave, controlRef }: {
  /** The JSON workbook to show (the newest version). */
  html: string
  /** A person may change it (an older version or a missing connection may not be). */
  editable: boolean
  onSave: (json: string) => Promise<SheetSaveResult>
  controlRef?: MutableRefObject<SheetControl | null>
}) {
  const parsed = useMemo(() => parseWorkbook(html), [html])
  const container = useRef<HTMLDivElement>(null)
  const handle = useRef<SheetHandle | null>(null)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('saved')
  const [failure, setFailure] = useState<string | null>(null)
  const dirty = useRef(false)
  const saving = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)
  const settleTimer = useRef<number | undefined>(undefined)
  /** The JSON of what was loaded or last saved, as the editor writes it back. */
  const baseline = useRef<string | null>(null)
  const lastJson = useRef('')
  const canEditRef = useRef(editable)
  canEditRef.current = editable
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const flushRef = useRef<() => Promise<void>>(async () => undefined)
  /** The first workbook to show: later text comes through the effect below. */
  const first = useRef(parsed.ok ? parsed.workbook : null)

  const settle = () => {
    const h = handle.current
    if (h === null || !canEditRef.current) return
    const now = stringifyWorkbook(h.snapshot())
    if (now === baseline.current) return
    lastJson.current = now
    dirty.current = true
    setStatus('unsaved')
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void flushRef.current(), SHEET_SAVE_DELAY_MS)
  }
  const settleRef = useRef(settle)
  settleRef.current = settle

  flushRef.current = async () => {
    if (saving.current || !dirty.current) return
    saving.current = true
    dirty.current = false
    setStatus('saving')
    const sent = lastJson.current
    const result = await onSaveRef.current(sent)
    saving.current = false
    if (result.ok) baseline.current = sent
    else {
      setStatus('failed')
      setFailure(result.message)
      const latest = result.latest === undefined ? null : parseWorkbook(result.latest)
      if (latest?.ok && handle.current) {
        handle.current.setWorkbook(latest.workbook)
        lastJson.current = baseline.current = stringifyWorkbook(handle.current.snapshot())
      }
      return
    }
    setFailure(null)
    if (dirty.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => void flushRef.current(), SHEET_SAVE_DELAY_MS)
    } else setStatus('saved')
  }

  // Univer is loaded and started once, here in the browser.
  useEffect(() => {
    const el = container.current
    const start = first.current
    if (el === null || start === null) return
    let gone = false
    let mounted: SheetHandle | null = null
    import('./univer-host').then(({ mountSheet }) => gone ? null : mountSheet(el, start, canEditRef.current, () => {
      window.clearTimeout(settleTimer.current)
      settleTimer.current = window.setTimeout(() => settleRef.current(), SETTLE_MS)
    })).then((h) => {
      if (h === null) return
      if (gone) { h.dispose(); return }
      mounted = h
      handle.current = h
      baseline.current = lastJson.current = stringifyWorkbook(h.snapshot())
      if (controlRef) controlRef.current = { workbook: () => h.snapshot(), values: () => h.values() }
      setReady(true)
    }).catch(() => { if (!gone) setLoadError('Could not load the spreadsheet editor.') })
    return () => {
      gone = true
      window.clearTimeout(saveTimer.current)
      window.clearTimeout(settleTimer.current)
      if (mounted !== null) {
        // Leaving with unsaved cells saves them.
        if (canEditRef.current) settleRef.current()
        if (dirty.current && !saving.current) void onSaveRef.current(lastJson.current)
        if (controlRef) controlRef.current = null
        handle.current = null
        mounted.dispose()
      }
    }
    // Started once for this mount: the first workbook and the control ref are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { handle.current?.setEditable(editable) }, [editable, ready])

  // Text from outside (a newer version, another version picked) replaces the sheet unless the person has unsaved changes.
  useEffect(() => {
    const h = handle.current
    if (!ready || h === null || !parsed.ok || dirty.current || saving.current) return
    const next = stringifyWorkbook(parsed.workbook)
    if (next === baseline.current) return
    h.setWorkbook(parsed.workbook)
    lastJson.current = baseline.current = stringifyWorkbook(h.snapshot())
  }, [ready, parsed])

  return (
    <div {...stylex.props(styles.root)} data-testid="sheet-editor">
      <HStack gap={2} vAlign="center" xstyle={styles.bar}>
        {!ready && loadError === null && parsed.ok && <Spinner size="sm" />}
        <Text type="supporting" color={status === 'failed' ? 'primary' : 'secondary'} maxLines={1} xstyle={styles.status} data-testid="sheet-status">
          {editable ? STATUS_WORDS[status] : ''}
        </Text>
      </HStack>
      {!parsed.ok && <Banner status="error" title={parsed.error} />}
      {loadError !== null && <Banner status="error" title={loadError} />}
      {status === 'failed' && failure !== null && <Banner status="error" title={failure} />}
      {parsed.ok && <div ref={container} {...stylex.props(styles.grid)} aria-label="Spreadsheet" />}
    </div>
  )
}
