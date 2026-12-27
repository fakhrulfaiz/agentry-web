'use client'

/**
 * The timing overview of a chat with subagents: a lane for each agent. Works like `Overview`: drag across it to focus the list
 * on that time, the wheel zooms around the pointer, a right click clears both. A click on a bar opens its record.
 */
import { Card } from '@astryxdesign/core/Card'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Lane } from '@/agents/branches'
import { BranchPicture } from '@/ui/shared/BranchPicture'
import { formatClock, formatSeconds } from './format'
import type { Interval } from './Overview'
import { useLanesAxis } from './use-lanes-axis'

const WIDE = '(min-width: 900px)'
/** A press that moves less than this is a click. */
const DRAG_PX = 6
/** The names beside the picture and the room at its ends; see `BranchPicture`. */
const NAMES = 148
const ENDS = { left: 8, right: 12 }

const styles = stylex.create({
  area: { position: 'relative', touchAction: 'pan-x pan-y', userSelect: 'none', maxBlockSize: '45vh', overflowY: 'auto' },
  selection: (left: number, width: number) => ({
    position: 'absolute', insetBlock: 0, insetInlineStart: left, inlineSize: width, pointerEvents: 'none', backgroundColor: colorVars['--color-overlay-hover'],
    borderInlineWidth: 1, borderInlineStyle: 'solid', borderInlineColor: colorVars['--color-accent'],
  }),
  card: { flexShrink: 0, paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-2'] },
})

export function LanesOverview({ lanes, spans, now, actual, isLive, interval, onIntervalChange, selectedId, onSelect }: {
  lanes: readonly Lane[]
  spans: readonly { start: number; end?: number }[]
  now: number
  actual: boolean
  isLive: boolean
  interval: Interval | null
  onIntervalChange(interval: Interval | null): void
  selectedId: string | null
  onSelect(id: string): void
}) {
  const isWide = useMediaQuery(WIDE)
  const axis = useLanesAxis(lanes, spans, now, actual)
  const area = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<Interval | null>(null)
  const [drag, setDrag] = useState<{ a: number; b: number; moved: boolean } | null>(null)
  const names = isWide ? NAMES : 0

  /** Where the pointer is on the whole axis, 0 to 1. */
  const shareAt = (clientX: number, window: Interval | null) => {
    const box = area.current?.getBoundingClientRect()
    const room = (box?.width ?? 0) - names - ENDS.left - ENDS.right
    if (box === undefined || room <= 0) return 0
    const share = Math.min(1, Math.max(0, (clientX - box.left - names - ENDS.left) / room))
    return window ? window.from + share * (window.to - window.from) : share
  }

  // React's wheel listener is passive: the page would scroll while the picture zooms.
  const shares = useRef(shareAt)
  shares.current = shareAt
  const canZoom = isWide && actual
  useEffect(() => {
    const el = area.current
    if (!el || !canZoom) return
    const onWheel = (event: globalThis.WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      setView((current) => {
        const window = current ?? { from: 0, to: 1 }
        const size = (window.to - window.from) * (event.deltaY > 0 ? 1.25 : 0.8)
        if (size >= 1) return null
        const at = shares.current(event.clientX, window)
        const from = Math.min(Math.max(at - ((at - window.from) / (window.to - window.from)) * size, 0), 1 - size)
        return { from, to: from + size }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { el.removeEventListener('wheel', onWheel) }
  }, [canZoom, axis === null])

  if (axis === null) return <Text type="supporting" data-testid="trajectory-overview">No timing data</Text>
  const window = view && actual ? view : null

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    // On a phone a drag scrolls.
    if (event.button !== 0 || !isWide || event.pointerType === 'touch') return
    setDrag({ a: event.clientX, b: event.clientX, moved: false })
  }
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!drag) return
    const moved = drag.moved || Math.abs(event.clientX - drag.a) > DRAG_PX
    // Only now: capturing at once would take the click from the bars.
    if (moved && !drag.moved) event.currentTarget.setPointerCapture?.(event.pointerId)
    setDrag({ ...drag, b: event.clientX, moved })
  }
  const onPointerUp = () => {
    if (drag?.moved) {
      const [from, to] = [Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)].map((px) => axis.scale.timeAt(shareAt(px, window)))
      if (to > from) onIntervalChange({ from, to })
    }
    setDrag(null)
  }

  const box = area.current?.getBoundingClientRect()
  let mark: { left: number; width: number } | null = null
  if (drag?.moved && box) mark = { left: Math.min(drag.a, drag.b) - box.left, width: Math.abs(drag.b - drag.a) }
  else if (interval && box && isWide) {
    const room = box.width - names - ENDS.left - ENDS.right
    const px = (time: number) => {
      const share = axis.scale.at(time)
      return names + ENDS.left + room * Math.min(1, Math.max(0, window ? (share - window.from) / (window.to - window.from) : share))
    }
    mark = { left: px(interval.from), width: Math.max(px(interval.to) - px(interval.from), 2) }
  }

  return (
    <VStack gap={1}>
      <Card padding={0} xstyle={styles.card}>
        <div
          ref={area}
          data-testid="trajectory-overview"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { setDrag(null) }}
          onContextMenu={(event) => { event.preventDefault(); setView(null); onIntervalChange(null) }}
          {...stylex.props(styles.area)}
        >
          <BranchPicture
            lanes={lanes}
            scale={axis.scale}
            marks={axis.marks}
            now={now}
            names={isWide ? 'side' : 'above'}
            label="Who did what, and when; drag to focus a time"
            isLive={isLive}
            view={window}
            selectedId={selectedId}
            onSelect={(bar) => { onSelect(bar.id) }}
          />
          {mark && <div aria-hidden {...stylex.props(styles.selection(mark.left, mark.width))} />}
        </div>
      </Card>
      {interval && <Text type="supporting" size="xsm" hasTabularNumbers>Focused {formatClock(interval.from)} – {formatSeconds(interval.to - interval.from)}</Text>}
    </VStack>
  )
}
