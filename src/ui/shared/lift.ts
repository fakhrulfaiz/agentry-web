/** The hover lift of a card you can act on: accent border, low shadow, 1px up; still under reduced motion. */
import { colorVars, durationVars, easeVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'

export const liftStyles = stylex.create({
  card: {
    borderColor: { default: colorVars['--color-border'], ':hover': colorVars['--color-accent'] },
    boxShadow: { default: 'none', ':hover': shadowVars['--shadow-low'] },
    transform: { default: 'none', ':hover': 'translateY(-1px)', '@media (prefers-reduced-motion: reduce)': 'none' },
    transitionProperty: 'transform, box-shadow, border-color',
    transitionDuration: { default: durationVars['--duration-fast'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-standard'],
  },
})
