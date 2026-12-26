'use client'

/**
 * Things that lead to other things, as columns joined by lines (bots, their chats, the files they made). Rows have one height,
 * so the lines need no measuring; what something leads to is centred on it. Pointing at one item keeps its line of items clear
 * and dims the rest. Sideways scroll on a small screen.
 */
import { Text } from '@astryxdesign/core/Text'
import { colorVars, durationVars, easeVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { liftStyles } from './lift'

export type LinkTone = 'quiet' | 'working' | 'needs' | 'failed'

export interface LinkedItem {
  id: string
  /** What a screen reader reads. */
  label: string
  content: ReactNode
  tone?: LinkTone
  href?: string
  children?: LinkedItem[]
}

const ROW = 64
const GAP = 12
const LINK = 56

export interface Placed { item: LinkedItem; column: number; /** In rows; can be a half. */ row: number; parent?: string; /** Itself, what led to it and what it leads to. */ family: string[] }

/** Where every item goes: its children take rows after each other, and it sits in the middle of them. */
export function placeItems(roots: readonly LinkedItem[]): { placed: Placed[]; rows: number } {
  const placed: Placed[] = []
  const below = (item: LinkedItem): string[] => [item.id, ...(item.children ?? []).flatMap(below)]
  const put = (item: LinkedItem, column: number, from: number, above: string[]): number => {
    let next = from
    for (const child of item.children ?? []) next += put(child, column + 1, next, [...above, item.id])
    const rows = Math.max(next - from, 1)
    placed.push({ item, column, row: from + (rows - 1) / 2, ...(above.length === 0 ? {} : { parent: above[above.length - 1] }), family: [...above, ...below(item)] })
    return rows
  }
  let rows = 0
  for (const root of roots) rows += put(root, 0, rows, [])
  return { placed, rows }
}

const STILL = '@media (prefers-reduced-motion: reduce)'
const styles = stylex.create({
  scroll: { overflowX: 'auto', overscrollBehaviorX: 'contain', scrollbarWidth: 'thin', paddingBlockEnd: 8 },
  board: (columns: number, blockSize: number) => ({ position: 'relative', blockSize, minInlineSize: columns * 200 + (columns - 1) * LINK }),
  heads: (columns: number) => ({ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: LINK, minInlineSize: columns * 200 + (columns - 1) * LINK, paddingBlockEnd: 8 }),
  place: (left: string, width: string, top: number) => ({ position: 'absolute', insetInlineStart: left, inlineSize: width, insetBlockStart: top, blockSize: ROW }),
  moves: { transitionProperty: 'inset-block-start, opacity, transform, box-shadow, border-color', transitionDuration: { default: durationVars['--duration-medium-min'], [STILL]: '0s' }, transitionTimingFunction: easeVars['--ease-move'] },
  item: {
    boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10, paddingInline: 12, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'], color: 'inherit', textDecoration: 'none', overflow: 'hidden',
    outlineColor: colorVars['--color-accent'], outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: 2,
  },
  dim: { opacity: 0.35 },
  working: { borderColor: colorVars['--color-accent'] },
  needs: { borderColor: colorVars['--color-warning'] },
  failed: { borderColor: colorVars['--color-error'] },
  lines: (left: string, blockSize: number) => ({ position: 'absolute', insetInlineStart: left, insetBlockStart: 0, inlineSize: LINK, blockSize, overflow: 'visible', pointerEvents: 'none' }),
  line: { fill: 'none', strokeWidth: 1.5, stroke: colorVars['--color-border-emphasized'], transitionProperty: 'opacity', transitionDuration: durationVars['--duration-fast'] },
  lineWorking: { stroke: colorVars['--color-accent'] },
  lineNeeds: { stroke: colorVars['--color-warning'] },
  lineFailed: { stroke: colorVars['--color-error'] },
})
const TONE = { quiet: null, working: styles.working, needs: styles.needs, failed: styles.failed }
const LINE = { quiet: null, working: styles.lineWorking, needs: styles.lineNeeds, failed: styles.lineFailed }

export function LinkedColumns({ titles, roots, label }: { titles: readonly string[]; roots: readonly LinkedItem[]; label: string }) {
  const [pointed, setPointed] = useState<string | null>(null)
  const { placed, rows } = placeItems(roots)
  const byId = new Map(placed.map((one) => [one.item.id, one]))
  const family = pointed === null ? null : new Set(byId.get(pointed)?.family)
  const columns = titles.length
  const width = `calc((100% - ${(columns - 1) * LINK}px) / ${columns})`
  const left = (column: number) => `calc((100% - ${(columns - 1) * LINK}px) / ${columns} * ${column} + ${column * LINK}px)`
  const middle = (row: number) => row * (ROW + GAP) + ROW / 2
  const size = rows * (ROW + GAP) - GAP
  return (
    <div {...stylex.props(styles.scroll)}>
      <div {...stylex.props(styles.heads(columns))}>{titles.map((title) => <Text key={title} type="supporting" weight="semibold" color="secondary">{title}</Text>)}</div>
      <div role="group" aria-label={label} data-testid="linked-columns" {...stylex.props(styles.board(columns, size))}>
        {titles.slice(1).map((title, i) => (
          <svg key={title} aria-hidden {...stylex.props(styles.lines(`calc(${left(i + 1)} - ${LINK}px)`, size))}>
            {placed.filter((one) => one.column === i + 1 && one.parent !== undefined).map((one) => {
              const from = middle(byId.get(one.parent!)!.row)
              const to = middle(one.row)
              return <path key={one.item.id} d={`M0 ${from} C${LINK / 2} ${from} ${LINK / 2} ${to} ${LINK} ${to}`} {...stylex.props(styles.line, LINE[one.item.tone ?? 'quiet'], family !== null && !family.has(one.item.id) && styles.dim)} />
            })}
          </svg>
        ))}
        {[...placed].sort((a, b) => a.row - b.row || a.column - b.column).map(({ item, column, row }) => {
          const look = stylex.props(styles.place(left(column), width, row * (ROW + GAP)), styles.item, item.href !== undefined && liftStyles.card, styles.moves, TONE[item.tone ?? 'quiet'], family !== null && !family.has(item.id) && styles.dim)
          const point = { onPointerEnter: () => { setPointed(item.id) }, onPointerLeave: () => { setPointed(null) }, onFocus: () => { setPointed(item.id) }, onBlur: () => { setPointed(null) } }
          return item.href === undefined
            ? <div key={item.id} {...point} {...look}>{item.content}</div>
            : <Link key={item.id} href={item.href} aria-label={item.label} {...point} {...look}>{item.content}</Link>
        })}
      </div>
    </div>
  )
}
