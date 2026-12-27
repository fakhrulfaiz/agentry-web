'use client'

/** The Workflows page: your workflows, and a new one with its trigger already on the canvas. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/VStack'
import { ClockIcon, PauseIcon, PlusIcon, RocketLaunchIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { WorkflowListEntry } from '@/api/types'
import { newNode } from '@/workflows/graph'
import { PUBLISH_WORDS, publishState } from '@/workflows/publish'
import { CardGrid, EntityCard, Fact } from '@/ui/cards/EntityCard'
import { WorkflowIcon } from '@/ui/icons/WorkflowIcon'
import { FormDialog } from '@/ui/shared/FormDialog'
import { PageTitle } from '@/ui/shared/PageTitle'
import { STATUS } from '@/ui/workflows/node-look'
import { explain } from '@/ui/workflows/use-workflow'
import { useCachedState } from '@/ui/page-cache'

const styles = stylex.create({
  // StyleX cannot read PAGE_PADDING from another file; keep the two alike.
  page: { width: '100%', maxWidth: 880, marginInline: 'auto', paddingBlockStart: 'clamp(1.5rem, 6vh, 3.5rem)', paddingBlockEnd: '4rem', paddingInline: '1rem' },
})

export function WorkflowsPage() {
  const router = useRouter()
  const [workflows, setWorkflows] = useCachedState<WorkflowListEntry[]>('workflows')
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<WorkflowListEntry | null>(null)

  const load = useCallback(async () => {
    try {
      setWorkflows((await api.listWorkflows()).data)
      setError(null)
    } catch (e) {
      setError(explain(e, 'Could not load workflows.'))
    }
  }, [])
  useEffect(() => void load(), [load])

  async function create() {
    setCreating(true)
    try {
      const made = await api.createWorkflow({ title: 'Untitled workflow', graph: { nodes: [newNode('trigger', { x: 0, y: 0 }, {})], edges: [] }, published: false })
      router.push(`/workflows/${made.id}`)
    } catch (e) {
      setError(explain(e, 'Could not create the workflow.'))
      setCreating(false)
    }
  }

  async function remove(workflow: WorkflowListEntry) {
    setDeleting(null)
    try {
      await api.deleteWorkflow(workflow.id)
      setWorkflows((before) => before && before.filter((w) => w.id !== workflow.id))
    } catch (e) {
      setError(explain(e, 'Could not delete the workflow.'))
    }
  }

  const newButton = <Button label="New workflow" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" size="sm" isLoading={creating} onClick={() => void create()} />

  return (
    <div {...stylex.props(styles.page)}>
      <VStack gap={4}>
        <HStack gap={3} vAlign="center">
          <StackItem size="fill"><PageTitle>Workflows</PageTitle></StackItem>
          {workflows !== null && workflows.length > 0 && newButton}
        </HStack>
        {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
        {workflows === null && error === null && (
          <VStack gap={3}><Skeleton height={44} index={0} /><Skeleton height={44} index={1} /></VStack>
        )}
        {workflows?.length === 0 && <EmptyState icon={<Icon icon={WorkflowIcon} size="lg" color="secondary" />} title="No workflows yet." actions={newButton} />}
        {workflows !== null && workflows.length > 0 && (
          <CardGrid label="Workflows" layout="rows">
            {workflows.map((workflow) => (
              <EntityCard
                key={workflow.id}
                href={`/workflows/${workflow.id}`}
                title={workflow.title}
                dimmed={workflow.paused === true || workflow.published === null}
                trailing={<MoreMenu label={`Options for ${workflow.title}`} size="sm" alignment="end" items={[{ label: 'Delete', variant: 'destructive', onClick: () => setDeleting(workflow) }]} />}
                footer={
                  <>
                    <Fact icon={<Icon icon={WorkflowIcon} size="sm" color="secondary" />}>{workflow.steps} {workflow.steps === 1 ? 'step' : 'steps'}</Fact>
                    <Fact icon={<Icon icon={ClockIcon} size="sm" color="secondary" />}>{workflow.last_run ? `${STATUS[workflow.last_run.status].words} ${new Date(workflow.last_run.at * 1000).toLocaleString()}` : 'Not run yet'}</Fact>
                    {workflow.paused && <Fact icon={<Icon icon={PauseIcon} size="sm" color="secondary" />}>Paused</Fact>}
                    <Fact icon={<Icon icon={RocketLaunchIcon} size="sm" color={publishState(workflow) === 'published' ? 'accent' : 'secondary'} />}>{PUBLISH_WORDS[publishState(workflow)]}</Fact>
                  </>
                }
              />
            ))}
          </CardGrid>
        )}
      </VStack>
      <FormDialog
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete “${deleting?.title ?? ''}”?`}
        note="Its runs are deleted too."
        action={{ label: 'Delete', variant: 'destructive', onClick: () => { if (deleting) void remove(deleting) } }}
      >
        {null}
      </FormDialog>
    </div>
  )
}
