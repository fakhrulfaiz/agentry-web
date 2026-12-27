'use client'

/**
 * Work that splits and comes together again: a lane per agent or step, bars for what it did, lines where it left and rejoined.
 * Takes lanes and a time scale (`src/agents/branches.ts`); knows nothing of chats, bots or workflows. Everything is placed in
 * percent, so it needs no measuring, and the lines are plain boxes, so they glide with the bars in every browser. Thinking is
 * a thin line, an action a block with its icon. While work goes on the running bar grows and a dot marks the moment; new lanes
 * draw themselves in. Still under reduced motion. Arrow keys go between bars.
 */
import { CheckCircleIcon, ExclamationCircleIcon, StopCircleIcon, XCircleIcon } from '@heroicons/react/16/solid'
import { Button } from '@astryxdesign/core/Button'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { dataVars } from '@astryxdesign/core/theme/dataTokens.stylex'
import { colorVars, durationVars, easeVars, fontWeightVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Lane, LaneBar, LaneStatus, Scale } from '@/agents/branches'
import { formatSeconds } from '@/ui/trajectory/format'
import { StepIcon } from './step-icon'

const STILL = '@media (prefers-reduced-motion: reduce)'
const HEAD = 24
const BAR = 24
/** Lanes shown before "Show more". */
export const LANES_SHOWN = 6

const appear = stylex.keyframes({ from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } })
const draw = stylex.keyframes({ from: { clipPath: 'inset(-2px -2px 100% -2px)' }, to: { clipPath: 'inset(-2px)' } })

const pulse = stylex.keyframes({ '0%': { boxShadow: '0 0 0 0 color-mix(in srgb, currentColor 45%, transparent)' }, '70%': { boxShadow: '0 0 0 6px transparent' }, '100%': { boxShadow: '0 0 0 0 transparent' } })

/** The lane's colour is the text colour of its box, so every part of it takes `currentColor`. */
const mix = (share: number) => `color-mix(in srgb, currentColor ${share}%, ${colorVars['--color-background-card']})`

