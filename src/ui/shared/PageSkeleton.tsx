'use client'

/** A page's outline (title, controls, rows) in the page column, shown while its first data is on the way. */
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { PAGE_PADDING } from './PageTitle'

const styles = stylex.create({
  column: { width: '100%', maxWidth: 880, marginInline: 'auto' },
})

export function PageSkeleton({ label = 'Loading' }: { label?: string }) {
  return (
    <div {...stylex.props(styles.column)} style={{ padding: PAGE_PADDING }} role="status" aria-busy="true" aria-label={label}>
      <VStack gap={4}>
        <Skeleton width={180} height={32} />
        <Skeleton height={36} index={1} />
        <Skeleton height={72} index={2} />
        <Skeleton height={72} index={3} />
        <Skeleton height={72} index={4} />
      </VStack>
    </div>
  )
}
