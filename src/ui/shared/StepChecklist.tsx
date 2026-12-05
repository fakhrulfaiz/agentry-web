'use client'

/**
 * A rounded checklist of steps for something that happens one stage at a time (connecting to a machine):
 * a done step has a green check, the current one a spinner, a failed one a red mark and its reason,
 * later ones their number, muted. Each step can carry a line of detail or its own controls.
 */
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'

const styles = stylex.create({ marker: { width: 20, flexShrink: 0 } })

export type StepState = 'done' | 'active' | 'failed' | 'todo'

export interface ChecklistStep {
  label: string
  state: StepState
  /** Under the label: a result, a reason, or controls for this step. */
  detail?: ReactNode
}

const STATE_WORDS: Record<StepState, string> = { done: 'Done', active: 'In progress', failed: 'Failed', todo: 'Waiting' }

function Marker({ state, number }: { state: StepState; number: number }) {
  if (state === 'done') return <Icon icon={CheckCircleIcon} color="success" size="md" />
  if (state === 'failed') return <Icon icon={XCircleIcon} color="error" size="md" />
  if (state === 'active') return <Spinner size="sm" aria-label="In progress" />
  return <Text type="supporting" color="placeholder" weight="medium">{number}</Text>
}

export function StepChecklist({ label, steps }: { label: string; steps: ChecklistStep[] }) {
  return (
    <Card padding={4}>
      <VStack gap={3} role="list" aria-label={label}>
        {steps.map((step, i) => (
          <VStack key={step.label} gap={1} role="listitem" aria-label={`${step.label}: ${STATE_WORDS[step.state]}`}>
            <HStack gap={3} vAlign="center">
              <HStack hAlign="center" vAlign="center" xstyle={styles.marker}>
                <Marker state={step.state} number={i + 1} />
              </HStack>
              <Text weight={step.state === 'todo' ? 'normal' : 'medium'} color={step.state === 'todo' ? 'placeholder' : 'primary'}>{step.label}</Text>
            </HStack>
            {step.detail !== undefined && (
              <HStack gap={3}>
                <HStack xstyle={styles.marker} />
                <VStack gap={2}>{step.detail}</VStack>
              </HStack>
            )}
          </VStack>
        ))}
      </VStack>
    </Card>
  )
}
