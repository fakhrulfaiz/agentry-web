'use client'

/**
 * Work that splits and comes together again: a lane per agent or step, bars for what it did, lines where it left and rejoined.
 * Takes lanes and a time scale (`src/agents/branches.ts`); knows nothing of chats, bots or workflows. Everything is placed in
 * percent, so it needs no measuring, and the lines are plain boxes, so they glide with the bars in every browser. While work
 * goes on the running bar grows; new lanes draw themselves in. Still under reduced motion. Arrow keys go between bars.
 */
import { Button } from '@astryxdesign/core/Button'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { dataVars } from '@astryxdesign/core/theme/dataTokens.stylex'
import { colorVars, durationVars, easeVars, fontWeightVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Lane, LaneBar, LaneStatus, Scale } from '@/agents/branches'
import { formatSeconds } from '@/ui/trajectory/format'

const STILL = '@media (prefers-reduced-motion: reduce)'
const HEAD = 24
const BAR = 24
/** Lanes shown before "Show more". */
export const LANES_SHOWN = 6

const appear = stylex.keyframes({ from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } })
const draw = stylex.keyframes({ from: { clipPath: 'inset(-2px -2px 100% -2px)' }, to: { clipPath: 'inset(-2px)' } })

const tone = (color: string) => ({
  borderColor: color,
  backgroundColor: `color-mix(in srgb, ${color} 18%, ${colorVars['--color-background-card']})`,
})

