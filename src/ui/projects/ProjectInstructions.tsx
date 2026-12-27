'use client'

/** What every chat in the project is told: the text, and a pencil that turns it into a field. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { VStack } from '@astryxdesign/core/VStack'
import { PencilSquareIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import { api } from '@/api/client'
import type { OAIProject } from '@/api/types'
import { announceProjects } from '@/ui/shell/project-events'
import { PanelSectionTitle } from './PanelSectionTitle'

/** The API's limit. */
const LIMIT = 20_000

const styles = stylex.create({
  text: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxBlockSize: 280, overflowY: 'auto' },
})

export function ProjectInstructions({ project, onSaved, isReadOnly = false }: { project: OAIProject; onSaved(project: OAIProject): void; isReadOnly?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const text = project.instructions ?? ''

  const save = async () => {
    if (draft === null || saving) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await api.updateProject(project.id, { instructions: draft.trim() === '' ? null : draft }))
      announceProjects()
      setDraft(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <VStack as="section" aria-label="Instructions" gap={2}>
      <PanelSectionTitle
        title="Instructions"
        end={draft === null && !isReadOnly ? <IconButton label="Edit instructions" tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilSquareIcon} size="sm" />} onClick={() => setDraft(text)} /> : undefined}
      />
      {draft === null ? (
        text === '' ? <Text type="supporting" color="secondary">None yet</Text> : <Text xstyle={styles.text}>{text}</Text>
      ) : (
        <>
          <TextArea label="Instructions" isLabelHidden hasAutoFocus rows={8} maxLength={LIMIT} value={draft} onChange={setDraft} {...(error === null ? {} : { status: { type: 'error' as const, message: error } })} />
          <HStack gap={2} hAlign="end">
            <Button label="Cancel" size="sm" variant="ghost" isDisabled={saving} onClick={() => { setDraft(null); setError(null) }} />
            <Button label="Save" size="sm" isLoading={saving} isDisabled={draft === text || draft.length > LIMIT} onClick={() => void save()} />
          </HStack>
        </>
      )}
    </VStack>
  )
}
