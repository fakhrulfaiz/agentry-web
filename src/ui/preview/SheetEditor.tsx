'use client'

/**
 * The spreadsheet canvas: Univer (loaded here, in the browser, on first use, so no other page carries it) with autosave.
 * A person edits cells and the JSON workbook saves itself about a second and a half after the last real change
 * (`onSave`); a change is a difference from what was loaded or last saved, so opening a sheet never saves it. While the
 * agent writes, the canvas shows "Building" instead of this editor (see `CanvasView`).
 */
import { Banner } from '@astryxdesign/core/Banner'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { parseWorkbook, stringifyWorkbook, type Chart, type ComputedValues, type Workbook } from '@/chat/sheet'
import { sheetActionLabel, type SheetAction } from '@/chat/sheet-actions'
import { AddChartDialog } from './AddChartDialog'
import { SheetCharts } from './SheetCharts'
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
  /** Opens the Add chart form. */
  openAddChart: () => void
  /** Puts a whole other workbook (an imported file) in the grid; it saves like any edit. */
  replaceWorkbook: (workbook: Workbook) => void
  /** Plays live sheet actions (selection/fill) for real-time generation. */
  playActions: (actions: SheetAction[]) => Promise<void>
}

/** Which of the two views of a sheet is shown; the grid stays mounted under Charts. */
export type SheetView = 'sheet' | 'charts'

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  grid: { position: 'relative', flexGrow: 1, minBlockSize: 240, overflow: 'hidden' },
  hidden: { visibility: 'hidden' },
  fill: { position: 'absolute', inset: 0 },
})

/** Where saving stands; `SHEET_STATUS_WORDS` has the words for the canvas header. */
export type SheetStatus = 'saved' | 'saving' | 'unsaved' | 'failed'
export const SHEET_STATUS_WORDS: Record<SheetStatus, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', failed: 'Not saved' }

