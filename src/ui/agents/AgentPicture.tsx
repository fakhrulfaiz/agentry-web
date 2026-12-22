'use client'

/**
 * An agent's graph or crew (`src/agents/picture.ts` places it) or what an agent is made of (`map-picture.ts`): lines in one SVG, nodes as real buttons over it, so
 * text is cut, focused and read like any other. It fits the width, zooms with the buttons or Ctrl and the wheel, and scrolls.
 * `states` marks nodes by path for a run (nothing passes it yet).
 */
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { colorVars, fontWeightVars, radiusVars, textSizeVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowsPointingInIcon, CheckIcon, ClipboardDocumentListIcon, CodeBracketIcon, CpuChipIcon, CubeIcon, ExclamationTriangleIcon, LinkIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, PauseIcon, PlayIcon, QuestionMarkCircleIcon, RectangleGroupIcon, StopIcon, UserIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Picture, PictureNode } from '@/agents/picture'

export type NodeState = 'running' | 'done' | 'failed' | 'waiting' | 'stopped'

const ICONS = { function: CodeBracketIcon, tools: WrenchScrewdriverIcon, graph: RectangleGroupIcon, chain: LinkIcon, step: CubeIcon, member: UserIcon, task: ClipboardDocumentListIcon, brain: CpuChipIcon, part: CubeIcon } as const
export const KIND_WORDS = { start: 'Start', end: 'End', function: 'Function', tools: 'Tools', graph: 'Graph', chain: 'Chain', step: 'Step', member: 'Member', task: 'Task', brain: 'Brain', part: '' } as const
const THEN_WORDS: Partial<Record<PictureNode['kind'], string>> = { member: 'Tasks', brain: 'Uses' }
const STATE_ICONS = { running: PlayIcon, done: CheckIcon, failed: ExclamationTriangleIcon, waiting: PauseIcon, stopped: StopIcon } as const
const STATE_WORDS = { running: 'running', done: 'done', failed: 'failed', waiting: 'waiting', stopped: 'stopped' } as const

/** Smaller than this the names cannot be read: it scrolls instead. */
const SMALLEST_FIT = 0.7
/** A little too tall shrinks to be seen whole, down to this; taller scrolls. */
const SMALLEST_WHOLE = 0.85
const ZOOM = [0.3, 2] as const
/** Kept free under the picture for the zoom buttons. */
const TOOLS_ROOM = 52

const FAST = { default: '150ms', '@media (prefers-reduced-motion: reduce)': '0s' } as const

