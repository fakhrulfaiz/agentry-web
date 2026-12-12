'use client'

/**
 * The collapsible "Activity" list in the Learning section: the agent's latest 20 background reviews
 * (when, what it decided and why, what it proposed). Loaded when the list is opened.
 */
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { LearningReview } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

/** What a review decided, in plain words. */
export function decisionText(review: LearningReview): string {
  if (review.outcome === 'failed') return `The review failed${review.decision.reason ? `: ${review.decision.reason}` : '.'}`
  if (review.decision.kind === 'none') return review.decision.reason ? `Learned nothing: ${review.decision.reason}` : 'Learned nothing.'
  const noun = review.proposals === 1 ? 'proposal' : 'proposals'
  return `Proposed ${String(review.proposals)} ${noun} (${review.decision.kind}).`
}

const stamp = (iso: string): string => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function LearningActivityList({ agentId }: { agentId: string }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<LearningReview[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    let live = true
    api.learningActivity(agentId, 20).then(
      (r) => live && (setRows(r.data), setFailed(false)),
      () => live && setFailed(true),
    )
    return () => { live = false }
  }, [open, agentId])

  return (
    <Collapsible isOpen={open} onOpenChange={setOpen} trigger={<Text type="label">Activity</Text>}>
      {open && (
        <VStack gap={2}>
          {failed && <Text type="supporting" color="secondary">Could not load the activity.</Text>}
          {!failed && rows === null && <Skeleton height={48} />}
          {rows !== null && rows.length === 0 && <Text type="supporting" color="secondary">No reviews yet. The agent reviews a chat every few turns.</Text>}
          {rows !== null && rows.length > 0 && (
            <SettingList label="Recent reviews">
              {rows.map((r) => (
                <SettingRow
                  key={`${r.at}:${r.session_id}`}
                  title={decisionText(r)}
                  description={`${stamp(r.at)} · ${(r.input_tokens + r.output_tokens).toLocaleString('en-US')} tokens · ${(r.duration_ms / 1000).toFixed(1)}s`}
                  control={r.proposals > 0 ? <Token label={`${String(r.proposals)} proposed`} size="sm" color="blue" /> : undefined}
                />
              ))}
            </SettingList>
          )}
        </VStack>
      )}
    </Collapsible>
  )
}
