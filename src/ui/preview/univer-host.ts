/**
 * The only module that imports Univer (open-source presets, Apache-2.0; nothing from `@univerjs-pro`). `SheetEditor`
 * loads it with a dynamic `import()` in the browser, so no other page carries Univer's code or its stylesheet.
 */
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import SheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US'
import { UniverSheetsDrawingPreset } from '@univerjs/preset-sheets-drawing'
import SheetsDrawingEnUS from '@univerjs/preset-sheets-drawing/locales/en-US'
import { UniverSheetsConditionalFormattingPreset } from '@univerjs/preset-sheets-conditional-formatting'
import SheetsConditionalFormattingEnUS from '@univerjs/preset-sheets-conditional-formatting/locales/en-US'
import '@univerjs/preset-sheets-conditional-formatting/lib/index.css'
import { UniverSheetsDataValidationPreset } from '@univerjs/preset-sheets-data-validation'
import SheetsDataValidationEnUS from '@univerjs/preset-sheets-data-validation/locales/en-US'
import '@univerjs/preset-sheets-data-validation/lib/index.css'
import { UniverSheetsFilterPreset } from '@univerjs/preset-sheets-filter'
import SheetsFilterEnUS from '@univerjs/preset-sheets-filter/locales/en-US'
import '@univerjs/preset-sheets-filter/lib/index.css'
import { UniverSheetsSortPreset } from '@univerjs/preset-sheets-sort'
import SheetsSortEnUS from '@univerjs/preset-sheets-sort/locales/en-US'
import '@univerjs/preset-sheets-sort/lib/index.css'
import { UniverSheetsFindReplacePreset } from '@univerjs/preset-sheets-find-replace'
import SheetsFindReplaceEnUS from '@univerjs/preset-sheets-find-replace/locales/en-US'
import '@univerjs/preset-sheets-find-replace/lib/index.css'
import { UniverSheetsHyperLinkPreset } from '@univerjs/preset-sheets-hyper-link'
import SheetsHyperLinkEnUS from '@univerjs/preset-sheets-hyper-link/locales/en-US'
import '@univerjs/preset-sheets-hyper-link/lib/index.css'
import { UniverSheetsNotePreset } from '@univerjs/preset-sheets-note'
import SheetsNoteEnUS from '@univerjs/preset-sheets-note/locales/en-US'
import '@univerjs/preset-sheets-note/lib/index.css'
import { createElement } from 'react'
import { CommandType, createUniver, defaultTheme, LocaleType, mergeLocales } from '@univerjs/presets'
import '@univerjs/preset-sheets-core/lib/index.css'
import '@univerjs/preset-sheets-drawing/lib/index.css'
import { isDarkNow } from '@/ui/shared/use-is-dark'
import { columnLetters, parseRef, rangeText, fromUniver, toUniver, type CellValue, type ChartPos, type ComputedValues, type UniverWorkbook, type Workbook } from '@/chat/sheet'

/** A chart to float over one sheet. The caller draws it into the element `mount` hands over. */
export interface FloatingChart { key: string; sheet: string; pos?: ChartPos }
export interface ChartHooks {
  /** The element a chart draws into, or null when its box goes away. */
  mount: (key: string, el: HTMLElement | null) => void
  moved: (key: string, pos: ChartPos) => void
  /** The person deleted the box on the grid. */
  deleted: (key: string) => void
}

export interface SheetHandle {
  /** Shows these charts over the cells: adds, removes and repositions to match. */
  charts: (wanted: readonly FloatingChart[], hooks: ChartHooks) => void
  /** The workbook as it is now (formulas as text). */
  snapshot: () => Workbook
  /** Computed values of formula cells, by sheet name and cell. */
  values: () => ComputedValues
  /** The active sheet and the selected range (cut to where there is data), or null when nothing is selected. */
  selection: () => { sheet: string; range: string } | null
  /** Selects the range about to be filled (live filling), showing its sheet and adding it if need be. */
  select: (sheet: string, range: string) => void
  /** Writes cells of one sheet. */
  write: (sheet: string, cells: readonly { ref: string; value: CellValue | null }[]) => void
  /** Bolds ranges and widens columns to their text, as a fresh load would, without reloading. */
  dress: (workbook: Workbook) => void
  setEditable: (editable: boolean) => void
  /** Replaces everything shown (a newer version arrived). */
  setWorkbook: (workbook: Workbook) => void
  dispose: () => void
}

