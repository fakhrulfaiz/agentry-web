/**
 * Univer's document editor (open-source preset, Apache-2.0; nothing from `@univerjs-pro`). `UniverDocEditor` loads it
 * with a dynamic `import()` in the browser. It takes a document in any of its forms and gives back the stored one (JSON).
 */
import { UniverDocsCorePreset } from '@univerjs/preset-docs-core'
import DocsCoreEnUS from '@univerjs/preset-docs-core/locales/en-US'
import { CommandType, createUniver, defaultTheme, LocaleType, mergeLocales, UniverInstanceType } from '@univerjs/presets'
import '@univerjs/preset-docs-core/lib/index.css'
import { docHtml, univerDocOf } from '@/chat/doc'
import { htmlToUniverDoc, type UniverDocData } from '@/chat/doc-univer'
import { isDarkNow } from '@/ui/shared/use-is-dark'

export interface DocHandle {
  /** The document as it is now, as it is stored. */
  content: () => string
  /** Replaces everything shown (a newer version arrived). */
  setContent: (content: string) => void
  dispose: () => void
}

/** Toolbar items for what a document here does not hold yet (images, checklists, headers and footers). */
const HIDDEN = ['doc.command.insert-float-image', 'doc.menu.image', 'doc.menu.insert-image', 'doc.menu.check-list', 'doc.command.check-list', 'doc.operation.open-header-footer-panel', 'doc.command.open-header-footer-panel', 'doc.menu.header-footer', 'doc.operation.open-page-setting']
const menu = Object.fromEntries(HIDDEN.map((id) => [id, { hidden: true }]))

const theme = { ...defaultTheme, primary: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' } }

let units = 0

export function mountDoc(container: HTMLElement, content: string, onChange: () => void, onSelect: (text: string) => void = () => undefined): DocHandle {
  // Univer gets its own element, so disposing one start (React's second mount in development) cannot wipe another's.
  const root = document.createElement('div')
  root.style.cssText = 'position:absolute;inset:0'
  container.appendChild(root)
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: mergeLocales(DocsCoreEnUS) },
    theme,
    darkMode: isDarkNow(),
    presets: [UniverDocsCorePreset({ container: root, ribbonType: 'simple', header: true, toolbar: true, menu, footer: false } as never)],
  })
  const watch = new MutationObserver(() => univerAPI.toggleDarkMode(isDarkNow()))
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme-mode', 'data-theme'] })
  type Unit = { getSnapshot: () => UniverDocData; getUnitId: () => string }
  const open = (text: string): Unit => univer.createUnit(UniverInstanceType.UNIVER_DOC, {
    ...(univerDocOf(text) ?? htmlToUniverDoc(docHtml(text))),
    id: `doc-${String(++units)}`,
    documentStyle: { pageSize: { width: 794, height: 1123 }, marginTop: 56, marginBottom: 56, marginLeft: 67, marginRight: 67 },
  }) as unknown as Unit
  let unit = open(content)
  const listener = univerAPI.addEvent(univerAPI.Event.CommandExecuted, (event) => {
    if (event.type === CommandType.MUTATION) onChange()
    if (event.id !== 'doc.operation.set-selections') return
    const { unitId, ranges } = (event.params ?? {}) as { unitId?: string; ranges?: { startOffset: number; endOffset: number }[] }
    if (unitId !== unit.getUnitId()) return
    const text = unit.getSnapshot().body?.dataStream ?? ''
    onSelect((ranges ?? []).map((r) => text.slice(r.startOffset, r.endOffset)).join('\n'))
  })
  return {
    content: () => {
      const { body, tableSource } = unit.getSnapshot()
      return JSON.stringify({ body, tableSource: tableSource ?? {} })
    },
    setContent: (text) => {
      univerAPI.disposeUnit(unit.getUnitId())
      unit = open(text)
    },
    dispose: () => {
      listener.dispose()
      watch.disconnect()
      // Univer unmounts its own React root: doing that inside React's commit raises "synchronously unmount a root while rendering".
      setTimeout(() => { univer.dispose(); root.remove() })
    },
  }
}
