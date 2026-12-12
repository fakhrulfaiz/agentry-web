'use client'

/**
 * A list entry as a card (or, in `CardGrid layout="rows"` / `"compact"`, one row of a bordered list;
 * compact rows are for long lists: text on the left, facts and controls on the same line): the title is the link, stretched over the whole card so
 * a click anywhere opens it, while `trailing` controls (a switch, a menu) sit above
 * it and stay clickable. `footer` carries the entry's facts; `dimmed` sets
 * entries that are not live (paused, ended) on a sunken background; their own
 * status label says why.
 */
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, durationVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { createContext, type MouseEvent, type ReactNode, useContext } from 'react'
import { liftStyles } from '@/ui/shared/lift'

const styles = stylex.create({
  grid: {
    display: 'grid',
    gap: 12,
    margin: 0,
    padding: 0,
    listStyle: 'none',
    gridTemplateColumns: {
      default: 'minmax(0, 1fr)',
      '@media (min-width: 640px)': 'repeat(2, minmax(0, 1fr))',
    },
  },
  card: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    minWidth: 0,
    padding: 16,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
  },
  rows: {
    display: 'flex',
    flexDirection: 'column',
    margin: 0,
    padding: 0,
    listStyle: 'none',
    overflow: 'visible',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
  },
  row: {
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    rowGap: 4,
    alignItems: 'center',
    paddingBlock: 14,
    paddingInline: 16,
    borderBottomWidth: { default: 1, ':last-child': 0 },
    borderBottomStyle: 'solid',
    borderBottomColor: colorVars['--color-border'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-overlay-hover'] },
    transitionProperty: 'background-color',
    transitionDuration: { default: durationVars['--duration-fast-min'], '@media (prefers-reduced-motion: reduce)': '0s' },
  },
  compactRow: {
    position: 'relative',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    rowGap: 4,
    paddingBlock: 12,
    paddingInline: 16,
    borderBottomWidth: { default: 1, ':last-child': 0 },
    borderBottomStyle: 'solid',
    borderBottomColor: colorVars['--color-border'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-overlay-hover'] },
    transitionProperty: 'background-color',
    transitionDuration: { default: durationVars['--duration-fast-min'], '@media (prefers-reduced-motion: reduce)': '0s' },
  },
  compactMain: { display: 'flex', flexDirection: 'column', flexGrow: 1, flexBasis: 240, minWidth: 0 },
  // On a phone the facts always take their own line, so every row breaks in the same place.
  compactFacts: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, flexShrink: 0, flexBasis: { default: 'auto', '@media (max-width: 767.98px)': '100%' } },
  // Row cells: the leading tile and the controls span the text lines between them.
  rowLeading: { gridColumn: 1, gridRow: '1 / span 3', marginInlineEnd: 12 },
  rowTitle: { gridColumn: 2, minWidth: 0 },
  rowBody: { gridColumn: 2, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
  rowTrailing: { gridColumn: 3, gridRow: '1 / span 3', marginInlineStart: 12 },
  // Not live (paused, ended): a sunken background, not lower opacity, so its text keeps full contrast (WCAG 1.4.3).
  dimmed: { backgroundColor: colorVars['--color-background-surface'] },
  head: { display: 'flex', alignItems: 'center', gap: 12 },
  title: { flex: 1, minWidth: 0 },
  // The title link's click area covers the whole card.
  stretch: {
    '::after': { content: '""', position: 'absolute', inset: 0, borderRadius: radiusVars['--radius-container'] },
  },
  trailing: { position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 },
  // Above the stretched title link, so footer buttons stay clickable.
  footer: { position: 'relative', zIndex: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 4, marginTop: 'auto', paddingTop: 4 },
})

type Layout = 'grid' | 'rows' | 'compact'
const LayoutContext = createContext<Layout>('grid')

export function CardGrid({ label, layout = 'grid', children }: { label: string; layout?: Layout; children: ReactNode }) {
  return (
    <LayoutContext.Provider value={layout}>
      <ul aria-label={label} {...stylex.props(layout === 'grid' ? styles.grid : styles.rows)}>
        {children}
      </ul>
    </LayoutContext.Provider>
  )
}

export function EntityCard({
  href,
  onClick,
  title,
  leading,
  trailing,
  children,
  footer,
  dimmed = false,
}: {
  /** Where the card goes; without it the title is plain text (a card that only shows facts). */
  href?: string
  /** Runs on a click of the card's link (call `preventDefault` to handle it in place). */
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  title: string
  /** An icon tile or avatar before the title. */
  leading?: ReactNode
  trailing?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  dimmed?: boolean
}) {
  const layout = useContext(LayoutContext)
  const heading =
    href === undefined ? (
      <Text weight="medium" maxLines={1}>{title}</Text>
    ) : (
      <Link href={href} onClick={onClick}>
        <span {...stylex.props(styles.stretch)}>
          <Text weight="medium" maxLines={1}>{title}</Text>
        </span>
      </Link>
    )
  const foot = footer && <div {...stylex.props(styles.footer)}>{footer}</div>
  if (layout === 'compact') {
    return (
      <li {...stylex.props(styles.compactRow, dimmed && styles.dimmed)}>
        {leading}
        <div {...stylex.props(styles.compactMain)}>
          {heading}
          {children}
        </div>
        {footer && <div {...stylex.props(styles.compactFacts)}>{footer}</div>}
        {trailing && <div {...stylex.props(styles.trailing)}>{trailing}</div>}
      </li>
    )
  }
  if (layout === 'rows') {
    return (
      <li {...stylex.props(styles.row, dimmed && styles.dimmed)}>
        {leading && <div {...stylex.props(styles.rowLeading)}>{leading}</div>}
        <div {...stylex.props(styles.rowTitle)}>{heading}</div>
        {(children || foot) && (
          <div {...stylex.props(styles.rowBody)}>
            {children}
            {foot}
          </div>
        )}
        {trailing && <div {...stylex.props(styles.trailing, styles.rowTrailing)}>{trailing}</div>}
      </li>
    )
  }
  return (
    <li {...stylex.props(styles.card, href !== undefined && liftStyles.card, dimmed && styles.dimmed)}>
      <div {...stylex.props(styles.head)}>
        {leading}
        <div {...stylex.props(styles.title)}>{heading}</div>
        {trailing && <div {...stylex.props(styles.trailing)}>{trailing}</div>}
      </div>
      {children}
      {foot}
    </li>
  )
}

/** One small fact in a card footer: an icon and a short value. */
export function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {icon}
      <Text type="supporting" color="secondary">{children}</Text>
    </span>
  )
}
