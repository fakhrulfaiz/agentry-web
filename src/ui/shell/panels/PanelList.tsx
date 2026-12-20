'use client'

/**
 * The rows of a section panel. One selection pill glides from row to row (the same gesture as the rail's tile); hovering a row
 * washes it in and nudges only its icon (the row itself never moves); a tree row opens its children with a height transition and
 * a chevron that turns; pressing squeezes the content. Reduced motion turns every transition off.
 */
import { colorVars, durationVars, easeVars, fontWeightVars, radiusVars, spacingVars, textSizeVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ChevronRightIcon } from '@heroicons/react/20/solid'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { createElement, isValidElement, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from 'react'

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const NO_MOTION = '@media (prefers-reduced-motion: reduce)'
const ROW = '2.125rem'

const styles = stylex.create({
  list: { position: 'relative', display: 'flex', flexDirection: 'column', gap: 2 },
  // The pill sits under the rows and glides to the selected one (top and height are measured, so nested rows work).
  pill: {
    position: 'absolute',
    insetInline: 0,
    top: 0,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-accent-muted'],
    pointerEvents: 'none',
    opacity: 0,
    transitionProperty: 'transform, height, opacity',
    transitionDuration: '320ms, 320ms, 160ms',
    transitionTimingFunction: EASE,
    [NO_MOTION]: { transitionDuration: '0ms' },
  },
  pillOn: { opacity: 1 },
  pillAt: (top: number, height: number) => ({ transform: `translateY(${top}px)`, height }),
  pillStill: { transitionDuration: '0ms' },
  row: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: spacingVars['--spacing-2'],
    minHeight: ROW,
    boxSizing: 'border-box',
    width: '100%',
    paddingInline: spacingVars['--spacing-2'],
    border: 'none',
    background: 'none',
    borderRadius: radiusVars['--radius-element'],
    color: { default: colorVars['--color-text-secondary'], ':hover': colorVars['--color-text-primary'], ':focus-visible': colorVars['--color-text-primary'] },
    fontFamily: 'inherit',
    fontSize: textSizeVars['--font-size-base'],
    textAlign: 'start',
    textDecoration: 'none',
    cursor: 'pointer',
    outlineColor: colorVars['--color-accent'],
    outlineOffset: -2,
    transitionProperty: 'color',
    transitionDuration: durationVars['--duration-fast'],
    transitionTimingFunction: easeVars['--ease-standard'],
  },
  rowSelected: { color: colorVars['--color-text-accent'], fontWeight: fontWeightVars['--font-weight-semibold'] },
  rowDisabled: { opacity: 0.45, cursor: 'default', pointerEvents: 'none' },
  // The hover wash fades in under the content, apart from the selected row that already has the pill.
  wash: {
    position: 'absolute',
    inset: 0,
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-muted'],
    opacity: { default: 0, [stylex.when.ancestor(':hover')]: 1 },
    transitionProperty: 'opacity',
    transitionDuration: durationVars['--duration-fast'],
    transitionTimingFunction: easeVars['--ease-standard'],
    pointerEvents: 'none',
  },
  content: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: spacingVars['--spacing-2'],
    width: '100%',
    minWidth: 0,
    transform: { default: 'none', [stylex.when.ancestor(':active')]: 'scale(0.985)' },
    transitionProperty: 'transform',
    transitionDuration: durationVars['--duration-fast'],
    transitionTimingFunction: EASE,
    [NO_MOTION]: { transform: 'none' },
  },
  icon: {
    display: 'flex',
    flexShrink: 0,
    width: '1.25rem',
    height: '1.25rem',
    alignItems: 'center',
    justifyContent: 'center',
    transform: { default: 'none', [stylex.when.ancestor(':hover')]: 'translateX(1px) scale(1.08)' },
    transitionProperty: 'transform',
    transitionDuration: '180ms',
    transitionTimingFunction: EASE,
    [NO_MOTION]: { transform: 'none' },
  },
  label: { flexGrow: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // Two lines: a name over a quiet line, with a larger icon beside them.
  tall: { paddingBlock: spacingVars['--spacing-1'] },
  iconTall: { width: '2.25rem', height: '2.25rem', marginInlineEnd: spacingVars['--spacing-0-5'] },
  lines: { flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' },
  line: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: textSizeVars['--font-size-sm'], fontWeight: fontWeightVars['--font-weight-normal'], color: colorVars['--color-text-secondary'] },
  // A menu sits over the end of its row (a button cannot hold another); the row keeps room for it.
  withAction: { display: 'flex', alignItems: 'center' },
  roomForAction: { flexShrink: 0, paddingInlineEnd: '2.25rem' },
  action: { position: 'relative', zIndex: 1, flexShrink: 0, width: '2rem', marginInlineStart: '-2.125rem', display: 'flex', justifyContent: 'center' },
  count: { flexShrink: 0, fontVariantNumeric: 'tabular-nums', fontSize: textSizeVars['--font-size-sm'], color: colorVars['--color-text-secondary'] },
  chevron: {
    flexShrink: 0,
    display: 'flex',
    width: '1rem',
    height: '1rem',
    color: colorVars['--color-text-secondary'],
    transform: 'rotate(0deg)',
    transitionProperty: 'transform',
    transitionDuration: '220ms',
    transitionTimingFunction: EASE,
    [NO_MOTION]: { transitionDuration: '0ms' },
  },
  chevronOpen: { transform: 'rotate(90deg)' },
  // A tree's children: the grid row goes from 0fr to 1fr, so the height animates without measuring.
  fold: { display: 'grid', gridTemplateRows: '0fr', opacity: 0, transitionProperty: 'grid-template-rows, opacity', transitionDuration: '260ms, 200ms', transitionTimingFunction: EASE, [NO_MOTION]: { transitionDuration: '0ms' } },
  foldOpen: { gridTemplateRows: '1fr', opacity: 1 },
  foldInner: { minHeight: 0, overflow: 'hidden', paddingInlineStart: spacingVars['--spacing-4'] },
})

