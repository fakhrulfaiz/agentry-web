'use client'

/**
 * A still-looking picture of an agent-written app: the app itself in the locked `AppFrame`, laid out at 1280x720 and
 * scaled to the box's width. It is inert (no clicks, no focus), and the frame is only made once scrolled into view.
 */
import * as stylex from '@stylexjs/stylex'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { AppKind } from '@/chat/mini-app'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { thumbGrid } from '@/chat/sheet'
import { AppFrame } from './AppFrame'

const WIDTH = 1280

const styles = stylex.create({
  box: { position: 'relative', inlineSize: '100%', aspectRatio: '16 / 9', overflow: 'hidden', pointerEvents: 'none' },
  stage: { position: 'absolute', top: 0, left: 0, inlineSize: 1280, blockSize: 720, transformOrigin: 'top left' },
  sheet: { inlineSize: '100%', blockSize: '100%', overflow: 'hidden', backgroundColor: colorVars['--color-background-card'] },
  table: { inlineSize: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 12, color: colorVars['--color-text-primary'] },
  cell: { blockSize: 25, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], paddingInline: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start', verticalAlign: 'middle' },
  bold: { fontWeight: 600, backgroundColor: colorVars['--color-background-muted'] },
  number: { textAlign: 'end', fontVariantNumeric: 'tabular-nums' },
  scale: (value: number) => ({ transform: `scale(${String(value)})` }),
})

/** A spreadsheet as a still table of its first rows and columns, sized to its text: Univer is not loaded on the list page. */
function SheetThumb({ html }: { html: string }) {
  const grid = thumbGrid(html)
  const total = grid === null ? 1 : grid.weights.reduce((a, b) => a + b, 0)
  return (
    <div inert aria-hidden {...stylex.props(styles.box)}>
      {grid !== null && (
        <div {...stylex.props(styles.sheet)}>
          <table {...stylex.props(styles.table)}>
            <colgroup>{grid.weights.map((w, i) => <col key={i} style={{ width: `${String((w / total) * 100)}%` }} />)}</colgroup>
            <tbody>
              {grid.rows.map((row, r) => (
                <tr key={r}>{row.map((cell, c) => <td key={c} {...stylex.props(styles.cell, cell.bold && styles.bold, cell.number && styles.number)}>{cell.text}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function AppThumb({ title, html, kind }: { title: string; html: string; kind: AppKind }) {
  return kind === 'sheet' ? <SheetThumb html={html} /> : <FrameThumb title={title} html={html} kind={kind} />
}

const FrameThumb = ({ title, html, kind }: { title: string; html: string; kind: AppKind }) => (
  <ScaledPicture><AppFrame title={title} html={html} kind={kind} fill /></ScaledPicture>
)

/** Anything laid out at 1280x720, shown small and still. Made only once scrolled into view. */
export function ScaledPicture({ children }: { children: ReactNode }) {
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
          {children}
        </div>
      )}
    </div>
  )
}
