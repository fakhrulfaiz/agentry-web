'use client'

/**
 * Dialogs for skills: review a staged skill (files, SKILL.md, scripts
 * warning) before installing it, and write or edit a one-file skill.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { FormDialog } from '@/ui/shared/FormDialog'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import type { SkillManifest } from '@/api/types'
import { Markdown } from '@/ui/chat/Markdown'

/** Bytes as a short size. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** `SKILL.md` without its frontmatter. */
const bodyOf = (text: string): string => text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/u, '')

export function SkillReviewDialog({ manifest, onInstall, onDiscard, onClose, busy }: {
  manifest: SkillManifest | null
  onInstall(): void
  onDiscard(): void
  onClose(): void
  busy?: boolean
}) {
  const skill = manifest?.skill
  return (
    <FormDialog
      isOpen={manifest !== null}
      onClose={onClose}
      width={720}
      title={skill ? `Review ${skill.name}` : 'Review skill'}
      subtitle={skill?.description}
      cancel={{ label: 'Discard', onClick: onDiscard }}
      isBusy={busy}
      action={{ label: 'Install', onClick: onInstall, isLoading: busy }}
    >
      {manifest && skill && (
        <>
      {skill.has_scripts && (
        <Banner status="warning" title="This skill includes scripts that run in your agent's sandbox." description="Install it only if you trust where it came from." />
      )}
      {skill.origin && (
        <Text type="supporting" color="secondary">
          From {skill.origin.repo}/{skill.origin.path} at {skill.origin.commit.slice(0, 7)}
        </Text>
      )}
      <List density="compact" hasDividers header={<Text weight="medium">Files</Text>}>
        {manifest.files.map((f) => (
          <ListItem key={f.path} label={f.path} endContent={<Text type="supporting" color="secondary">{formatSize(f.bytes)}</Text>} />
        ))}
      </List>
      <VStack gap={2}>
        <Text weight="medium">SKILL.md</Text>
        <Markdown text={bodyOf(manifest.skill_md)} />
      </VStack>
        </>
      )}
    </FormDialog>
  )
}

export interface SkillDraft {
  name: string
  description: string
  body: string
}

export function SkillEditorDialog({ isOpen, initial, onSave, onClose, error, busy, actionLabel = 'Save skill' }: {
  isOpen: boolean
  /** Editing keeps the name fixed. */
  initial?: SkillDraft
  onSave(draft: SkillDraft): void
  onClose(): void
  error?: string | null
  busy?: boolean
  /** The footer button's text; defaults to "Save skill". */
  actionLabel?: string
}) {
  const [draft, setDraft] = useState<SkillDraft>(initial ?? { name: '', description: '', body: '' })
  const set = (patch: Partial<SkillDraft>) => setDraft((d) => ({ ...d, ...patch }))
  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      width={640}
      title={initial ? `Edit ${initial.name}` : 'Write a skill'}
      subtitle="A skill is a set of instructions your agents load when a task needs it."
      action={{ label: actionLabel, onClick: () => onSave(draft), isLoading: busy, isDisabled: !draft.name || !draft.description || !draft.body }}
    >
      {error && <Banner status="error" title={error} />}
      <TextInput label="Name" description="Lowercase words joined by hyphens, such as weekly-report." value={draft.name} onChange={(name) => set({ name })} isDisabled={initial !== undefined} isRequired />
      <TextInput label="Description" description="When an agent should use it." value={draft.description} onChange={(description) => set({ description })} isRequired />
      <TextArea label="Instructions" description="Markdown." rows={12} value={draft.body} onChange={(body) => set({ body })} isRequired />
    </FormDialog>
  )
}
