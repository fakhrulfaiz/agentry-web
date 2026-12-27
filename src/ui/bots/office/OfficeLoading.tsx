'use client'

import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'

const arrive = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })

const styles = stylex.create({
  frame: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacingVars['--spacing-5'],
    // A beat before it shows: a fast load never flashes it.
    animationName: arrive,
    animationDuration: '240ms',
    animationDelay: '160ms',
    animationFillMode: 'backwards',
    animationTimingFunction: 'ease-out',
    '@media (prefers-reduced-motion: reduce)': { animationName: 'none' },
  },
  // The floor in outline: a row of desks and a lounge corner, in the shapes the real room has.
  floor: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 5.5rem)',
    gridTemplateRows: 'repeat(2, 3.25rem)',
    gap: spacingVars['--spacing-4'],
    padding: spacingVars['--spacing-6'],
    borderRadius: radiusVars['--radius-container'],
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colorVars['--color-border'],
  },
  lounge: { gridColumn: 'span 2' },
})

/** What the Office shows while its 3D scene or the roster loads: the floor in outline with softly pulsing desks. */
export function OfficeLoading({ label }: { label: string }) {
  return (
    <div {...stylex.props(styles.frame)} role="status" aria-label={label}>
      <div {...stylex.props(styles.floor)} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div key={index} {...stylex.props(index === 4 && styles.lounge)}>
            <Skeleton height="100%" radius={3} index={index} />
          </div>
        ))}
      </div>
      <Text type="supporting" color="secondary">{label}</Text>
    </div>
  )
}
