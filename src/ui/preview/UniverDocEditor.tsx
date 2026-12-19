'use client'

/** A document in Univer's editor, saving itself like `TiptapDocEditor`: about a second and a half after the last key. */
import { Banner } from '@astryxdesign/core/Banner'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { clearCanvasSelection, setCanvasSelection, textSelection } from '@/chat/canvas-selection'
import { SAVE_DELAY_MS, type DocSaveResult } from './TiptapDocEditor'
import type { DocHandle } from './univer-doc-host'

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  page: { position: 'relative', flexGrow: 1, minBlockSize: 0 },
})

type Status = 'saved' | 'saving' | 'unsaved' | 'failed'
const WORDS: Record<Status, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', failed: 'Not saved' }
/** How long after a change the editor is read: typing raises many commands. */
const SETTLE_MS = 300

export function UniverDocEditor({ html, onSave, onStatus, readRef, onUnavailable }: {
  html: string
  onSave: (html: string) => Promise<DocSaveResult>
  onStatus?: (mark: string) => void
  readRef?: MutableRefObject<(() => string) | null>
  /** The editor could not load: the caller shows another one. */
  onUnavailable: () => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const handle = useRef<DocHandle | null>(null)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<Status>('saved')
  const [failure, setFailure] = useState<string | null>(null)
  const dirty = useRef(false)
  const saving = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)
  const settleTimer = useRef<number | undefined>(undefined)
  /** The text as the editor writes it when nothing has been changed, and the text to save. */
  const baseline = useRef('')
  const last = useRef(html)
  /** The last `html` taken from outside, so our own saved text coming back does not reload the page. */
  const taken = useRef(html)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const unavailable = useRef(onUnavailable)
  unavailable.current = onUnavailable
  const flush = useRef<() => Promise<void>>(async () => undefined)

  const settle = () => {
    const h = handle.current
    if (h === null) return
    const now = h.content()
    if (now === baseline.current) return
    baseline.current = last.current = now
    dirty.current = true
    setStatus('unsaved')
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void flush.current(), SAVE_DELAY_MS)
  }

  flush.current = async () => {
    if (saving.current || !dirty.current) return
    saving.current = true
    dirty.current = false
    setStatus('saving')
    const result = await onSaveRef.current(last.current)
    saving.current = false
    if (!result.ok) {
      setStatus('failed')
      setFailure(result.message)
      if (result.latest !== undefined && handle.current) {
        dirty.current = false
        handle.current.setContent(result.latest)
        baseline.current = last.current = handle.current.content()
      }
      return
    }
    setFailure(null)
    if (dirty.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => void flush.current(), SAVE_DELAY_MS)
    } else setStatus('saved')
  }

  useEffect(() => {
    const el = container.current
    if (el === null) return
    let gone = false
    let mounted: DocHandle | null = null
    import('./univer-doc-host').then(({ mountDoc }) => {
      if (gone) return
      mounted = mountDoc(el, taken.current, () => {
        window.clearTimeout(settleTimer.current)
        settleTimer.current = window.setTimeout(settle, SETTLE_MS)
      }, (text) => { if (!gone) setCanvasSelection(textSelection(text)) })
      handle.current = mounted
      baseline.current = mounted.content()
      if (readRef) readRef.current = () => handle.current?.content() ?? last.current
      setReady(true)
    }).catch(() => { if (!gone) unavailable.current() })
    return () => {
      gone = true
      clearCanvasSelection()
      window.clearTimeout(saveTimer.current)
      window.clearTimeout(settleTimer.current)
      if (mounted !== null) {
        // Leaving with unsaved text saves it.
        settle()
        window.clearTimeout(saveTimer.current)
        if (dirty.current && !saving.current) void onSaveRef.current(last.current)
        if (readRef) readRef.current = null
        handle.current = null
        mounted.dispose()
      }
    }
    // Started once for this mount; later text comes through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const h = handle.current
    if (!ready || h === null || html === taken.current || dirty.current || saving.current) return
    taken.current = html
    if (html === last.current || html === h.content()) return
    h.setContent(html)
    baseline.current = last.current = h.content()
  }, [ready, html])

  const mark = WORDS[status]
  useEffect(() => { onStatus?.(mark) }, [onStatus, mark])
  useEffect(() => () => onStatus?.(''), [onStatus])

  return (
    <div {...stylex.props(styles.root)} data-testid="univer-doc-editor">
      {status === 'failed' && failure !== null && <Banner status="error" title={failure} />}
      <div ref={container} {...stylex.props(styles.page)} aria-label="Document" />
    </div>
  )
}