/** Each workbook shown gets its own id: the formula engine keeps links by id, and reusing one makes it report lost formulas. */
let units = 0

/** Toolbar items a person editing a small table does not need: the single row keeps undo, formatting, colours, borders, merge, alignment and number format. */
const HIDDEN = ['sheet.menu.paste', 'sheet.command.paste', 'sheet.command.set-range-font-family', 'sheet.command.set-range-fontsize', 'sheet.command.set-range-font-increase', 'sheet.command.set-range-font-decrease', 'sheet.command.set-range-subscript', 'sheet.command.set-range-superscript', 'sheet.menu.paste-special', 'sheet.menu.image', 'sheet.menu.worksheet-background-image']
const menu = Object.fromEntries(HIDDEN.map((id) => [id, { hidden: true }]))

/** The app's accent (Signal Blue) as Univer's primary scale. */
const theme = { ...defaultTheme, primary: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' } }

/** Width of a column of text at about 8 px a character, so a long label is not clipped (display only). */
const widthOf = (length: number): number => Math.min(260, Math.max(64, length * 8 + 16))

/** Univer's workbook data for a workbook, typed as ours. Columns of a sheet without widths are sized to their text; the font is the app's. */
function unit(workbook: Workbook): never {
  const data = toUniver(workbook, `workbook-${String(++units)}`)
  workbook.sheets.forEach((sheet, i) => {
    if (sheet.colWidths !== undefined) return
    const longest = new Map<number, number>()
    for (const [ref, value] of Object.entries(sheet.cells)) {
      const at = parseRef(ref)
      if (at === null) continue
      const length = typeof value === 'string' && value.startsWith('=') ? 10 : String(value).length
      longest.set(at.col, Math.max(longest.get(at.col) ?? 0, length))
    }
    const target = data.sheets[`sheet-${String(i + 1)}`]!
    target.columnData ??= {}
    for (const [col, length] of longest) target.columnData[String(col)] = { w: widthOf(length) }
  })
  return { ...data, defaultStyle: { ff: 'Inter, system-ui, sans-serif', fs: 11 } } as never
}

/** Puts a spreadsheet in `container`. `onChange` is told after every edit (and after any change Univer makes to the data). */
export async function mountSheet(container: HTMLElement, workbook: Workbook, editable: boolean, onChange: () => void, onSelect: (selected: { sheet: string; range: string } | null) => void = () => undefined): Promise<SheetHandle> {
  // Univer gets its own element, so disposing one start (React's second mount in development) cannot wipe another's.
  const root = document.createElement('div')
  root.style.cssText = 'position:absolute;inset:0'
  container.appendChild(root)
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: mergeLocales(SheetsCoreEnUS, SheetsDrawingEnUS, SheetsConditionalFormattingEnUS, SheetsDataValidationEnUS, SheetsFilterEnUS, SheetsSortEnUS, SheetsFindReplaceEnUS, SheetsHyperLinkEnUS, SheetsNoteEnUS) },
    theme,
    darkMode: isDarkNow(),
    presets: [UniverSheetsCorePreset({ container: root, ribbonType: 'simple', header: true, toolbar: true, formulaBar: true, menu, footer: { sheetBar: true, statisticBar: false, menus: false, zoomSlider: false } }), UniverSheetsDrawingPreset(), UniverSheetsConditionalFormattingPreset(), UniverSheetsDataValidationPreset(), UniverSheetsFilterPreset(), UniverSheetsSortPreset(), UniverSheetsFindReplacePreset(), UniverSheetsHyperLinkPreset(), UniverSheetsNotePreset()],
  })
  // The app's light or dark mode.
  const watch = new MutationObserver(() => univerAPI.toggleDarkMode(isDarkNow()))
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme-mode', 'data-theme'] })
  let book = univerAPI.createWorkbook(unit(workbook))
  let canEdit = editable
  book.setEditable(canEdit)
  const listener = univerAPI.addEvent(univerAPI.Event.CommandExecuted, (event) => {
    if (event.type === CommandType.MUTATION) onChange()
  })
  const data = (): UniverWorkbook => book.save() as unknown as UniverWorkbook
  // One empty cell is where the person clicked, not something to ask about.
  const onSelected = univerAPI.addEvent(univerAPI.Event.SelectionChanged, ({ worksheet, selections }) => {
    const r = selections.at(-1)
    if (r === undefined) return onSelect(null)
    if (r.startRow === r.endRow && r.startColumn === r.endColumn) {
      const value = worksheet.getRange(r.startRow, r.startColumn).getValue() as unknown
      if (value === null || value === undefined || value === '') return onSelect(null)
    }
    onSelect({ sheet: worksheet.getSheetName(), range: rangeText(r.startRow, r.startColumn, r.endRow, r.endColumn) })
  })

  // Charts float over the grid as boxes Univer moves and resizes; what is drawn inside is the caller's.
  let wantedCharts: readonly FloatingChart[] = []
  let chartHooks: ChartHooks | null = null
  const boxes = new Map<string, { id: string; sheet: string; pos: ChartPos }>()
  let arranging = false
  let boxCount = 0
  univerAPI.registerComponent('agentry-chart', ({ data: given }: { data?: { key: string } }) => createElement('div', { style: { width: '100%', height: '100%' }, ref: (el: HTMLDivElement | null) => chartHooks?.mount(given!.key, el) }))
  const placed = (name: string, id: string): ChartPos | null => {
    const at = (book.getSheetByName(name)?.getFloatDomById(id) as { position?: { left: number; top: number; width: number; height: number } } | null | undefined)?.position
    return at ? { x: Math.round(at.left), y: Math.round(at.top), w: Math.round(at.width), h: Math.round(at.height) } : null
  }
  /** Right of the data, one under another; over it when that would be out of sight. */
  const beside = (name: string, slot: number): ChartPos => {
    const sheet = book.getSheetByName(name)!
    const saved = fromUniver(data()).sheets.find((s) => s.name === name)
    const used = Object.keys(saved?.cells ?? {}).reduce((max, ref) => Math.max(max, (parseRef(ref)?.col ?? -1) + 1), 0)
    let x = 24
    for (let col = 0; col < used; col++) x += sheet.getColumnWidth(col)
    return { x: Math.max(24, Math.min(x, root.clientWidth - 520)), y: 40 + slot * 272, w: 440, h: 256 }
  }
  /** Univer refuses chart commands on a read-only workbook, so ours run with it unlocked for that moment. */
  const unlocked = (run: () => void) => {
    if (!canEdit) book.setEditable(true)
    try { run() } finally { book.setEditable(canEdit) }
  }
  const arrange = () => unlocked(place)
  const place = () => {
    arranging = true
    for (const [key, box] of boxes) {
      const want = wantedCharts.find((c) => c.key === key)
      if (want && (want.pos === undefined || JSON.stringify(want.pos) === JSON.stringify(box.pos))) continue
      book.getSheetByName(box.sheet)?.removeFloatDom(box.id)
      boxes.delete(key)
    }
    const slots = new Map<string, number>()
    for (const chart of wantedCharts) {
      const slot = slots.get(chart.sheet) ?? 0
      slots.set(chart.sheet, slot + 1)
      const sheet = book.getSheetByName(chart.sheet)
      if (boxes.has(chart.key) || sheet === null) continue
      const pos = chart.pos ?? beside(chart.sheet, slot)
      const id = `chart-${String(++boxCount)}`
      const made = sheet.addFloatDomToPosition({ componentKey: 'agentry-chart', initPosition: { startX: pos.x, endX: pos.x + pos.w, startY: pos.y, endY: pos.y + pos.h }, data: { key: chart.key } }, id)
      if (made) boxes.set(chart.key, { id, sheet: chart.sheet, pos })
    }
    arranging = false
  }
  const onMoved = univerAPI.addEvent(univerAPI.Event.FloatDomUpdated, () => {
    if (arranging) return
    for (const [key, box] of boxes) {
      const pos = placed(box.sheet, box.id)
      if (pos === null || (pos.x === box.pos.x && pos.y === box.pos.y && pos.w === box.pos.w && pos.h === box.pos.h)) continue
      box.pos = pos
      chartHooks?.moved(key, pos)
    }
  })
  const onDeleted = univerAPI.addEvent(univerAPI.Event.FloatDomDeleted, () => {
    if (arranging) return
    for (const [key, box] of boxes) {
      if (placed(box.sheet, box.id) !== null) continue
      boxes.delete(key)
      chartHooks?.deleted(key)
    }
  })
  return {
    charts: (wanted, hooks) => {
      wantedCharts = wanted
      chartHooks = hooks
      arrange()
    },
    snapshot: () => fromUniver(data()),
    values: () => {
      const out: ComputedValues = {}
      const wb = data()
      for (const id of wb.sheetOrder) {
        const sheet = wb.sheets[id]
        if (sheet === undefined) continue
        const values: Record<string, CellValue> = {}
        const rows = sheet.cellData ?? {}
        for (const r of Object.keys(rows)) {
          for (const [c, cell] of Object.entries(rows[r] ?? {})) {
            if (cell?.f && cell.v !== undefined && cell.v !== null) values[`${columnLetters(Number(c))}${String(Number(r) + 1)}`] = cell.v
          }
        }
        out[sheet.name] = values
      }
      return out
    },
    selection: () => {
      try {
        const sheet = book.getActiveSheet()
        const r = sheet.getSelection()?.getActiveRange()?.getRange()
        if (!r) return null
        const name = sheet.getSheetName()
        const rows = (data().sheets[sheet.getSheetId()]?.cellData ?? {})
        let lastRow = 0
        let lastCol = 0
        for (const [row, cols] of Object.entries(rows)) for (const col of Object.keys(cols ?? {})) { lastRow = Math.max(lastRow, Number(row)); lastCol = Math.max(lastCol, Number(col)) }
        return { sheet: name, range: rangeText(r.startRow, r.startColumn, Math.min(r.endRow, Math.max(lastRow, r.startRow)), Math.min(r.endColumn, Math.max(lastCol, r.startColumn))) }
      } catch { return null }
    },
    select: (sheetName, range) => {
      let sheet = book.getSheetByName(sheetName)
      if (sheet === null) {
        // A blank workbook's untouched first sheet becomes the first one written, so no empty "Sheet1" is left.
        const first = book.getSheetByName('Sheet1')
        if (first !== null && fromUniver(data()).sheets.every((s) => Object.keys(s.cells).length === 0)) sheet = first.setName(sheetName)
        else sheet = book.insertSheet(sheetName)
      }
      if (book.getActiveSheet().getSheetName() !== sheetName) book.setActiveSheet(sheet)
      sheet.getRange(range).activate()
    },
    write: (sheetName, cells) => {
      const sheet = book.getSheetByName(sheetName)
      if (sheet === null) return
      for (const { ref, value } of cells) sheet.getRange(ref).setValue((typeof value === 'string' && value.startsWith('=') ? { f: value } : value === null ? { v: null, f: null } : value) as never)
    },
    dress: (next) => {
      const target = unit(next) as unknown as UniverWorkbook & { sheets: Record<string, { columnData?: Record<string, { w?: number }> }> }
      next.sheets.forEach((wanted, i) => {
        const sheet = book.getSheetByName(wanted.name)
        if (sheet === null) return
        for (const range of wanted.bold ?? []) sheet.getRange(range).setFontWeight('bold')
        if (wanted.frozenRows !== undefined) sheet.setFrozenRows(wanted.frozenRows)
        for (const [col, { w }] of Object.entries(target.sheets[`sheet-${String(i + 1)}`]?.columnData ?? {})) if (w !== undefined) sheet.setColumnWidth(Number(col), w)
      })
    },
    setEditable: (value) => {
      if (value === canEdit) return
      canEdit = value
      // Charts need nothing here: a read-only workbook refuses moving them, and a per-chart lock sticks when the chart is still being inserted.
      book.setEditable(value)
    },
    setWorkbook: (next) => {
      arranging = true
      univerAPI.disposeUnit(book.getId())
      book = univerAPI.createWorkbook(unit(next))
      book.setEditable(canEdit)
      boxes.clear()
      arrange()
    },
    dispose: () => {
      arranging = true
      listener.dispose()
      onSelected.dispose()
      onMoved.dispose()
      onDeleted.dispose()
      watch.disconnect()
      // Univer unmounts its own React root: doing that inside React's commit raises "synchronously unmount a root while rendering".
      setTimeout(() => { univer.dispose(); root.remove() }, 0)
    },
  }
}
