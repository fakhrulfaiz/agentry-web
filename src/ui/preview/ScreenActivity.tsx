'use client'

/** What was done on this computer's screen, newest first, under the Screen view. */
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Icon } from '@astryxdesign/core/Icon'
import { List, ListItem } from '@astryxdesign/core/List'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { ScreenStep } from '@/api/types'
import { ago } from '@/ui/sandboxes/overview'

const EVERY_MS = 1_000

const styles = stylex.create({ scroll: { flexGrow: 1, minBlockSize: 0, overflowY: 'auto' } })

function Mark({ status }: { status: ScreenStep['status'] }) {
  if (status === 'running') return <Spinner size="sm" aria-label="In progress" />
  return (
    <HStack role="img" aria-label={status === 'done' ? 'Done' : 'Failed'}>
      <Icon icon={status === 'done' ? CheckCircleIcon : XCircleIcon} color={status === 'done' ? 'success' : 'error'} size="sm" />
    </HStack>
  )
}

export function ScreenActivity() {
  const [steps, setSteps] = useState<ScreenStep[]>([])
  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const read = async () => {
      if (document.visibilityState === 'visible') {
        const state = await api.getScreenState().catch(() => undefined)
        if (alive && state !== undefined) setSteps(state.activity ?? [])
      }
      if (alive) timer = window.setTimeout(() => void read(), EVERY_MS)
    }
    void read()
    return () => { alive = false; if (timer !== undefined) window.clearTimeout(timer) }
  }, [])
  if (steps.length === 0) return null
  return (
    <VStack gap={1} padding={2} xstyle={styles.scroll}>
      <Heading level={3}>Activity</Heading>
      <List density="compact">
        {steps.map((step) => (
          <ListItem key={step.id} label={step.label} startContent={<Mark status={step.status} />}
            endContent={<Text type="supporting" color="secondary">{ago(Math.floor(step.at / 1000))}</Text>} />
        ))}
      </List>
    </VStack>
  )
}
