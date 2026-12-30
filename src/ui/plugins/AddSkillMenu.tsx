'use client'

/**
 * The ways to add a skill from the web: upload a .zip, import a GitHub
 * folder, or write one; in the desktop app also take one the person has on this
 * computer (into the library). Uploads and imports end in review (`onStaged`);
 * written skills are active at once (`onCreated`).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { FileInput } from '@astryxdesign/core/FileInput'
import { HStack } from '@astryxdesign/core/HStack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { ComputerSkill, InstalledSkill } from '@/api/types'
import { useOnThisComputer } from '@/ui/shared/choose-folder'
import { ComputerSkills } from './ComputerSkills'
import { SkillEditorDialog, type SkillDraft } from './SkillDialogs'

export interface AddSkillTarget {
  scope: 'library' | 'agent' | 'project'
  agentId?: string
  projectId?: string
}

const message = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

export function AddSkillMenu({ target, onStaged, onCreated }: {
  target: AddSkillTarget
  onStaged(skill: InstalledSkill): void
  onCreated(skill: InstalledSkill): void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [github, setGithub] = useState<{ repo: string; path: string; ref: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)

  const isHere = useOnThisComputer() && target.scope === 'library'
  const [own, setOwn] = useState<ComputerSkill[]>([])
  const [isPicking, setIsPicking] = useState(false)
  useEffect(() => {
    if (!isHere) return
    let live = true
    api.computerSkills().then((list) => { if (live) setOwn(list) }, () => {})
    return () => { live = false }
  }, [isHere, isPicking])

  const upload = async (picked: File | null) => {
    setFile(picked)
    if (!picked) return
    setError(null)
    setBusy(true)
    try {
      onStaged(await api.uploadSkill(picked, target.scope, target.agentId, target.projectId))
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
      setFile(null)
    }
  }

  const importFromGithub = async () => {
    if (!github) return
    setBusy(true)
    setError(null)
    try {
      onStaged(await api.importSkill({ repo: github.repo.trim(), path: github.path.trim(), ...(github.ref.trim() ? { ref: github.ref.trim() } : {}), ...target }))
      setGithub(null)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const save = async (draft: SkillDraft) => {
    setBusy(true)
    setEditorError(null)
    try {
      onCreated(await api.createSkill({ ...draft, ...target }))
      setEditing(false)
    } catch (e) {
      setEditorError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack gap={3}>
      {error && <Banner status="error" title={error} />}
      <HStack gap={2} vAlign="end" wrap="wrap">
        <FileInput label="Skill .zip" description="A folder with SKILL.md, zipped. Up to 5 MB." accept=".zip,application/zip" value={file} onChange={(v) => void upload(Array.isArray(v) ? (v[0] ?? null) : v)} isDisabled={busy} />
        <Button label="Import from GitHub" variant="secondary" onClick={() => setGithub({ repo: '', path: '', ref: '' })} />
        <Button label="Write a skill" variant="secondary" onClick={() => { setEditorError(null); setEditing(true) }} />
        {isHere && own.length > 0 && <Button label="From this computer" variant="secondary" onClick={() => setIsPicking(true)} />}
      </HStack>
      <FormDialog
        isOpen={github !== null}
        onClose={() => setGithub(null)}
        width={520}
        title="Import from GitHub"
        action={{ label: 'Import', onClick: () => void importFromGithub(), isLoading: busy, isDisabled: !github?.repo || !github?.path }}
      >
        {github && (
          <>
            <TextInput label="Repository" description="owner/name" value={github.repo} onChange={(repo) => setGithub({ ...github, repo })} isRequired />
            <TextInput label="Folder" description="Path to the skill folder, such as skills/pdf" value={github.path} onChange={(path) => setGithub({ ...github, path })} isRequired />
            <TextInput label="Branch or tag" description="Leave empty for the default branch." value={github.ref} onChange={(ref) => setGithub({ ...github, ref })} />
          </>
        )}
      </FormDialog>
      {isPicking && <ComputerSkills skills={own} onAdded={onCreated} onClose={() => setIsPicking(false)} />}
      {editing && <SkillEditorDialog isOpen onSave={(d) => void save(d)} onClose={() => setEditing(false)} error={editorError} busy={busy} />}
    </VStack>
  )
}
