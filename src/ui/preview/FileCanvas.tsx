'use client'

/**
 * A workspace spreadsheet file (.csv, .xlsx) opened in the sheet editor. The file is the only copy: it is read again
 * when it changes, and a person's edit is saved back into it.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { csrfToken, CSRF_HEADER } from '@/api/client'
import { fileVersion, writeSheetFile } from '@/chat/sheet-file'
import { diffWorkbook, parseWorkbook, stringifyWorkbook, type Workbook } from '@/chat/sheet'
import { fileUrl } from '@/preview/use-file-bytes'
import { useFileWatch } from '@/preview/use-file-watch'
import { PanelConversationContext } from '@/chat/panel-data'
import { WorkingVeil } from '@/ui/shared/WorkingVeil'
import { SheetEditor, type SheetSaveResult, type SheetStatus } from './SheetEditor'

const styles = stylex.create({
  root: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' },
  bar: { paddingInline: 12, paddingBlock: 6, flexShrink: 0 },
  body: { position: 'relative', flexGrow: 1, minBlockSize: 0, display: 'flex', flexDirection: 'column' },
})

/** Files that can fill the canvas beside a chat. */
export const opensInCanvas = (path: string): boolean => /\.(csv|xlsx|xls|docx|doc|pptx|ppt|md|markdown|pdf)$/iu.test(path)

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; json: string; locked: string | null; editable: boolean; truncated: boolean }

export function FileCanvas({ sessionId, path, reloadKey = 0 }: { sessionId: string; path: string; reloadKey?: number }) {
  const { isWorking } = useContext(PanelConversationContext)
  const [state, setState] = useState<State>({ status: 'loading' })
  const [changed, setChanged] = useState(0)
  const [saveStatus, setSaveStatus] = useState<SheetStatus | null>(null)
  const version = useRef<string | null>(null)
  const truncated = useRef(false)
  const baseline = useRef<Workbook | null>(null)

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { clearTimeout(timer.current) }, [])
  useFileWatch(sessionId, true, (paths) => {
    if (paths !== 'reset' && !paths.includes(path)) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setChanged((n) => n + 1), 500)
  })

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const url = `/api/agentry/agents/sessions/${encodeURIComponent(sessionId)}/sheet?${new URLSearchParams({ path }).toString()}`
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' })
        if (!res.ok) throw new Error(res.status === 404 ? 'File no longer exists.' : 'Could not open this file.')
        const data = await res.json() as { workbook: unknown; locked: string | null; version?: string; editable?: boolean }
        if (controller.signal.aborted) return
        if (data.version && data.version === version.current) return
        const wb = data.workbook as Workbook
        const json = stringifyWorkbook(wb)
        if (controller.signal.aborted) return
        version.current = data.version ?? null
        const isTruncated = data.editable === true && data.locked !== null
        truncated.current = isTruncated
        baseline.current = wb
        setState({ status: 'ok', json, locked: data.locked ?? null, editable: data.editable === true, truncated: isTruncated })
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : 'Could not open this file.' })
      }
    })()
    return () => controller.abort()
  }, [sessionId, path, reloadKey, changed, isWorking])

  const save = useCallback(async (json: string): Promise<SheetSaveResult> => {
    const parsed = parseWorkbook(json)
    if (!parsed.ok) return { ok: false, message: parsed.error }
    try {
      if (truncated.current) {
        const patch = baseline.current ? diffWorkbook(baseline.current, parsed.workbook) : null
        const res = await fetch(`/api/agentry/agents/sessions/${encodeURIComponent(sessionId)}/sheet?${new URLSearchParams({ path, base: version.current ?? '' }).toString()}`, {
          method: 'PUT',
          headers: { [CSRF_HEADER]: csrfToken(), 'content-type': 'application/json' },
          body: JSON.stringify(patch ? { patch } : { workbook: parsed.workbook }),
          credentials: 'same-origin',
        })
        if (res.status === 409) { setChanged((n) => n + 1); return { ok: false, message: 'The file changed while you were editing it.' } }
        if (!res.ok) return { ok: false, message: 'Could not save the file.' }
        const data = await res.json().catch(() => ({})) as { version?: string }
        if (data.version) version.current = data.version
        baseline.current = parsed.workbook
        return { ok: true }
      }
      const bytes = await writeSheetFile(path, parsed.workbook)
      const res = await fetch(`${fileUrl(sessionId, path)}?${new URLSearchParams({ base: version.current ?? '' }).toString()}`, {
        method: 'PUT',
        headers: { [CSRF_HEADER]: csrfToken(), 'content-type': 'application/octet-stream' },
        body: bytes,
        credentials: 'same-origin',
      })
      if (res.status === 409) {
        setChanged((n) => n + 1)
        return { ok: false, message: 'The file changed while you were editing it.' }
      }
      if (!res.ok) return { ok: false, message: 'Could not save the file.' }
      version.current = fileVersion(bytes)
      baseline.current = parsed.workbook
      return { ok: true }
    } catch {
      return { ok: false, message: 'Could not save the file.' }
    }
  }, [sessionId, path])

  if (state.status === 'loading') return <div {...stylex.props(styles.root)}><WorkingVeil kind="veil" phrases={['Opening the sheet…']} /></div>
  if (state.status === 'error') return <Banner status="error" title={state.message} endContent={<Button label="Retry" onClick={() => setChanged((n) => n + 1)} />} />
  const note = state.locked ?? (saveStatus === 'saving' ? 'Saving…' : /\.csv$/iu.test(path) ? 'CSV keeps values only' : null)
  return (
    <div {...stylex.props(styles.root)}>
      {note !== null && <HStack xstyle={styles.bar}><Text type="supporting" color="secondary">{note}</Text></HStack>}
      <div {...stylex.props(styles.body)}>
        <SheetEditor html={state.json} editable={state.editable && !isWorking} onSave={save} onStatus={setSaveStatus} />
      </div>
    </div>
  )
}
