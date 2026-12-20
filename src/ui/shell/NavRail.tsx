'use client'

/**
 * The narrow icon rail at the far left: the Chats and Bots switch, then the pages of the mode you are in. The sidebar beside it keeps the lists.
 * Motion has one authored moment, the selection tile gliding from one icon to the next; hovering an icon lifts only
 * its glyph (the target never moves) and, once the pointer settles, a label slides out. Hidden below 768px, where the
 * sidebar is a drawer with its own switch.
 */
import { colorVars, durationVars, easeVars, radiusVars, shadowVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useState, type ComponentType, type SVGProps } from 'react'

export interface RailItem {
  id: string
  label: string
  href: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Where the browser is now, for the selected look. */
  isCurrent: boolean
  /** Starts a new group: a little air above it and a hairline. */
  startsGroup?: boolean
  /** Runs before the link follows (a section may want its own first page). */
  onClick?(event: React.MouseEvent<HTMLAnchorElement>): void
}

const SIZE = spacingVars['--spacing-10']
const GAP = spacingVars['--spacing-1']
const BREAK = spacingVars['--spacing-3']

const styles = stylex.create({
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
  // The selection tile: one element that glides to the selected row (transform only, so it stays smooth).
  tile: (index: number, breaks: number) => ({
    position: 'absolute',
    top: 0,
    left: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-accent-muted'],
    transform: `translateY(calc(${index} * (${SIZE} + ${GAP}) + ${breaks} * ${BREAK}))`,
    transitionProperty: 'transform',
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
    fontSize: 13,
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

function RailLink({ item, index }: { item: RailItem; index: number }) {
  const [hot, setHot] = useState(false)
  const [down, setDown] = useState(false)
  return (
    <li {...stylex.props(styles.item, item.startsGroup && styles.itemBreak)} onMouseEnter={() => setHot(true)} onMouseLeave={() => { setHot(false); setDown(false) }}>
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

export function NavRail({ items }: { items: readonly RailItem[] }) {
  const current = items.findIndex((item) => item.isCurrent)
  const breaks = items.slice(0, Math.max(current, 0) + 1).filter((item) => item.startsGroup).length
  return (
    <nav aria-label="Sections" {...stylex.props(styles.rail)}>
      <ul {...stylex.props(styles.list)}>
        <li aria-hidden="true" {...stylex.props(styles.tile(Math.max(current, 0), breaks), current < 0 && styles.tileHidden)} />
        {items.map((item, index) => <RailLink key={item.id} item={item} index={index} />)}
      </ul>
    </nav>
  )
}
