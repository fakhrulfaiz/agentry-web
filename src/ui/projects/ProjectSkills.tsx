'use client'

/**
 * A project's own skills: every chat in the project gets them. Add (write, upload, GitHub), review what an
 * upload or import staged, open a skill's page, delete.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { TrashIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { InstalledSkill, SkillManifest } from '@/api/types'
import { announceSkillsChanged } from '@/skills/skills-store'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { AddSkillMenu } from '@/ui/plugins/AddSkillMenu'
import { SkillReviewDialog } from '@/ui/plugins/SkillDialogs'
import { skillVisual } from '@/ui/plugins/skill-visual'
import { FormDialog } from '@/ui/shared/FormDialog'
import { IconTile } from '@/ui/shared/IconTile'

const message = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

export function ProjectSkills({ projectId }: { projectId: string; projectName: string }) {
  const [skills, setSkills] = useState<InstalledSkill[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<SkillManifest | null>(null)
  const [deleting, setDeleting] = useState<InstalledSkill | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setSkills(await api.listInstalledSkills({ scope: 'project', projectId }))
    } catch (e) {
      setError(message(e))
    }
  }, [projectId])
  useEffect(() => { void load() }, [load])

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await run()
      announceSkillsChanged()
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const openReview = async (skill: InstalledSkill) => {
    try {
      setReview(await api.getSkill(skill.id))
    } catch (e) {
      setError(message(e))
    }
  }

  return (
    <VStack gap={4}>
      <AddSkillMenu target={{ scope: 'project', projectId }} onStaged={(s) => { void load(); void openReview(s) }} onCreated={() => { announceSkillsChanged(); void load() }} />
      {error && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      {skills !== null && skills.length === 0 ? (
        <EmptyState title="No skills in this project yet" />
      ) : (
        <CardGrid label="Project skills" layout="rows">
          {(skills ?? []).map((s) => {
            const visual = skillVisual({ name: s.name, kind: 'project' })
            return (
              <EntityCard
                key={s.id}
                href={s.status === 'active' ? `/plugins/skills/${encodeURIComponent(s.name)}` : undefined}
                title={s.name}
                leading={<IconTile icon={visual.icon} hue={visual.hue} />}
                trailing={
                  <>
                    {s.status === 'pending_review' && <Token label="Pending review" size="sm" color="yellow" />}
                    <IconButton label={`Delete ${s.name}`} tooltip="Delete" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => setDeleting(s)} />
                  </>
                }
              >
                <Text type="supporting" color="secondary" maxLines={2}>{s.description}</Text>
              </EntityCard>
            )
          })}
        </CardGrid>
      )}
      <SkillReviewDialog
        manifest={review}
        onInstall={() => review && void act(async () => { await api.activateSkill(review.skill.id); setReview(null) })}
        onDiscard={() => review && void act(async () => { await api.deleteSkill(review.skill.id); setReview(null) })}
        onClose={() => setReview(null)}
        busy={busy}
      />
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'skill'}?`}
        description="Its files are removed. This cannot be undone."
        actionLabel="Delete"
        onAction={() => deleting && void act(async () => { await api.deleteSkill(deleting.id); setDeleting(null) })}
        isActionLoading={busy}
        cancelLabel="Cancel"
      />
    </VStack>
  )
}

/** A project's Skills in a dialog (opened from the project's menu). */
export function ProjectSkillsDialog({ project, onClose }: { project: { id: string; name: string } | null; onClose(): void }) {
  return (
    <FormDialog isOpen={project !== null} onClose={onClose} width={640} title="Skills" subtitle={project?.name} hideCancel action={{ label: 'Done', onClick: onClose }}>
      {project && <ProjectSkills projectId={project.id} projectName={project.name} />}
    </FormDialog>
  )
}
