/**
 * The one page title for top-level pages (Agents, Scheduled, Sandboxes, Plugins, Artifacts, Bots): a calm 1.5rem
 * semibold heading rather than a display size, and `PAGE_PADDING`, which leaves room above it so the title never sits
 * against the top edge.
 */
import { Heading } from '@astryxdesign/core/Heading'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'

/** Padding for a page column: generous above the title, comfortable at the sides and the end. */
export const PAGE_PADDING = 'clamp(1.5rem, 6vh, 3.5rem) 1rem 4rem'

const styles = stylex.create({
  title: { fontSize: 'var(--font-size-2xl)', fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.25 },
})

export function PageTitle({ children, maxLines }: { children: ReactNode; maxLines?: number }) {
  return <Heading level={1} maxLines={maxLines} xstyle={styles.title}>{children}</Heading>
}