export interface PanelRowProps {
  label: string
  icon?: ComponentType<SVGProps<SVGSVGElement>> | ReactNode
  /** A quiet second line under the label. */
  description?: string
  /** A control of the row's own at its end, such as a menu. */
  action?: ReactNode
  /** A count or a short state, quiet at the end of the row. */
  end?: ReactNode
  href?: string
  onClick?: () => void
  isSelected?: boolean
  isDisabled?: boolean
  /** A tree row: its rows show when it is open; clicking it also opens it. */
  children?: ReactNode
  defaultIsOpen?: boolean
}

/** One row of a panel: a link (with `href`) or a button, optionally a tree row with `children`. */
export function PanelRow({ label, icon, description, action, end, href, onClick, isSelected = false, isDisabled = false, children, defaultIsOpen = false }: PanelRowProps) {
  const [open, setOpen] = useState(defaultIsOpen)
  const tree = children !== undefined
  // An icon is an element, or a component (a function, or an object such as Heroicons' forwardRef).
  const glyph = icon === undefined || icon === null || isValidElement(icon) || typeof icon === 'string' ? icon : createElement(icon as ComponentType<SVGProps<SVGSVGElement>>, { width: '100%', height: '100%', 'aria-hidden': true })
  const inner = (
    <>
      <span {...stylex.props(styles.wash)} aria-hidden="true" />
      <span {...stylex.props(styles.content)}>
        {glyph !== undefined && glyph !== null && <span {...stylex.props(styles.icon, description !== undefined && styles.iconTall)}>{glyph}</span>}
        {description === undefined
          ? <span {...stylex.props(styles.label)}>{label}</span>
          : <span {...stylex.props(styles.lines)}><span {...stylex.props(styles.label)}>{label}</span><span {...stylex.props(styles.line)}>{description}</span></span>}
        {end !== undefined && <span {...stylex.props(styles.count)}>{end}</span>}
        {tree && <span {...stylex.props(styles.chevron, open && styles.chevronOpen)} aria-hidden="true"><ChevronRightIcon width="100%" height="100%" /></span>}
      </span>
    </>
  )
  const props = {
    ...stylex.props(stylex.defaultMarker(), styles.row, description !== undefined && styles.tall, action !== undefined && styles.roomForAction, isSelected && styles.rowSelected, isDisabled && styles.rowDisabled),
    'data-panel-row': 'true',
    'data-selected': isSelected ? 'true' : 'false',
    ...(isSelected ? { 'aria-current': 'true' as const } : {}),
    ...(tree ? { 'aria-expanded': open } : {}),
  }
  const press = () => { if (tree) setOpen((value) => (isSelected ? !value : true)); onClick?.() }
  const main = href !== undefined && !tree
    ? <Link href={href} {...props} onClick={onClick}>{inner}</Link>
    : <button type="button" {...props} disabled={isDisabled} onClick={press}>{inner}</button>
  return (
    <>
      {action === undefined ? main : <div {...stylex.props(styles.withAction)}>{main}<span {...stylex.props(styles.action)}>{action}</span></div>}
      {tree && (
        <div {...stylex.props(styles.fold, open && styles.foldOpen)} aria-hidden={open ? undefined : true} {...(open ? {} : { inert: true })}>
          <div {...stylex.props(styles.foldInner)}>{children}</div>
        </div>
      )}
    </>
  )
}

/** The container of rows: holds the gliding selection pill under whichever row is selected. */
export function PanelList({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ top: number; height: number } | null>(null)
  const placed = useRef(false)

  // Measure after every render and when the list resizes (a tree opening moves the rows below it).
  useLayoutEffect(() => {
    const list = ref.current
    if (!list) return undefined
    const measure = () => {
      const selected = list.querySelector<HTMLElement>('[data-panel-row][data-selected="true"]')
      setBox((before) => {
        if (!selected || selected.offsetParent === null) return before === null ? before : null
        const next = { top: selected.offsetTop, height: selected.offsetHeight }
        return before && before.top === next.top && before.height === next.height ? before : next
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  })
  useLayoutEffect(() => { if (box !== null) placed.current = true }, [box])

  return (
    <div ref={ref} {...stylex.props(styles.list)}>
      <span
        {...stylex.props(styles.pill, box !== null && styles.pillOn, box !== null && styles.pillAt(box.top, box.height), !placed.current && styles.pillStill)}
        aria-hidden="true"
      />
      {children}
    </div>
  )
}