export function SheetEditor({ html, editable, onSave, controlRef, onStatus, onActionProgress, view = 'sheet', onView, onChartCount }: {
  /** The JSON workbook to show (the newest version). */
  html: string
  /** A person may change it (an older version or a missing connection may not be). */
  editable: boolean
  onSave: (json: string) => Promise<SheetSaveResult>
  controlRef?: MutableRefObject<SheetControl | null>
  /** Told whenever saving moves on (so the canvas header can show it); `null` while the sheet cannot be edited. */
  onStatus?: (status: SheetStatus | null) => void
  /** Reports the current live action label while playing generated sheet actions. */
  onActionProgress?: (label: string | null) => void
  view?: SheetView
  /** Asks for a view (adding a chart shows Charts). */
  onView?: (view: SheetView) => void
  /** Told how many charts the workbook has. */
  onChartCount?: (count: number) => void
}) {
  const parsed = useMemo(() => parseWorkbook(html), [html])
  const container = useRef<HTMLDivElement>(null)
  const handle = useRef<SheetHandle | null>(null)
  const onStatusRef = useRef(onStatus)
  onStatusRef.current = onStatus
  const onActionProgressRef = useRef(onActionProgress)
  onActionProgressRef.current = onActionProgress
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<SheetStatus>('saved')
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
  const playActions = async (actions: SheetAction[]): Promise<void> => {
    const h = handle.current
    if (!h) return
    for (const action of actions) {
      onActionProgressRef.current?.(sheetActionLabel(action))
      if (action.type === 'select') {
        h.select(action.sheet, action.range)
        await new Promise((r) => setTimeout(r, 60))
      } else if (action.type === 'set') {
        h.select(action.sheet, action.cell)
        h.setValues(action.sheet, action.cell, [[action.value]])
        await new Promise((r) => setTimeout(r, 40))
      } else if (action.type === 'fill') {
        h.select(action.sheet, action.range)
        for (let i = 0; i < action.values.length; i++) {
          const row = action.values[i]!
          const col = action.range.match(/[A-Z]+/i)?.[0] ?? 'A'
          const startRow = Number(action.range.match(/(\d+)/)?.[1] ?? '1')
          h.setValues(action.sheet, `${col}${startRow + i}`, [row])
          await new Promise((r) => setTimeout(r, 40))
        }
      } else if (action.type === 'progress') {
        await new Promise((r) => setTimeout(r, 30))
      } else if (action.type === 'done') {
        break
      }
    }
    onActionProgressRef.current?.(null)
  }
  /** The first workbook to show: later text comes through the effect below. */
  const first = useRef(parsed.ok ? parsed.workbook : null)
  /** Charts by sheet name: Univer knows nothing of them, so they are merged into every snapshot. */
  const charts = useRef<Record<string, Chart[]>>(chartsOf(first.current))
  const [rev, setRev] = useState(0)
  const [adding, setAdding] = useState<string | null>(null)
  const onViewRef = useRef(onView)
  onViewRef.current = onView
  const onCountRef = useRef(onChartCount)
  onCountRef.current = onChartCount
  /** The workbook as it is now: the editor's cells plus the charts. */
  const read = (): Workbook => {
    const wb = handle.current!.snapshot()
    return { sheets: wb.sheets.map(({ charts: _own, ...s }) => (charts.current[s.name]?.length ? { ...s, charts: charts.current[s.name] } : s)) }
  }
  const countCharts = () => onCountRef.current?.(Object.values(charts.current).reduce((n, l) => n + l.length, 0))

  const settle = () => {
    const h = handle.current
    if (h === null || !canEditRef.current) return
    setRev((n) => n + 1)
    const now = stringifyWorkbook(read())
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
        charts.current = chartsOf(latest.workbook)
        countCharts()
        lastJson.current = baseline.current = stringifyWorkbook(read())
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
      baseline.current = lastJson.current = stringifyWorkbook(read())
      if (controlRef) {
        controlRef.current = {
          workbook: read,
          values: () => h.values(),
          openAddChart: () => { setAdding(h.selection?.()?.range ?? ''); onViewRef.current?.('charts') },
          replaceWorkbook: (wb) => {
            h.setWorkbook(wb)
            charts.current = chartsOf(wb)
            countCharts()
            window.clearTimeout(settleTimer.current)
            settleRef.current()
          },
          playActions,
        }
      }
      countCharts()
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

  useEffect(() => { onStatusRef.current?.(editable && parsed.ok ? status : null) }, [status, editable, parsed.ok])
  useEffect(() => () => onStatusRef.current?.(null), [])

  // Text from outside (a newer version, another version picked) replaces the sheet unless the person has unsaved changes.
  useEffect(() => {
    const h = handle.current
    if (!ready || h === null || !parsed.ok || dirty.current || saving.current) return
    const next = stringifyWorkbook(parsed.workbook)
    if (next === baseline.current) return
    h.setWorkbook(parsed.workbook)
    charts.current = chartsOf(parsed.workbook)
    countCharts()
    setRev((n) => n + 1)
    lastJson.current = baseline.current = stringifyWorkbook(read())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, parsed])

  const changeCharts = (next: Record<string, Chart[]>) => {
    charts.current = next
    countCharts()
    settleRef.current()
  }
  const shownData = useMemo(() => {
    if (view !== 'charts' || !ready || handle.current === null) return null
    return { workbook: read(), values: handle.current.values() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ready, rev])

  return (
    <div {...stylex.props(styles.root)} data-testid="sheet-editor">
      {!parsed.ok && <Banner status="error" title={parsed.error} />}
      {loadError !== null && <Banner status="error" title={loadError} />}
      {status === 'failed' && failure !== null && <Banner status="error" title={failure} />}
      {parsed.ok && (
        <div {...stylex.props(styles.grid)}>
          <div ref={container} {...stylex.props(styles.fill, view === 'charts' && styles.hidden)} aria-label="Spreadsheet" aria-hidden={view === 'charts'} />
          {view === 'charts' && shownData !== null && (
            <SheetCharts
              workbook={shownData.workbook}
              values={shownData.values}
              canEdit={editable}
              onAdd={() => setAdding(handle.current?.selection?.()?.range ?? '')}
              onRemove={(sheet, index) => changeCharts({ ...charts.current, [sheet]: (charts.current[sheet] ?? []).filter((_, i) => i !== index) })}
            />
          )}
        </div>
      )}
      <AddChartDialog
        isOpen={adding !== null}
        initialRange={adding ?? ''}
        onClose={() => setAdding(null)}
        onAdd={(chart) => {
          const sheet = handle.current?.selection?.()?.sheet ?? handle.current?.snapshot().sheets[0]?.name
          if (sheet === undefined) return
          changeCharts({ ...charts.current, [sheet]: [...(charts.current[sheet] ?? []), chart].slice(0, 6) })
          setAdding(null)
          onViewRef.current?.('charts')
        }}
      />
    </div>
  )
}

const chartsOf = (wb: Workbook | null): Record<string, Chart[]> => Object.fromEntries((wb?.sheets ?? []).filter((s) => s.charts?.length).map((s) => [s.name, s.charts!]))
