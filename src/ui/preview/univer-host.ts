/**
 * The only module that imports Univer (open-source presets, Apache-2.0; nothing from `@univerjs-pro`). `SheetEditor`
 * loads it with a dynamic `import()` in the browser, so no other page carries Univer's code or its stylesheet.
 */
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import SheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US'
import { CommandType, createUniver, defaultTheme, LocaleType, mergeLocales } from '@univerjs/presets'
import '@univerjs/preset-sheets-core/lib/index.css'
import { isDarkNow } from '@/ui/shared/use-is-dark'
import { columnLetters, parseRef, rangeText, fromUniver, toUniver, type CellValue, type ComputedValues, type UniverWorkbook, type Workbook } from '@/chat/sheet'

export interface SheetHandle {
  /** The workbook as it is now (formulas as text). */
  snapshot: () => Workbook
  /** Computed values of formula cells, by sheet name and cell. */
  values: () => ComputedValues
  /** The active sheet and the selected range (cut to where there is data), or null when nothing is selected. */
  selection: () => { sheet: string; range: string } | null
  /** Selects a range on a sheet (for live playback). */
  select: (sheet: string, range: string) => void
  /** Writes values starting at a range/cell on a sheet (for live playback). */
  setValues: (sheet: string, range: string, values: (string | number | boolean | null)[][]) => void
  setEditable: (editable: boolean) => void
  /** Replaces everything shown (a newer version arrived). */
  setWorkbook: (workbook: Workbook) => void
  dispose: () => void
}

const UNIT = 'workbook'

/** Toolbar items a person editing a small table does not need: the single row keeps undo, formatting, colours, borders, merge, alignment and number format. */
const HIDDEN = ['sheet.menu.paste', 'sheet.command.paste', 'sheet.command.set-range-font-family', 'sheet.command.set-range-fontsize', 'sheet.command.set-range-font-increase', 'sheet.command.set-range-font-decrease', 'sheet.command.set-range-subscript', 'sheet.command.set-range-superscript', 'sheet.menu.paste-special']
const menu = Object.fromEntries(HIDDEN.map((id) => [id, { hidden: true }]))

/** The app's accent (Signal Blue) as Univer's primary scale. */
const theme = { ...defaultTheme, primary: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' } }

/** Width of a column of text at about 8 px a character, so a long label is not clipped (display only). */
const widthOf = (length: number): number => Math.min(260, Math.max(64, length * 8 + 16))

/** Univer's workbook data for a workbook, typed as ours. Columns of a sheet without widths are sized to their text; the font is the app's. */
function unit(workbook: Workbook): never {
  const data = toUniver(workbook, UNIT)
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
export async function mountSheet(container: HTMLElement, workbook: Workbook, editable: boolean, onChange: () => void): Promise<SheetHandle> {
  // Univer gets its own element, so disposing one start (React's second mount in development) cannot wipe another's.
  const root = document.createElement('div')
  root.style.cssText = 'position:absolute;inset:0'
  container.appendChild(root)
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: mergeLocales(SheetsCoreEnUS) },
    theme,
    darkMode: isDarkNow(),
    presets: [UniverSheetsCorePreset({ container: root, ribbonType: 'simple', header: true, toolbar: true, formulaBar: true, menu, footer: { sheetBar: true, statisticBar: false, menus: false, zoomSlider: false } })],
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
  return {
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
      try {
        const sheet = (book as any).getSheetByName?.(sheetName) ?? (book as any).getActiveSheet?.()
        if (!sheet) return
        ;(book as any).setActiveSheet?.(sheet)
        const r = sheet.getRange?.(range)
        if (r) {
          sheet.setActiveRange?.(r)
          // Some facade versions expose selection via range.activate()
          r.activate?.()
        }
      } catch {
        // Best-effort: live selection is visual only.
      }
    },
    setValues: (sheetName, range, values) => {
      try {
        const sheet = (book as any).getSheetByName?.(sheetName) ?? (book as any).getActiveSheet?.()
        if (!sheet) return
        ;(book as any).setActiveSheet?.(sheet)
        const r = sheet.getRange?.(range)
        if (r?.setValues) r.setValues(values)
        else if (r?.setValue && values.length === 1 && values[0]?.length === 1) r.setValue(values[0][0])
      } catch {
        // Best-effort: caller can fall back to final workbook JSON.
      }
    },
    setEditable: (value) => { canEdit = value; book.setEditable(value) },
    setWorkbook: (next) => {
      univerAPI.disposeUnit(book.getId())
      book = univerAPI.createWorkbook(unit(next))
      book.setEditable(canEdit)
    },
    dispose: () => {
      listener.dispose()
      watch.disconnect()
      // Univer unmounts its own React root: doing that inside React's commit raises "synchronously unmount a root while rendering".
      setTimeout(() => { univer.dispose(); root.remove() }, 0)
    },
  }
}
