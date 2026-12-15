/**
 * The only module that imports Univer (open-source presets, Apache-2.0; nothing from `@univerjs-pro`). `SheetEditor`
 * loads it with a dynamic `import()` in the browser, so no other page carries Univer's code or its stylesheet.
 */
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import SheetsCoreEnUS from '@univerjs/preset-sheets-core/locales/en-US'
import { CommandType, createUniver, LocaleType, mergeLocales } from '@univerjs/presets'
import '@univerjs/preset-sheets-core/lib/index.css'
import { columnLetters, fromUniver, toUniver, type CellValue, type ComputedValues, type UniverWorkbook, type Workbook } from '@/chat/sheet'

export interface SheetHandle {
  /** The workbook as it is now (formulas as text). */
  snapshot: () => Workbook
  /** Computed values of formula cells, by sheet name and cell. */
  values: () => ComputedValues
  setEditable: (editable: boolean) => void
  /** Replaces everything shown (a newer version arrived). */
  setWorkbook: (workbook: Workbook) => void
  dispose: () => void
}

const UNIT = 'workbook'

/** Univer's workbook data for a workbook, typed as ours (the two agree on the fields this code uses). */
const unit = (workbook: Workbook) => toUniver(workbook, UNIT) as never

/** Puts a spreadsheet in `container`. `onChange` is told after every edit (and after any change Univer makes to the data). */
export async function mountSheet(container: HTMLElement, workbook: Workbook, editable: boolean, onChange: () => void): Promise<SheetHandle> {
  // Univer gets its own element, so disposing one start (React's second mount in development) cannot wipe another's.
  const root = document.createElement('div')
  root.style.cssText = 'position:absolute;inset:0'
  container.appendChild(root)
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: mergeLocales(SheetsCoreEnUS) },
    presets: [UniverSheetsCorePreset({ container: root })],
  })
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
    setEditable: (value) => { canEdit = value; book.setEditable(value) },
    setWorkbook: (next) => {
      univerAPI.disposeUnit(book.getId())
      book = univerAPI.createWorkbook(unit(next))
      book.setEditable(canEdit)
    },
    dispose: () => {
      listener.dispose()
      univer.dispose()
      root.remove()
    },
  }
}
