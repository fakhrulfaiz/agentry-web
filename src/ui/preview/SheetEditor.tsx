'use client'

/**
 * The spreadsheet canvas: Univer (loaded here, in the browser, on first use, so no other page carries it) with autosave.
 * A person edits cells and the JSON workbook saves itself about a second and a half after the last real change
 * (`onSave`); a change is a difference from what was loaded or last saved, so opening a sheet never saves it. While the
 * agent writes, the canvas shows "Building" instead of this editor (see `CanvasView`).
 */
import { WorkingVeil } from '@/ui/shared/WorkingVeil'
import { Banner } from '@astryxdesign/core/Banner'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { type CellValue, parseWorkbook, stringifyWorkbook, type Chart, type ComputedValues, type Workbook, chartData } from '@/chat/sheet'
import { cellsSelection, clearCanvasSelection, setCanvasSelection } from '@/chat/canvas-selection'
import { cellKey, cellsWritten, changedCells, nextBlock, type LiveCell } from '@/chat/sheet-live'
import { createPortal } from 'react-dom'
import { FloatingChartBox } from './FloatingChartBox'
import { AddChartDialog } from './AddChartDialog'
import { SheetCharts } from './SheetCharts'
import type { SheetHandle } from './univer-host'

/** How long after the last change the sheet is saved. */
export const SHEET_SAVE_DELAY_MS = 1500
/** Univer fires many small commands for one edit (formulas recalculating); they are read together. */
const SETTLE_MS = 150
/** How long a block stays selected before it is filled, and filled before the next is selected. */
const PLAY_TICK_MS = 140
/** Above this many changed cells the finished sheet goes in at once: filling it cell by cell would take far too long. */
const PLAY_MAX_CELLS = 300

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

