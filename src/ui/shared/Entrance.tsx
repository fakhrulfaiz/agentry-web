'use client'

/**
 * Slides its content in when it appears after the first paint (astryx motion tokens; still under
 * reduced motion). Give it a `key` per tab or section so each switch animates.
 */
import { useEntryAnimation } from '@astryxdesign/core/hooks'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'

export function Entrance({ children }: { children: ReactNode }) {
  const entryStyle = useEntryAnimation('slideUp')
  return <div {...stylex.props(entryStyle)}>{children}</div>
}
