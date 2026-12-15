'use client'

/**
 * A still-looking picture of an agent-written app: the app itself in the locked `AppFrame`, laid out at 1280x720 and
 * scaled to the box's width. It is inert (no clicks, no focus), and the frame is only made once scrolled into view.
 */
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { AppKind } from '@/chat/mini-app'
import { thumbRows } from '@/chat/sheet'
import { AppFrame } from './AppFrame'

const WIDTH = 1280

const styles = stylex.create({
  box: { position: 'relative', inlineSize: '100%', aspectRatio: '16 / 9', overflow: 'hidden', pointerEvents: 'none' },
  stage: { position: 'absolute', top: 0, left: 0, inlineSize: 1280, blockSize: 720, transformOrigin: 'top left' },
  table: { inlineSize: '100%', blockSize: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 12 },
  cell: { borderWidth: 1, borderStyle: 'solid', borderColor: 'color-mix(in srgb, currentColor 18%, transparent)', paddingBlock: 4, paddingInline: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  scale: (value: number) => ({ transform: `scale(${String(value)})` }),
})

/** A spreadsheet as a still table of its first rows: Univer is not loaded on the list page. */
function SheetThumb({ html }: { html: string }) {
  const rows = thumbRows(html)
  return (
    <div inert aria-hidden {...stylex.props(styles.box)}>
      {rows !== null && (
        <table {...stylex.props(styles.table)}>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>{row.map((text, c) => <td key={c} {...stylex.props(styles.cell)}>{text}</td>)}</tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function AppThumb({ title, html, kind }: { title: string; html: string; kind: AppKind }) {
  return kind === 'sheet' ? <SheetThumb html={html} /> : <FrameThumb title={title} html={html} kind={kind} />
}

function FrameThumb({ title, html, kind }: { title: string; html: string; kind: AppKind }) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    const node = box.current
    if (!node || seen) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [seen])

  useEffect(() => {
    const node = box.current
    if (!node) return
    const fit = () => setScale(node.clientWidth / WIDTH)
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} inert aria-hidden {...stylex.props(styles.box)}>
      {seen && (
        <div {...stylex.props(styles.stage, styles.scale(scale))}>
          <AppFrame title={title} html={html} kind={kind} fill />
        </div>
      )}
    </div>
  )
}