export function SheetEditor({ html, liveHtml, editable, onSave, controlRef, onStatus, onFilling, view = 'sheet', onView, onChartCount }: {
  /** The JSON workbook to show (the newest version). */
  html: string
  /** The workbook still being written: its cells are played in as they arrive. */
  liveHtml?: string
  /** Told which sheet and range are being filled, and null when done. */
  onFilling?: (where: string | null) => void
  /** A person may change it (an older version or a missing connection may not be). */
  editable: boolean
  onSave: (json: string) => Promise<SheetSaveResult>
  controlRef?: MutableRefObject<SheetControl | null>
  /** Told whenever saving moves on (so the canvas header can show it); `null` while the sheet cannot be edited. */
  onStatus?: (status: SheetStatus | null) => void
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

  // Live filling: the cells waiting to be written, what the grid holds, and the workbook to end on.
  const queue = useRef(new Map<string, LiveCell>())
  const shownCells = useRef(new Map<string, CellValue | null>())
  const timer = useRef<number | undefined>(undefined)
  const goal = useRef<Workbook | null>(null)
  const playing = useRef(false)
  const liveRef = useRef(liveHtml !== undefined)
  liveRef.current = liveHtml !== undefined

  const listed = (wb: Workbook): LiveCell[] => wb.sheets.flatMap((s) => Object.entries(s.cells).map(([ref, value]) => ({ sheet: s.name, ref, value })))

  /** Ends on the finished workbook, reloading the grid only if it still differs in something that cannot be written in. */
  const finish = () => {
    const h = handle.current
    const wb = goal.current
    if (h === null || wb === null || liveRef.current) return
    goal.current = null
    h.dress(wb)
    // Cells are written in as they play; formatting other than bold only comes with a reload of the grid.
    const same = (a: Workbook) => stringifyWorkbook({ sheets: a.sheets.map((s) => { const { charts: _charts, colWidths: _widths, bold: _bold, ...rest } = s; return rest }) })
    if (same(h.snapshot()) !== same(wb)) h.setWorkbook(wb)
    charts.current = chartsOf(wb)
    countCharts()
    setRev((n) => n + 1)
    window.clearTimeout(settleTimer.current)
    lastJson.current = baseline.current = stringifyWorkbook(read())
    playing.current = false
    h.setEditable(canEditRef.current)
  }

  /** The block selected and waiting to be filled. */
  const selected = useRef<ReturnType<typeof nextBlock>>(null)
  const onFillingRef = useRef(onFilling)
  onFillingRef.current = onFilling

  const fill = (h: SheetHandle, block: NonNullable<ReturnType<typeof nextBlock>>) => {
    for (const cell of block.cells) {
      queue.current.delete(cellKey(cell))
      shownCells.current.set(cellKey(cell), cell.value)
    }
    h.write(block.sheet, block.cells)
  }

  // One tick selects a block, the next fills it. A long queue fills several blocks a tick, so it never lags far behind.
  const step = () => {
    timer.current = undefined
    const h = handle.current
    if (h === null) return
    const block = selected.current
    if (block !== null) {
      selected.current = null
      fill(h, block)
      for (let extra = Math.floor(queue.current.size / 60); extra > 0; extra--) {
        const more = nextBlock(queue.current.values())
        if (more === null) break
        h.select(more.sheet, more.range)
        fill(h, more)
      }
    } else {
      selected.current = nextBlock(queue.current.values())
      if (selected.current !== null) {
        h.select(selected.current.sheet, selected.current.range)
        onFillingRef.current?.(`${selected.current.sheet} ${selected.current.range}`)
      }
    }
    if (selected.current !== null || queue.current.size > 0) timer.current = window.setTimeout(step, PLAY_TICK_MS)
    else {
      onFillingRef.current?.(null)
      finish()
    }
  }

  /** Queues the cells that differ from the grid; saving waits until the finished workbook is in. */
  const play = (cells: LiveCell[]) => {
    const h = handle.current
    if (h === null) return
    if (!playing.current) {
      playing.current = true
      shownCells.current = new Map(listed(h.snapshot()).map((c) => [cellKey(c), c.value]))
      h.setEditable(true)
    }
    for (const cell of changedCells(cells, shownCells.current)) queue.current.set(cellKey(cell), cell)
    if (queue.current.size > PLAY_MAX_CELLS && !liveRef.current) {
      window.clearTimeout(timer.current)
      timer.current = undefined
      selected.current = null
      queue.current.clear()
      onFillingRef.current?.(null)
      finish()
      return
    }
    if (timer.current === undefined) timer.current = window.setTimeout(step, PLAY_TICK_MS)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (ready && liveHtml !== undefined) play(cellsWritten(liveHtml))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, liveHtml])

  const settle = () => {
    const h = handle.current
    if (h === null || !canEditRef.current || playing.current) return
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
    }, (selected) => {
      // Live filling moves the selection itself.
      if (!playing.current && !gone) setCanvasSelection(selected === null ? null : cellsSelection(selected.sheet, selected.range))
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
        }
      }
      countCharts()
      setReady(true)
    }).catch(() => { if (!gone) setLoadError('Could not load the spreadsheet editor.') })
    return () => {
      gone = true
      clearCanvasSelection()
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

  useEffect(() => { handle.current?.setEditable(editable || playing.current) }, [editable, ready])

  useEffect(() => { onStatusRef.current?.(editable && parsed.ok ? status : null) }, [status, editable, parsed.ok])
  useEffect(() => () => onStatusRef.current?.(null), [])

  // Text from outside (a newer version, another version picked) replaces the sheet unless the person has unsaved changes.
  useEffect(() => {
    const h = handle.current
    if (!ready || h === null || !parsed.ok || dirty.current || saving.current) return
    const next = stringifyWorkbook(parsed.workbook)
    if (next === baseline.current && !playing.current) return
    // A newer version is filled in cell by cell too: what it adds, changes and clears.
    const cells = listed(parsed.workbook)
    const kept = new Set(cells.map(cellKey))
    const cleared = listed(h.snapshot()).filter((c) => !kept.has(cellKey(c))).map((c) => ({ ...c, value: null }))
    goal.current = parsed.workbook
    play([...cells, ...cleared])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, parsed])

  const changeCharts = (next: Record<string, Chart[]>) => {
    charts.current = next
    countCharts()
    settleRef.current()
  }
  // Charts also float over the cells: the grid places the boxes, and each is drawn from here.
  const [chartNodes, setChartNodes] = useState<Record<string, HTMLElement>>({})
  const floating = useMemo(() => {
    if (!ready || handle.current === null) return []
    const workbook = read()
    const values = handle.current.values()
    const seen = new Map<string, number>()
    return workbook.sheets.flatMap((sheet) => (sheet.charts ?? []).map((chart, index) => {
      const id = `${sheet.name}|${chart.type}|${chart.range}|${chart.title}`
      const n = seen.get(id) ?? 0
      seen.set(id, n + 1)
      return { key: `${id}|${String(n)}`, sheet: sheet.name, index, chart, data: chartData(sheet, values, chart) }
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, rev])
  const floatingRef = useRef(floating)
  floatingRef.current = floating
  useEffect(() => {
    const h = handle.current
    if (!ready || h === null) return
    const find = (key: string) => floatingRef.current.find((c) => c.key === key)
    h.charts(floating.map((c) => ({ key: c.key, sheet: c.sheet, ...(c.chart.pos ? { pos: c.chart.pos } : {}) })), {
      mount: (key, el) => setChartNodes((now) => {
        if ((now[key] ?? null) === el) return now
        const next = { ...now }
        if (el === null) delete next[key]
        else next[key] = el
        return next
      }),
      moved: (key, pos) => {
        const at = find(key)
        if (!at || !canEditRef.current) return
        changeCharts({ ...charts.current, [at.sheet]: (charts.current[at.sheet] ?? []).map((c, i) => (i === at.index ? { ...c, pos } : c)) })
      },
      deleted: (key) => {
        const at = find(key)
        if (!at || !canEditRef.current) return
        changeCharts({ ...charts.current, [at.sheet]: (charts.current[at.sheet] ?? []).filter((_, i) => i !== at.index) })
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, floating])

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
          {!ready && loadError === null && <OpeningSheet workbook={parsed.workbook} />}
          {floating.map((c) => (chartNodes[c.key] ? createPortal(<FloatingChartBox title={c.chart.title} type={c.chart.type} data={c.data} />, chartNodes[c.key]!, c.key) : null))}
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

const previewStyles = stylex.create({
  box: { position: 'absolute', inset: 0, overflow: 'hidden' },
  table: { borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 12 },
  cell: {
    inlineSize: 110, blockSize: 24, paddingInline: 4, overflow: 'hidden', whiteSpace: 'nowrap',
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
  },
})

/** While the grid starts: the first cells as a plain table, blurred, so the sheet never looks gone. */
function OpeningSheet({ workbook }: { workbook: Workbook }) {
  const cells = workbook.sheets[0]?.cells ?? {}
  return (
    <div {...stylex.props(previewStyles.box)} aria-hidden>
      <table {...stylex.props(previewStyles.table)}>
        <tbody>
          {Array.from({ length: 30 }, (_, row) => (
            <tr key={row}>
              {Array.from({ length: 12 }, (_, col) => {
                const value = cells[`${String.fromCharCode(65 + col)}${String(row + 1)}`]
                return <td key={col} {...stylex.props(previewStyles.cell)}>{value === undefined ? '' : String(value)}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <WorkingVeil kind="veil" phrases={['Opening the sheet…']} />
    </div>
  )
}

const chartsOf = (wb: Workbook | null): Record<string, Chart[]> => Object.fromEntries((wb?.sheets ?? []).filter((s) => s.charts?.length).map((s) => [s.name, s.charts!]))