const styles = stylex.create({
  root: { display: 'flex', minInlineSize: 0, containerType: 'inline-size' },
  names: { flexShrink: 0, inlineSize: 148, paddingInlineEnd: 8 },
  scroll: { flexGrow: 1, minInlineSize: 0, overflowX: 'auto', overflowY: 'hidden', overscrollBehaviorX: 'contain', scrollbarWidth: 'thin' },
  plot: (blockSize: number, minInlineSize: number) => ({ position: 'relative', overflow: 'hidden', blockSize, minInlineSize }),
  plotMotion: { transitionProperty: 'block-size', transitionDuration: { default: durationVars['--duration-medium-min'], [STILL]: '0s' }, transitionTimingFunction: easeVars['--ease-move'] },
  mark: (left: string, blockSize: number) => ({ position: 'absolute', insetInlineStart: left, insetBlockStart: 0, blockSize }),
  markLine: { borderInlineStartWidth: 1, borderInlineStartStyle: 'dashed', borderInlineStartColor: colorVars['--color-border'] },
  markText: { position: 'absolute', insetBlockStart: 0, insetInlineStart: 4, fontSize: 11, lineHeight: 1.4, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: colorVars['--color-text-secondary'] },
  box: (left: string, width: string, top: number, blockSize: number) => ({ position: 'absolute', insetInlineStart: left, inlineSize: width, insetBlockStart: top, blockSize }),
  // Moves with the axis; a running bar grows for the whole second until the next tick.
  glide: { transitionProperty: 'inset-inline-start, inline-size', transitionDuration: { default: durationVars['--duration-medium-min'], [STILL]: '0s' }, transitionTimingFunction: easeVars['--ease-move'] },
  grow: { transitionDuration: { default: '1s', [STILL]: '0s' }, transitionTimingFunction: 'linear' },
  arrive: { animationName: { default: appear, [STILL]: 'none' }, animationDuration: durationVars['--duration-medium-min'], animationTimingFunction: easeVars['--ease-entrance'], animationFillMode: 'backwards' },
  drawn: { animationName: { default: draw, [STILL]: 'none' }, animationDuration: durationVars['--duration-medium-min'], animationTimingFunction: easeVars['--ease-entrance'] },
  line: { boxSizing: 'border-box', borderStyle: 'solid', borderWidth: 0, backgroundColor: 'transparent', pointerEvents: 'none' },
  fork: { borderInlineStartWidth: 2, borderBlockEndWidth: 2, borderEndStartRadius: 7 },
  join: { borderInlineEndWidth: 2, borderBlockEndWidth: 2, borderEndEndRadius: 7 },
  // A line has the lane's colour, not its fill.
  none: { backgroundColor: 'transparent' },
  trunk: { backgroundColor: 'transparent', borderBlockStartWidth: 2, borderBlockStartStyle: 'dashed', opacity: 0.6 },
  bar: {
    boxSizing: 'border-box', minInlineSize: 5, margin: 0, paddingBlock: 0, paddingInline: 6, borderWidth: 1, borderStyle: 'solid', borderRadius: radiusVars['--radius-inner'],
    containerType: 'inline-size', overflow: 'hidden', whiteSpace: 'nowrap', textAlign: 'start', fontFamily: 'inherit', fontSize: 12, lineHeight: 1, color: colorVars['--color-text-primary'], cursor: 'pointer',
    outlineColor: colorVars['--color-accent'], outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: 1,
  },
  // A bar without room for a few letters shows none; its tooltip has the words.
  barText: { display: { default: 'block', '@container (max-width: 44px)': 'none' }, overflow: 'hidden', textOverflow: 'ellipsis' },
  picked: { boxShadow: `0 0 0 2px ${colorVars['--color-accent']}` },
  running: { borderInlineEndWidth: 4 },
  failed: { ...tone(colorVars['--color-error']), color: colorVars['--color-text-error'] },
  name: { display: 'flex', alignItems: 'center', gap: 6, minInlineSize: 0, fontSize: 12, fontWeight: fontWeightVars['--font-weight-semibold'], whiteSpace: 'nowrap', color: colorVars['--color-text-primary'], pointerEvents: 'none' },
  nameAbove: (left: string, top: number) => ({ position: 'absolute', insetInlineStart: left, insetBlockStart: top, blockSize: 18 }),
  nameSide: (top: number) => ({ position: 'absolute', insetBlockStart: top, insetInline: 0, blockSize: BAR }),
  nameText: { overflow: 'hidden', textOverflow: 'ellipsis' },
  halo: { backgroundColor: colorVars['--color-background-card'], paddingInlineEnd: 4, borderRadius: radiusVars['--radius-inner'] },
  dot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: radiusVars['--radius-full'], borderWidth: 0 },
  needs: { flexShrink: 0, color: colorVars['--color-text-warning'] },
  bad: { flexShrink: 0, color: colorVars['--color-text-error'] },
  lead: tone(dataVars['--color-data-categorical-blue']),
  one: tone(dataVars['--color-data-categorical-teal']),
  two: tone(dataVars['--color-data-categorical-orange']),
  three: tone(dataVars['--color-data-categorical-purple']),
  four: tone(dataVars['--color-data-categorical-pink']),
  rest: tone(colorVars['--color-icon-secondary']),
  solid0: { backgroundColor: dataVars['--color-data-categorical-blue'] },
  solid1: { backgroundColor: dataVars['--color-data-categorical-teal'] },
  solid2: { backgroundColor: dataVars['--color-data-categorical-orange'] },
  solid3: { backgroundColor: dataVars['--color-data-categorical-purple'] },
  solid4: { backgroundColor: dataVars['--color-data-categorical-pink'] },
  solid5: { backgroundColor: colorVars['--color-icon-secondary'] },
})

/** In this order they stay apart for colour-blind people too, light and dark. */
const TONES = [styles.lead, styles.one, styles.two, styles.three, styles.four, styles.rest]
const SOLIDS = [styles.solid0, styles.solid1, styles.solid2, styles.solid3, styles.solid4, styles.solid5]
const toneOf = (index: number) => TONES[Math.min(index, TONES.length - 1)]

/** The dot of lane `index`, in its colour. */
export function LaneDot({ index }: { index: number }) {
  return <span aria-hidden {...stylex.props(styles.dot, SOLIDS[Math.min(index, SOLIDS.length - 1)])} />
}

const WORDS: Partial<Record<LaneStatus, string>> = { needs: 'Needs you', failed: 'Failed', stopped: 'Stopped' }

function LaneName({ lane, index }: { lane: Lane; index: number }) {
  const word = WORDS[lane.status]
  return (
    <>
      <LaneDot index={index} />
      <span {...stylex.props(styles.nameText)}>{lane.name}</span>
      {word !== undefined && <span {...stylex.props(lane.status === 'needs' ? styles.needs : styles.bad)}>{word}</span>}
    </>
  )
}

export interface PictureMark { at: number; label: string }