const styles = stylex.create({
  root: { display: 'flex', minInlineSize: 0, containerType: 'inline-size' },
  names: { flexShrink: 0, inlineSize: 208, paddingInlineEnd: 12 },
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
  fork: { borderColor: mix(55), borderInlineStartWidth: 2, borderBlockEndWidth: 2, borderEndStartRadius: 9 },
  join: { borderColor: mix(55), borderInlineEndWidth: 2, borderBlockEndWidth: 2, borderEndEndRadius: 9 },
  // Under everything: the time it is there, whatever it does.
  life: { backgroundColor: mix(35), borderRadius: radiusVars['--radius-full'], pointerEvents: 'none' },
  // Lines go behind the bars and the words.
  front: { zIndex: 1 },
  head: { position: 'absolute', insetInlineEnd: -3, insetBlockStart: -3, inlineSize: 8, blockSize: 8, borderRadius: radiusVars['--radius-full'], backgroundColor: 'currentColor' },
  pulse: { animationName: { default: pulse, [STILL]: 'none' }, animationDuration: '1.6s', animationIterationCount: 'infinite', animationTimingFunction: 'ease-out' },
  bar: {
    boxSizing: 'border-box', margin: 0, paddingBlock: 0, paddingInline: 5, borderWidth: 0, borderRadius: radiusVars['--radius-inner'], display: 'flex', alignItems: 'center',
    containerType: 'inline-size', overflow: 'hidden', whiteSpace: 'nowrap', textAlign: 'start', fontFamily: 'inherit', fontSize: 12, lineHeight: 1, color: 'inherit', cursor: 'pointer',
    backgroundColor: { default: mix(38), ':hover': mix(52) },
    outlineColor: colorVars['--color-accent'], outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: 1,
  },
  // Thinking: the whole height can be clicked, a thin line of it is drawn.
  thin: { backgroundColor: { default: 'transparent', ':hover': mix(16) }, paddingInline: 0 },
  thinLine: { inlineSize: '100%', blockSize: 6, borderRadius: radiusVars['--radius-full'], backgroundColor: mix(50) },
  inside: { display: 'flex', alignItems: 'center', gap: 5, minInlineSize: 0, inlineSize: '100%', color: colorVars['--color-text-primary'] },
  // A bar shows what it has room for: the words, only the icon, or nothing. Its tooltip has it all.
  icon: { display: { default: 'inline-flex', '@container (max-width: 12px)': 'none' }, flexShrink: 0 },
  barText: { display: { default: 'block', '@container (max-width: 62px)': 'none' }, overflow: 'hidden', textOverflow: 'ellipsis' },
  picked: { boxShadow: `0 0 0 2px ${colorVars['--color-accent']}` },
  failed: { color: colorVars['--color-error'] },
  rowAbove: (top: number) => ({ position: 'absolute', insetInline: 8, insetBlockStart: top, blockSize: 20 }),
  rowSide: (top: number) => ({ position: 'absolute', insetInline: 0, insetBlockStart: top, blockSize: 36 }),
  row: { display: 'flex', alignItems: 'center', gap: 2, zIndex: 1, fontSize: 13, whiteSpace: 'nowrap', pointerEvents: 'none' },
  words: { display: 'flex', alignItems: 'baseline', gap: 6, minInlineSize: 0, paddingInlineStart: 6, color: colorVars['--color-text-primary'] },
  wordsSide: { flexDirection: 'column', alignItems: 'stretch', gap: 1 },
  halo: { backgroundColor: colorVars['--color-background-card'], paddingInlineEnd: 6 },
  name: { fontWeight: fontWeightVars['--font-weight-semibold'], overflow: 'hidden', textOverflow: 'ellipsis', flexShrink: 0, maxInlineSize: '100%' },
  note: { fontSize: 12, color: colorVars['--color-text-secondary'], overflow: 'hidden', textOverflow: 'ellipsis' },
  took: { marginInlineStart: 'auto', fontSize: 12, fontVariantNumeric: 'tabular-nums', color: colorVars['--color-text-secondary'] },
  state: { backgroundColor: colorVars['--color-background-card'], borderRadius: radiusVars['--radius-full'], flexShrink: 0, inlineSize: 16, blockSize: 16, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  dot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: radiusVars['--radius-full'], borderWidth: 0 },
  needs: { color: colorVars['--color-text-warning'] },
  bad: { color: colorVars['--color-text-error'] },
  lead: { color: dataVars['--color-data-categorical-blue'] },
  one: { color: dataVars['--color-data-categorical-teal'] },
  two: { color: dataVars['--color-data-categorical-orange'] },
  three: { color: dataVars['--color-data-categorical-purple'] },
  four: { color: dataVars['--color-data-categorical-pink'] },
  rest: { color: colorVars['--color-icon-secondary'] },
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

/** Its state as a mark in the lane's colour: a dot while it works, a check when it is done. */
function LaneState({ lane, index }: { lane: Lane; index: number }) {
  if (lane.status === 'failed') return <span {...stylex.props(styles.state, styles.bad)}><XCircleIcon aria-hidden width={16} height={16} /></span>
  if (lane.status === 'needs') return <span {...stylex.props(styles.state, styles.needs)}><ExclamationCircleIcon aria-hidden width={16} height={16} /></span>
  if (lane.status === 'stopped') return <span {...stylex.props(styles.state, styles.rest)}><StopCircleIcon aria-hidden width={16} height={16} /></span>
  return (
    <span {...stylex.props(styles.state, toneOf(index))}>
      {lane.status === 'done' ? <CheckCircleIcon aria-hidden width={16} height={16} /> : <span {...stylex.props(styles.dot, SOLIDS[Math.min(index, SOLIDS.length - 1)], styles.pulse)} />}
    </span>
  )
}

/** Who, and what it does now or what came out. */
function LaneRow({ lane, now, side }: { lane: Lane; now: number; side: boolean }) {
  const word = WORDS[lane.status]
  const first = lane.bars[0]
  const last = lane.bars.at(-1)
  const from = lane.startedAt ?? first?.start
  const to = lane.status === 'working' || lane.status === 'needs' ? now : (lane.endedAt ?? last?.end)
  const took = lane.parentId === undefined || from === undefined || to === undefined ? undefined : to - from
  return (
    <>
      <span {...stylex.props(styles.words, side ? styles.wordsSide : styles.halo)}>
        <span {...stylex.props(styles.name)}>{lane.name}</span>
        {(word !== undefined || lane.note !== undefined) && (
          <span title={lane.note} {...stylex.props(styles.note)}>
            {word !== undefined && <span {...stylex.props(lane.status === 'needs' ? styles.needs : styles.bad)}>{word}{lane.note === undefined ? '' : ' · '}</span>}
            {lane.note}
          </span>
        )}
      </span>
      {!side && took !== undefined && took >= 1 && <span {...stylex.props(styles.took, styles.halo)}>{formatSeconds(Math.round(took))}</span>}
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
  const laneSize = above ? 54 : 44
  const barTop = (i: number) => HEAD + i * laneSize + (above ? 22 : 8)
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
              {shown.map((lane, i) => <div key={lane.id} title={lane.name} {...stylex.props(styles.row, styles.rowSide(barTop(i) - 6))}><LaneState lane={lane} index={i} /><LaneRow lane={lane} now={now} side /></div>)}
            </div>
          </div>
        )}
        <div ref={scroller} {...stylex.props(styles.scroll)}>
          <div {...stylex.props(styles.plot(size, above ? 0 : Math.min(barCount * 22, 1400)), isLive && styles.plotMotion)} onKeyDown={onKeyDown}>
            {marks.map((mark) => {
              const share = x(mark.at)
              return share < 0 || share > 1 ? null : <div key={mark.at} aria-hidden {...stylex.props(styles.mark(at(share), size), styles.markLine, glide)}>{share < 0.95 && <span {...stylex.props(styles.markText)}>{mark.label}</span>}</div>
            })}
            {shown.map((lane, i) => {
              const first = lane.bars[0]
              const last = lane.bars.at(-1)
              // One that did nothing itself yet (it only gave work away) still has its name and line.
              const began = Math.min(lane.startedAt ?? Infinity, first?.start ?? lane.startedAt ?? lane.forkAt ?? scale.from)
              const isOver = lane.status !== 'working' && lane.status !== 'needs'
              const start = x(began)
              const end = x(isOver ? Math.max(lane.endedAt ?? -Infinity, last?.end ?? lane.endedAt ?? (lane.parentId === undefined ? scale.to : began)) : (last?.end ?? now))
              const forkAt = lane.forkAt === undefined ? 0 : Math.min(lane.forkAt, began)
              // At work between two steps: what it does now is not known yet, only that it goes on.
              const isBetween = lane.status === 'working' && (last === undefined || last.end !== undefined)
              const lifeTo = isBetween ? Math.max(end, x(now)) : end
              const parent = lane.parentId === undefined ? undefined : laneIndex.get(lane.parentId)
              const nudge = (i % 4) * 3
              const live = isLive && styles.drawn
              return (
                <div key={lane.id} data-lane={lane.id} data-status={lane.status} {...stylex.props(toneOf(i))}>
                  {parent !== undefined && lane.forkAt !== undefined && (
                    <div aria-hidden {...stylex.props(styles.box(`calc(${at(x(forkAt))} - ${8 - nudge}px)`, wide(start - x(forkAt), 9 - nudge), middle(parent), middle(i) - middle(parent)), styles.line, styles.fork, glide, live)} />
                  )}
                  {parent !== undefined && lane.joinAt !== undefined && (
                    <div aria-hidden {...stylex.props(styles.box(at(end), wide(x(lane.joinAt) - end, -nudge), middle(parent), middle(i) - middle(parent)), styles.line, styles.join, glide, live)} />
                  )}
                  {lifeTo > start && (
                    <div aria-hidden {...stylex.props(styles.box(at(start), wide(lifeTo - start), middle(i) - 1, 2), styles.life, glide, lane.status === 'working' && !view && styles.grow)}>
                      {/* Not in the second after a bar arrived: the line still moves there. */}
                      {isBetween && isLive && now - (last?.end ?? began) >= 1 && <span {...stylex.props(styles.head, styles.pulse)} />}
                    </div>
                  )}
                  {above && <div {...stylex.props(styles.row, styles.rowAbove(barTop(i) - 21), isLive && styles.arrive)}><LaneState lane={lane} index={i} /><LaneRow lane={lane} now={now} side={false} /></div>}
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
                          {...stylex.props(styles.box(at(from), wide(to - from, -2), barTop(i), BAR), styles.front, styles.bar, bar.kind === 'think' && !bar.failed && styles.thin, glide, running && !view && styles.grow, isLive && styles.arrive, bar.failed && styles.failed, picked && styles.picked)}
                        >
                          {bar.kind === 'think' && !bar.failed ? <span {...stylex.props(styles.thinLine)} /> : (
                            <span {...stylex.props(styles.inside)}>
                              <span {...stylex.props(styles.icon)}>{bar.failed ? <XCircleIcon aria-hidden width={14} height={14} /> : <StepIcon kind={bar.kind} />}</span>
                              <span {...stylex.props(styles.barText)}>{bar.label}</span>
                            </span>
                          )}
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