const styles = stylex.create({
  frame: { position: 'relative', display: 'flex', minBlockSize: 0, minInlineSize: 0, flexGrow: 1, backgroundColor: colorVars['--color-background-surface'] },
  scroll: { flexGrow: 1, minInlineSize: 0, overflow: 'auto', display: 'flex', overscrollBehavior: 'contain', paddingBlockEnd: TOOLS_ROOM },
  scrollWhole: { paddingBlockEnd: 0 },
  sheet: (width: number, height: number) => ({ position: 'relative', flexShrink: 0, margin: 'auto', inlineSize: width, blockSize: height }),
  scaled: (scale: number, width: number, height: number) => ({ position: 'absolute', insetBlockStart: 0, insetInlineStart: 0, inlineSize: width, blockSize: height, transform: `scale(${String(scale)})`, transformOrigin: '0 0' }),
  svg: { position: 'absolute', inset: 0, display: 'block', pointerEvents: 'none', overflow: 'visible' },
  line: { fill: 'none', stroke: colorVars['--color-icon-secondary'], strokeWidth: 1.5, strokeOpacity: 0.7 },
  maybe: { strokeDasharray: '5 4' },
  link: { strokeOpacity: 0.35 },
  near: { stroke: colorVars['--color-accent'], strokeOpacity: 1 },
  tip: { fill: colorVars['--color-icon-secondary'] },
  tipNear: { fill: colorVars['--color-accent'] },
  label: { fill: colorVars['--color-text-secondary'], fontSize: 12, textAnchor: 'middle', stroke: colorVars['--color-background-surface'], strokeWidth: 5, strokeLinejoin: 'round', paintOrder: 'stroke' },
  place: (x: number, y: number, w: number, h: number) => ({ position: 'absolute', insetBlockStart: y, left: x, inlineSize: w, blockSize: h }),
  end: { display: 'grid', placeItems: 'center', borderRadius: 999, backgroundColor: colorVars['--color-background-muted'], borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], fontSize: textSizeVars['--font-size-sm'], color: colorVars['--color-text-secondary'], boxSizing: 'border-box' },
  node: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    boxSizing: 'border-box',
    paddingInline: 12,
    paddingBlock: 0,
    margin: 0,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: { default: colorVars['--color-border'], ':hover': colorVars['--color-icon-secondary'] },
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'],
    color: colorVars['--color-text-primary'],
    fontFamily: 'inherit',
    textAlign: 'start',
    cursor: 'pointer',
    outlineColor: colorVars['--color-accent'],
    outlineStyle: { default: 'none', ':focus-visible': 'solid' },
    outlineWidth: 2,
    outlineOffset: 2,
    transitionProperty: 'border-color, background-color',
    transitionDuration: FAST,
  },
  picked: { borderColor: colorVars['--color-accent'], backgroundColor: colorVars['--color-accent-muted'] },
  box: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], backgroundColor: 'color-mix(in srgb, var(--color-background-muted) 55%, transparent)', boxSizing: 'border-box' },
  boxPicked: { borderColor: colorVars['--color-accent'] },
  boxHead: { blockSize: 34, borderColor: 'transparent', backgroundColor: 'transparent' },
  words: { display: 'flex', flexDirection: 'column', minInlineSize: 0, flexGrow: 1, lineHeight: 1.3 },
  name: { fontSize: 13, fontWeight: fontWeightVars['--font-weight-medium'], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  note: { fontSize: 12, color: colorVars['--color-text-secondary'], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  wordsInLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  count: { flexShrink: 0, fontSize: 12, fontVariantNumeric: 'tabular-nums', color: colorVars['--color-text-secondary'] },
  tools: { position: 'absolute', insetBlockEnd: 12, insetInlineEnd: 12, display: 'flex', borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-element'], backgroundColor: colorVars['--color-background-popover'] },
  running: { borderColor: colorVars['--color-accent'] },
  done: { borderColor: colorVars['--color-success'] },
  failed: { borderColor: colorVars['--color-error'] },
  waiting: { borderColor: colorVars['--color-warning'] },
  stopped: { borderColor: colorVars['--color-icon-secondary'] },
})

function Node({ item, isPicked, state, icon, onPick }: { item: PictureNode; isPicked: boolean; state: NodeState | undefined; icon: ReactNode; onPick(): void }) {
  if (item.kind === 'start' || item.kind === 'end') {
    return <span {...stylex.props(styles.place(item.x, item.y, item.w, item.h), styles.end)}>{item.title}</span>
  }
  const { count, isProblem = false } = item.part ?? {}
  const words = [item.title, ...(item.part === undefined || item.kind === 'brain' ? [KIND_WORDS[item.kind]] : []), ...(count === undefined ? [] : [String(count)]), ...(item.part === undefined || item.note === '' ? [] : [item.note]), ...(item.asks ? ['asks a question'] : []), ...(state === undefined ? [] : [STATE_WORDS[state]])].join(', ')
  return (
    <button
      type="button"
      title={item.title}
      aria-label={item.then === '' ? words : `${words}. ${item.isBox && item.part !== undefined ? 'Before' : THEN_WORDS[item.kind] ?? 'Then'}: ${item.then}`}
      aria-pressed={isPicked}
      data-path={item.path}
      onClick={onPick}
      {...stylex.props(styles.place(item.x, item.y, item.w, item.h), styles.node, state !== undefined && styles[state], isPicked && styles.picked, item.isBox && styles.boxHead)}
    >
      {icon ?? <Icon icon={item.asks ? QuestionMarkCircleIcon : ICONS[item.kind]} size="sm" color={isPicked ? 'accent' : 'secondary'} />}
      <span {...stylex.props(styles.words, item.isBox && item.part !== undefined && styles.wordsInLine)}>
        <span {...stylex.props(styles.name)}>{item.title}</span>
        {item.note !== '' && <span {...stylex.props(styles.note)}>{item.note}</span>}
      </span>
      {isProblem && <Icon icon={ExclamationTriangleIcon} size="sm" color="warning" />}
      {count !== undefined && <span {...stylex.props(styles.count)}>{count}</span>}
      {state !== undefined && <Icon icon={STATE_ICONS[state]} size="sm" color="secondary" />}
    </button>
  )
}

export function AgentPicture({ picture, label, selected, onSelect, states = {}, iconOf, isWhole = false }: {
  picture: Picture
  label: string
  /** The path of the chosen node. */
  selected: string | null
  onSelect(path: string | null): void
  states?: Readonly<Record<string, NodeState>>
  /** A node's own icon; `undefined` keeps the one of its kind. */
  iconOf?(item: PictureNode, isPicked: boolean): ReactNode
  /** As tall as it is, in a page that scrolls: no zoom. */
  isWhole?: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  const [tall, setTall] = useState(0)
  /** null: as wide as there is room for. */
  const [zoom, setZoom] = useState<number | null>(null)
  const wide = room === 0 ? 1 : Math.min(1, Math.max(SMALLEST_FIT, room / picture.width))
  const whole = (tall - TOOLS_ROOM) / picture.height
  const fit = !isWhole && whole >= SMALLEST_WHOLE ? Math.min(wide, whole) : wide
  const scale = zoom ?? fit
  const by = (factor: number) => setZoom((now) => Math.min(ZOOM[1], Math.max(ZOOM[0], (now ?? fit) * factor)))
  const zoomBy = useRef(by)
  zoomBy.current = by
  useLayoutEffect(() => {
    const element = scroller.current
    if (element === null || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => { setRoom(element.clientWidth); setTall(element.clientHeight) })
    watch.observe(element)
    return () => { watch.disconnect() }
  }, [])
  useEffect(() => {
    const element = scroller.current
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      zoomBy.current(Math.exp(-event.deltaY / 300))
    }
    element?.addEventListener('wheel', wheel, { passive: false })
    return () => { element?.removeEventListener('wheel', wheel) }
  }, [])
  const placed = useRef(false)
  useLayoutEffect(() => {
    if (placed.current || room === 0 || scroller.current === null) return
    placed.current = true
    if (picture.startX !== undefined) scroller.current.scrollLeft = picture.startX * scale - room / 2
  }, [room, scale, picture])
  const lines = [...picture.lines].sort((one, two) => Number(one.kind !== 'link') - Number(two.kind !== 'link'))
  return (
    <div {...stylex.props(styles.frame)}>
      <div ref={scroller} role="group" aria-label={label} {...stylex.props(styles.scroll, isWhole && styles.scrollWhole)} onClick={(event) => { if (!(event.target as Element).closest('button')) onSelect(null) }}>
        <div {...stylex.props(styles.sheet(Math.ceil(picture.width * scale), Math.ceil(picture.height * scale)))}>
          <div {...stylex.props(styles.scaled(scale, picture.width, picture.height))}>
            {picture.nodes.filter((item) => item.isBox).map((item) => <span key={item.path} aria-hidden="true" {...stylex.props(styles.place(item.x, item.y, item.w, item.h), styles.box, selected === item.path && styles.boxPicked)} />)}
            <svg width={picture.width} height={picture.height} aria-hidden="true" {...stylex.props(styles.svg)}>
              {lines.map((line, i) => {
                const near = selected !== null && (line.from === selected || line.to === selected)
                return (
                  <g key={i}>
                    <path d={line.d} {...stylex.props(styles.line, line.isMaybe && styles.maybe, line.kind === 'link' && styles.link, near && styles.near)} />
                    {line.tip !== null && <path d="M0,0l-4.5,-8h9z" transform={`translate(${String(line.tip.x)},${String(line.tip.y)}) rotate(${String(line.tip.turn)})`} {...stylex.props(styles.tip, near && styles.tipNear)} />}
                  </g>
                )
              })}
              {lines.map((line, i) => line.label !== '' && <text key={i} x={line.at.x} y={line.at.y + 4} {...stylex.props(styles.label)}>{line.label}</text>)}
            </svg>
            {picture.nodes.map((item) => (
              <Node key={item.path} item={item.isBox ? { ...item, h: 34 } : item} isPicked={selected === item.path} state={Object.hasOwn(states, item.path) ? states[item.path] : undefined} icon={iconOf?.(item, selected === item.path)} onPick={() => onSelect(selected === item.path ? null : item.path)} />
            ))}
          </div>
        </div>
      </div>
      {!isWhole && <div role="group" aria-label="Zoom" {...stylex.props(styles.tools)}>
        <IconButton label="Zoom out" tooltip="Zoom out" size="sm" variant="ghost" icon={<Icon icon={MagnifyingGlassMinusIcon} size="sm" />} onClick={() => by(1 / 1.25)} />
        <IconButton label="Fit" tooltip="Fit" size="sm" variant="ghost" icon={<Icon icon={ArrowsPointingInIcon} size="sm" />} onClick={() => setZoom(null)} />
        <IconButton label="Zoom in" tooltip="Zoom in" size="sm" variant="ghost" icon={<Icon icon={MagnifyingGlassPlusIcon} size="sm" />} onClick={() => by(1.25)} />
      </div>}
    </div>
  )
}
