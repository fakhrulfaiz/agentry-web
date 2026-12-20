'use client'

/**
 * The narrow icon rail at the far left: the Chats and Bots switch, then the pages of the mode you are in. The sidebar beside it keeps the lists.
 * Motion has one authored moment, the selection tile gliding from one icon to the next; hovering an icon lifts only
 * its glyph (the target never moves) and, once the pointer settles, a label slides out. Hidden below 768px, where the
 * sidebar is a drawer with its own switch.
 */
import { colorVars, durationVars, easeVars, radiusVars, shadowVars, spacingVars, textSizeVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react'

export interface RailItem {
  id: string
  label: string
  href: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Where the browser is now, for the selected look. */
  isCurrent: boolean
  /** Starts a new group: a little air above it and a hairline. */
  startsGroup?: boolean
  /** One of the mode's pages (not the Chats and Bots switch): these leave and arrive together when `pagesKey` changes. */
  page?: boolean
  /** Runs before the link follows (a section may want its own first page). */
  onClick?(event: React.MouseEvent<HTMLAnchorElement>): void
}

const SIZE = spacingVars['--spacing-10']
const GAP = spacingVars['--spacing-1']
const BREAK = spacingVars['--spacing-3']

// A page icon arrives rising out of a soft blur and leaves the other way, a touch faster.
const rise = stylex.keyframes({ from: { opacity: 0, transform: 'translateY(10px) scale(0.9)', filter: 'blur(3px)' }, to: { opacity: 1, transform: 'none', filter: 'blur(0)' } })
const fall = stylex.keyframes({ from: { opacity: 1, transform: 'none', filter: 'blur(0)' }, to: { opacity: 0, transform: 'translateY(-8px) scale(0.9)', filter: 'blur(3px)' } })
const LEAVE_MS = 140

const styles = stylex.create({
  entering: (delay: number) => ({
    animationName: { default: rise, '@media (prefers-reduced-motion: reduce)': 'none' },
    animationDuration: durationVars['--duration-medium'],
    animationTimingFunction: easeVars['--ease-entrance'],
    animationFillMode: 'backwards',
    animationDelay: `${delay}ms`,
  }),
  leaving: (delay: number) => ({
    animationName: { default: fall, '@media (prefers-reduced-motion: reduce)': 'none' },
    animationDuration: `${LEAVE_MS}ms`,
    animationTimingFunction: easeVars['--ease-exit'],
    animationFillMode: 'forwards',
    animationDelay: `${delay}ms`,
  }),
  rail: {
    display: { default: 'none', '@media (min-width: 768px)': 'flex' },
    flexDirection: 'column',
    alignItems: 'center',
    flexShrink: 0,
    gap: spacingVars['--spacing-3'],
    paddingBlock: spacingVars['--spacing-3'],
    // Wide enough for the tile plus air on both sides.
    width: `calc(${SIZE} + ${spacingVars['--spacing-4']})`,
    backgroundColor: colorVars['--color-background-surface'],
    borderRightWidth: 1,
    borderRightStyle: 'solid',
    borderRightColor: colorVars['--color-border'],
    position: 'relative',
    zIndex: 30,
  },
  list: { position: 'relative', display: 'flex', flexDirection: 'column', gap: GAP, margin: 0, padding: 0, listStyle: 'none' },
  // Chats and Bots are one binary switch: a track holding both, with a thumb that slides to the mode you are in.
  modeTrack: (count: number) => ({
    position: 'absolute',
    top: `calc(${spacingVars['--spacing-0-5']} * -1)`,
    left: `calc(${spacingVars['--spacing-0-5']} * -1)`,
    width: `calc(${SIZE} + ${spacingVars['--spacing-1']})`,
    height: `calc(${count} * ${SIZE} + ${count - 1} * ${GAP} + ${spacingVars['--spacing-1']})`,
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-muted'],
    pointerEvents: 'none',
  }),
  modeThumb: (index: number) => ({
    position: 'absolute',
    top: spacingVars['--spacing-0-5'],
    left: spacingVars['--spacing-0-5'],
    width: SIZE,
    height: SIZE,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'],
    boxShadow: shadowVars['--shadow-low'],
    transform: `translateY(calc(${index} * (${SIZE} + ${GAP})))`,
    transitionProperty: 'transform',
    transitionDuration: { default: durationVars['--duration-medium'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-entrance'],
    pointerEvents: 'none',
  }),
  // The page you are on is a card that glides down the pages (a different look from the mode switch above).
  tile: (slot: number, breaks: number) => ({
    position: 'absolute',
    top: 0,
    left: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-accent-muted'],
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-accent'],
    boxSizing: 'border-box',
    transform: `translateY(calc(${slot} * (${SIZE} + ${GAP}) + ${breaks} * ${BREAK}))`,
    transitionProperty: 'transform, opacity',
    transitionDuration: { default: durationVars['--duration-medium'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-entrance'],
    pointerEvents: 'none',
  }),
  tileHidden: { opacity: 0 },
  item: { position: 'relative', width: SIZE, height: SIZE },
  itemBreak: {
    marginTop: BREAK,
    '::before': { content: '""', position: 'absolute', top: `calc((${BREAK} + ${GAP}) / -2)`, left: spacingVars['--spacing-2'], right: spacingVars['--spacing-2'], height: 1, backgroundColor: colorVars['--color-border'] },
  },
  link: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: SIZE,
    height: SIZE,
    borderRadius: radiusVars['--radius-element'],
    color: { default: colorVars['--color-text-secondary'], ':focus-visible': colorVars['--color-text-primary'] },
    textDecoration: 'none',
    outlineColor: colorVars['--color-accent'],
    outlineOffset: 2,
  },
  linkCurrent: { color: colorVars['--color-text-accent'] },
  // The hover wash fades in under the glyph; the selected tile already shows its own.
  wash: {
    position: 'absolute',
    inset: 0,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-muted'],
    opacity: 0,
    transitionProperty: 'opacity',
    transitionDuration: durationVars['--duration-fast'],
    transitionTimingFunction: easeVars['--ease-standard'],
  },
  washOn: { opacity: 1 },
  glyph: {
    position: 'relative',
    display: 'flex',
    transform: 'none',
    transitionProperty: 'transform',
    transitionDuration: { default: durationVars['--duration-medium'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-entrance'],
  },
  glyphLift: { transform: { default: 'translateY(-1px) scale(1.14) rotate(-4deg)', '@media (prefers-reduced-motion: reduce)': 'none' } },
  glyphPress: { transform: { default: 'scale(0.94)', '@media (prefers-reduced-motion: reduce)': 'none' } },
  // The label waits for the pointer to settle (delay on the way in only), then slides out from behind the rail edge.
  label: {
    position: 'absolute',
    left: `calc(100% + ${spacingVars['--spacing-2']})`,
    top: 0,
    height: SIZE,
    display: 'flex',
    alignItems: 'center',
    boxSizing: 'border-box',
    paddingBlock: spacingVars['--spacing-1'],
    paddingInline: spacingVars['--spacing-2'],
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-popover'],
    color: colorVars['--color-text-primary'],
    boxShadow: shadowVars['--shadow-med'],
    fontSize: textSizeVars['--font-size-sm'],
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    opacity: 0,
    transform: 'translateX(-6px)',
    filter: 'blur(3px)',
    transitionProperty: 'opacity, transform, filter',
    transitionDuration: durationVars['--duration-fast'],
    transitionTimingFunction: easeVars['--ease-exit'],
  },
  labelOn: {
    opacity: 1,
    transform: 'none',
    filter: 'none',
    transitionTimingFunction: easeVars['--ease-entrance'],
  },
  labelOnDelayed: { transitionDelay: { default: '280ms', '@media (prefers-reduced-motion: reduce)': '0s' } },
})

function RailLink({ item, index, motion }: { item: RailItem; index: number; motion: { phase: 'idle' | 'leaving' | 'entering'; step: number } | null }) {
  const [hot, setHot] = useState(false)
  const [down, setDown] = useState(false)
  return (
    <li {...stylex.props(styles.item, item.startsGroup && styles.itemBreak, motion?.phase === 'entering' && styles.entering(Math.min(motion.step * 32, 220)), motion?.phase === 'leaving' && styles.leaving(Math.min(motion.step * 10, 60)))} onMouseEnter={() => setHot(true)} onMouseLeave={() => { setHot(false); setDown(false) }}>
      <Link
        href={item.href}
        aria-label={item.label}
        aria-current={item.isCurrent ? 'page' : undefined}
        onFocus={() => setHot(true)}
        onBlur={() => setHot(false)}
        onMouseDown={() => setDown(true)}
        onMouseUp={() => setDown(false)}
        onClick={item.onClick}
        {...stylex.props(styles.link, item.isCurrent && styles.linkCurrent)}
      >
        <span {...stylex.props(styles.wash, hot && !item.isCurrent && styles.washOn)} aria-hidden="true" />
        <span {...stylex.props(styles.glyph, hot && styles.glyphLift, down && styles.glyphPress)}>
          <item.icon width={22} height={22} aria-hidden="true" />
        </span>
      </Link>
      <span {...stylex.props(styles.label, hot && styles.labelOn, hot && styles.labelOnDelayed)} aria-hidden="true" data-rail-label={index}>{item.label}</span>
    </li>
  )
}

export function NavRail({ items, pagesKey = '' }: { items: readonly RailItem[]; pagesKey?: string }) {
  // The page icons belong to a mode. When the mode changes the old set leaves, then the new one arrives, one after the other.
  const [shown, setShown] = useState(items)
  const [phase, setPhase] = useState<'idle' | 'leaving' | 'entering'>('idle')
  const shownKey = useRef(pagesKey)
  useEffect(() => {
    if (pagesKey === shownKey.current) { setShown(items); return }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setPhase(reduce ? 'idle' : 'leaving')
    const swap = setTimeout(() => {
      shownKey.current = pagesKey
      setShown(items)
      if (reduce) return
      setPhase('entering')
    }, reduce ? 0 : LEAVE_MS + 60)
    return () => clearTimeout(swap)
  }, [items, pagesKey])
  useEffect(() => {
    if (phase !== 'entering') return
    const done = setTimeout(() => setPhase('idle'), 600)
    return () => clearTimeout(done)
  }, [phase])
  // The switch always follows the address at once; only the page icons wait their turn.
  const display = [...items.filter((item) => item.page !== true), ...shown.filter((item) => item.page === true)]
  const modes = display.filter((item) => item.page !== true)
  const pages = display.filter((item) => item.page === true)
  const mode = modes.findIndex((item) => item.isCurrent)
  const page = pages.findIndex((item) => item.isCurrent)
  const breaks = pages.some((item) => item.startsGroup) ? 1 : 0
  let step = 0
  return (
    <nav aria-label="Sections" {...stylex.props(styles.rail)}>
      <ul {...stylex.props(styles.list)}>
        {modes.length > 1 && <li aria-hidden="true" {...stylex.props(styles.modeTrack(modes.length))}><span {...stylex.props(styles.modeThumb(Math.max(mode, 0)))} /></li>}
        {pages.length > 0 && <li aria-hidden="true" {...stylex.props(styles.tile(modes.length + Math.max(page, 0), breaks), page < 0 && styles.tileHidden)} />}
        {display.map((item, index) => <RailLink key={item.id} item={item} index={index} motion={item.page && phase !== 'idle' ? { phase, step: step++ } : null} />)}
      </ul>
    </nav>
  )
}