export function BranchPicture({ lanes, scale, now, marks = [], names, label, isLive = false, view, selectedId, selectedLane, onSelect }: {
  lanes: readonly Lane[]
  scale: Scale
  /** Unix seconds; where running bars end. */
  now: number
  marks?: readonly PictureMark[]
  /** Above the bars where room is scarce, beside them on a wide page. */
  names: 'above' | 'side'
  /** What a screen reader calls it. */
  label: string
  isLive?: boolean
  /** The part of the axis to show, 0 to 1 (zoomed in); absent: all of it. */
  view?: { from: number; to: number } | null
  /** A step's id: the bar that holds it is marked. */
  selectedId?: string | null
  /** The lane whose details are open. */
  selectedLane?: string | null
  onSelect(bar: LaneBar, lane: Lane): void
}) {
  const [isAll, setIsAll] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  const shown = isAll ? lanes : lanes.slice(0, LANES_SHOWN)
  const above = names === 'above'
  const laneSize = above ? 46 : 34
  const barTop = (i: number) => HEAD + i * laneSize + (above ? 19 : 4)
  const middle = (i: number) => barTop(i) + BAR / 2
  const size = HEAD + shown.length * laneSize + 4
  const x = (time: number) => (view ? (scale.at(time) - view.from) / Math.max(view.to - view.from, 1e-6) : scale.at(time))
  // The picture keeps a little room at both ends for the lines that turn there.
  const at = (share: number) => `calc(8px + (100% - 20px) * ${share.toFixed(5)})`
  const wide = (share: number, extra = 0) => `max(5px, calc((100% - 20px) * ${share.toFixed(5)} + ${extra}px))`
  const glide = view ? null : styles.glide
  const barCount = Math.max(...shown.map((lane) => lane.bars.length), 0)
  const laneIndex = new Map(shown.map((lane, i) => [lane.id, i]))
  const firstBar = shown.find((lane) => lane.bars.length > 0)?.bars[0].id
  const tabId = shown.some((lane) => lane.bars.some((bar) => bar.id === focusId)) ? focusId : firstBar

  // On a small screen the newest work is at the end.
  useEffect(() => {
    const el = scroller.current
    if (isLive && el) el.scrollLeft = el.scrollWidth
  }, [isLive, barCount])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key]
    if (step === undefined) return
    const laneAt = shown.findIndex((lane) => lane.bars.some((bar) => bar.id === tabId))
    const current = shown[laneAt]?.bars.findIndex((bar) => bar.id === tabId) ?? -1
    if (laneAt < 0 || current < 0) return
    event.preventDefault()
    let target: LaneBar | undefined
    if (step[0] === 0) target = shown[laneAt].bars[current + step[1]]
    else {
      const start = shown[laneAt].bars[current].start
      for (let i = laneAt + step[0]; i >= 0 && i < shown.length && target === undefined; i += step[0]) {
        target = [...shown[i].bars].sort((a, b) => Math.abs(a.start - start) - Math.abs(b.start - start))[0]
      }
    }
    if (target === undefined) return
    setFocusId(target.id)
    event.currentTarget.querySelector<HTMLElement>(`[data-bar="${CSS.escape(target.id)}"]`)?.focus()
  }

  return (
    <div role="group" aria-label={label} data-testid="branch-picture">
      <div {...stylex.props(styles.root)}>
        {!above && (
          <div {...stylex.props(styles.names)}>
            <div {...stylex.props(styles.plot(size, 0))}>
              {shown.map((lane, i) => <div key={lane.id} title={lane.name} {...stylex.props(styles.name, styles.nameSide(barTop(i)))}><LaneName lane={lane} index={i} /></div>)}
            </div>
          </div>
        )}
        <div ref={scroller} {...stylex.props(styles.scroll)}>
          <div {...stylex.props(styles.plot(size, Math.min(barCount * 34, 1400)), isLive && styles.plotMotion)} onKeyDown={onKeyDown}>
            {marks.map((mark) => {
              const share = x(mark.at)
              return share < 0 || share > 1 ? null : <div key={mark.at} aria-hidden {...stylex.props(styles.mark(at(share), size), styles.markLine, glide)}>{share < 0.95 && <span {...stylex.props(styles.markText)}>{mark.label}</span>}</div>
            })}
            {shown.map((lane, i) => {
              const first = lane.bars[0]
              const last = lane.bars.at(-1)
              // One that did nothing itself yet (it only gave work away) still has its name and line.
              const start = first === undefined ? x(lane.forkAt ?? scale.from) : x(first.start)
              const end = last === undefined ? x(lane.parentId === undefined ? scale.to : lane.forkAt ?? now) : x(last.end ?? now)
              const forkAt = lane.forkAt === undefined ? 0 : Math.min(lane.forkAt, first?.start ?? lane.forkAt)
              // At work between two steps: what it does now is not known yet, only that it goes on.
              const isBetween = lane.status === 'working' && last?.end !== undefined
              const lineFrom = lane.parentId === undefined ? start : end
              const lineTo = isBetween ? Math.max(end, x(now)) : end
              const parent = lane.parentId === undefined ? undefined : laneIndex.get(lane.parentId)
              const nudge = (i % 4) * 3
              const live = isLive && styles.drawn
              return (
                <div key={lane.id} data-lane={lane.id} data-status={lane.status}>
                  {lineTo > lineFrom && <div aria-hidden {...stylex.props(styles.box(at(lineFrom), wide(lineTo - lineFrom), middle(i), 0), styles.line, toneOf(i), styles.trunk, glide, isBetween && !view && styles.grow)} />}
                  {parent !== undefined && lane.forkAt !== undefined && (
                    <div aria-hidden {...stylex.props(styles.box(`calc(${at(x(forkAt))} - ${8 - nudge}px)`, wide(start - x(forkAt), 9 - nudge), middle(parent), middle(i) - middle(parent)), styles.line, toneOf(i), styles.fork, styles.none, glide, live)} />
                  )}
                  {parent !== undefined && lane.joinAt !== undefined && (
                    <div aria-hidden {...stylex.props(styles.box(at(end), wide(x(lane.joinAt) - end, -nudge), middle(parent), middle(i) - middle(parent)), styles.line, toneOf(i), styles.join, styles.none, glide, live)} />
                  )}
                  {above && <div {...stylex.props(styles.name, styles.nameAbove(`calc(${at(Math.min(Math.max(start, 0), 0.6))} + ${parent === undefined ? 0 : 6}px)`, barTop(i) - 19), glide, isLive && styles.arrive)}><span {...stylex.props(styles.name, styles.halo)}><LaneName lane={lane} index={i} /></span></div>}
                  {lane.bars.map((bar) => {
                    const from = x(bar.start)
                    const to = x(bar.end ?? now)
                    if (to < 0 || from > 1) return null
                    const running = bar.end === undefined
                    const took = formatSeconds((bar.end ?? now) - bar.start)
                    const words = `${bar.label}, ${running ? `running for ${took}` : took}${bar.failed ? ', failed' : ''}`
                    const picked = selectedLane === lane.id || (selectedId != null && bar.ids.includes(selectedId))
                    return (
                      <Tooltip key={bar.id} delay={300} content={`${lane.name}: ${words}`}>
                        <button
                          type="button"
                          aria-label={`${lane.name}: ${words}`}
                          aria-pressed={selectedId === undefined && selectedLane === undefined ? undefined : picked}
                          data-bar={bar.id}
                          tabIndex={bar.id === tabId ? 0 : -1}
                          onFocus={() => { setFocusId(bar.id) }}
                          onClick={() => { onSelect(bar, lane) }}
                          {...stylex.props(styles.box(at(from), wide(to - from, -2), barTop(i), BAR), styles.bar, toneOf(i), glide, running && !view && styles.grow, running && styles.running, isLive && styles.arrive, bar.failed && styles.failed, picked && styles.picked)}
                        >
                          <span {...stylex.props(styles.barText)}>{bar.failed ? '✕ ' : ''}{bar.label}</span>
                        </button>
                      </Tooltip>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {lanes.length > LANES_SHOWN && <Button label={isAll ? 'Show fewer' : `Show ${lanes.length - LANES_SHOWN} more`} variant="ghost" size="sm" onClick={() => { setIsAll(!isAll) }} />}
    </div>
  )
}
