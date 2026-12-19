'use client'

/**
 * Editable slides: Univer's slide editor in a frame of its own (`public/slides-editor/`, built from
 * `vendor/slides-editor`, because it needs an older Univer than docs and sheets). Saves itself like the document editor.
 */
import { Banner } from '@astryxdesign/core/Banner'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { deckOf } from '@/chat/slide-deck'
import { SAVE_DELAY_MS, type DocSaveResult } from './TiptapDocEditor'

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  stage: { position: 'relative', flexGrow: 1, minBlockSize: 0, overflow: 'hidden' },
  frame: { position: 'absolute', insetBlockStart: 0, insetInlineStart: 0, borderWidth: 0, transformOrigin: 'top left' },
  sized: (width: number, height: number, scale: number) => ({ width: `${String(width)}px`, height: `${String(height)}px`, transform: `scale(${String(scale)})` }),
})

/** The width the editor needs to show a whole slide beside its slide list; a narrower canvas scales it down. */
const EDITOR_WIDTH = 1530

type Status = 'saved' | 'saving' | 'unsaved' | 'failed'
const WORDS: Record<Status, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', failed: 'Not saved' }

export function DeckEditor({ html, onSave, onStatus, readRef }: {
  /** The deck as it is stored. */
  html: string
  onSave: (content: string) => Promise<DocSaveResult>
  onStatus?: (mark: string) => void
  readRef?: MutableRefObject<(() => string) | null>
}) {
  const stage = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [box, setBox] = useState({ width: EDITOR_WIDTH, height: 800 })
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<Status>('saved')
  const [failure, setFailure] = useState<string | null>(null)
  const last = useRef(html)
  const dirty = useRef(false)
  const saving = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const flush = useRef<() => Promise<void>>(async () => undefined)

  const load = (content: string) => frame.current?.contentWindow?.postMessage({ type: 'agentry:deck', deck: content }, window.location.origin)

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
      if (result.latest !== undefined) {
        dirty.current = false
        last.current = result.latest
        load(result.latest)
      }
      return
    }
    setFailure(null)
    if (dirty.current) {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush.current(), SAVE_DELAY_MS)
    } else setStatus('saved')
  }

  useEffect(() => {
    const onMessage = (event: MessageEvent<{ type?: string; deck?: string }>) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return
      if (event.data?.type === 'agentry:deck-ready') {
        setReady(true)
        load(last.current)
      } else if (event.data?.type === 'agentry:deck-failed') {
        setFailure('These slides could not be opened for editing.')
        setStatus('failed')
      } else if (event.data?.type === 'agentry:deck-change' && typeof event.data.deck === 'string' && deckOf(event.data.deck)) {
        last.current = event.data.deck
        dirty.current = true
        setStatus('unsaved')
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => void flush.current(), SAVE_DELAY_MS)
      }
    }
    window.addEventListener('message', onMessage)
    if (readRef) readRef.current = () => last.current
    // The frame may have said it was ready before this listened.
    frame.current?.contentWindow?.location.reload()
    return () => {
      window.removeEventListener('message', onMessage)
      if (readRef) readRef.current = null
      window.clearTimeout(timer.current)
      // Leaving with unsaved slides saves them.
      if (dirty.current && !saving.current) void onSaveRef.current(last.current)
    }
  }, [readRef])

  useEffect(() => {
    if (!ready || dirty.current || saving.current || html === last.current) return
    last.current = html
    load(html)
  }, [ready, html])

  useEffect(() => {
    const el = stage.current
    if (el === null || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setBox({ width: el.clientWidth, height: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const mark = WORDS[status]
  useEffect(() => { onStatus?.(mark) }, [onStatus, mark])
  useEffect(() => () => onStatus?.(''), [onStatus])

  const scale = Math.min(1, box.width / EDITOR_WIDTH) || 1
  return (
    <div {...stylex.props(styles.root)} data-testid="deck-editor">
      {status === 'failed' && failure !== null && <Banner status="error" title={failure} />}
      <div ref={stage} {...stylex.props(styles.stage)}>
        <iframe ref={frame} title="Slides" src="/slides-editor/index.html" {...stylex.props(styles.frame, styles.sized(box.width / scale, box.height / scale, scale))} />
      </div>
    </div>
  )
}
