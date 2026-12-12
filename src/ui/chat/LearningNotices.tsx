'use client'

import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { VStack } from '@astryxdesign/core/VStack'
import type { LearningNotice } from '@/chat/reducer'

/** What the notice says: what was learned and whether it waits for the user's review. */
export function learningTitle(n: LearningNotice): string {
  const what = n.kind === 'skill' ? `Learned a skill${n.name ? `: ${n.name}` : ''}.` : 'Learned a note.'
  return `${what} ${n.status === 'pending_review' ? 'Waiting for your review.' : 'Saved.'}`
}

/** Quiet notices under the reply for what the agent just learned; Review opens the agent's Learning section. */
export function LearningNotices({ notices, dismissed, onDismiss, onReview }: {
  notices: readonly LearningNotice[]
  dismissed: ReadonlySet<string>
  onDismiss(id: string): void
  onReview(agentId: string): void
}) {
  const shown = notices.filter((n) => !dismissed.has(n.id))
  if (shown.length === 0) return null
  return (
    <VStack gap={2}>
      {shown.map((n) => (
        <Banner
          key={n.id}
          status="warning"
          title={learningTitle(n)}
          description={n.preview}
          isDismissable
          dismissLabel="Dismiss"
          onDismiss={() => onDismiss(n.id)}
          endContent={<Button label="Review" size="sm" onClick={() => onReview(n.agentId)} />}
        />
      ))}
    </VStack>
  )
}
