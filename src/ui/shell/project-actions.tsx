'use client'

/**
 * Project management dialogs and the chat-to-Project move action shared by the
 * sidebar rows. Like `session-actions`, every successful change is broadcast on
 * `window` (`PROJECTS_CHANGED` for Projects, `SESSIONS_CHANGED` for a moved
 * chat) so all open views reload. A failed move reports an error toast.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { FolderIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { OAIAgent, OAIEnvironmentConfig, OAIProject, SandboxEnvironment } from '@/api/types'
import { CHOOSE_FOLDER, chooseFolder, chooseFolderEntry, chooseFolderOffered, DEFAULT_FOLDER, pickable } from '@/ui/shared/choose-folder'
import { FolderPicker } from '@/ui/shared/FolderPicker'
import { normalizeWorkspaceFolder } from '@/ui/sandboxes/workspace-folder'
import { announceProjects } from './project-events'
import { announceSessions, type SessionRef } from './session-actions'
import { useInDesktopApp } from '@/ui/shared/choose-folder'

type MoveSession = SessionRef & { project_id?: string | null }

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
}

/** Moves a chat into a Project, or to Unfiled with `null`; resolves to whether it worked. */
export function useSessionMove(): (session: MoveSession, projectId: string | null) => Promise<boolean> {
  const toast = useToast()
  return useCallback(
    async (session, projectId) => {
      try {
        await api.setSessionProject(session.id, projectId)
        announceSessions()
        return true
      } catch (error) {
        if (isSignedOut(error)) {
          window.location.assign('/login')
          return false
        }
        toast({ type: 'error', body: errorText(error), uniqueID: `move-${session.id}` })
        return false
      }
    },
    [toast],
  )
}

/** Create (`project` is null) or edit a Project's name, defaults and pinned flag. */
export function ProjectDialog({ project, isOpen, onClose }: { project: OAIProject | null; isOpen: boolean; onClose(): void }) {
  const inApp = useInDesktopApp()
  const [name, setName] = useState('')
  const [agentId, setAgentId] = useState('')
  const [environmentId, setEnvironmentId] = useState('')
  const [folder, setFolder] = useState('')
  const [folderError, setFolderError] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [agents, setAgents] = useState<OAIAgent[]>([])
  const [environments, setEnvironments] = useState<SandboxEnvironment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setName(project?.name ?? '')
    setAgentId(project?.agent_id ?? '')
    const current = project?.environment as { environment_id?: unknown; directory?: unknown } | null | undefined
    setEnvironmentId(current && typeof current.environment_id === 'string' ? current.environment_id : '')
    setFolder(current && typeof current.directory === 'string' ? current.directory : '')
    setFolderError(null)
    setPinned(project?.pinned ?? false)
    setError(null)
  }, [project])

  useEffect(() => {
    if (!isOpen) return
    Promise.resolve()
      .then(() => api.listAgents())
      .then((list) => setAgents(list.data), () => undefined)
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => setEnvironments(pickable(list.data)), () => undefined)
  }, [isOpen])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Enter a name.')
      return
    }
    const cleaned = environmentId ? normalizeWorkspaceFolder(folder) : { value: '' }
    if ('error' in cleaned) {
      setFolderError(cleaned.error)
      return
    }
    setSaving(true)
    try {
      const environment: OAIEnvironmentConfig | null = environmentId ? { type: 'sandbox', environment_id: environmentId, ...(cleaned.value ? { directory: cleaned.value } : {}) } : null
      const params = { name: trimmed, agent_id: agentId || null, environment, pinned }
      if (project) await api.updateProject(project.id, params)
      else await api.createProject(params)
      announceProjects()
      onClose()
    } catch (e) {
      if (isSignedOut(e)) window.location.assign('/login')
      setError(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={project ? 'Edit project' : 'New project'}
      onSubmit={save}
      action={{ label: 'Save', isLoading: saving }}
    >
      <TextInput
        label="Name"
        value={name}
        onChange={(value) => {
          setName(value)
          setError(null)
        }}
        hasAutoFocus
        status={error ? { type: 'error', message: error } : undefined}
        statusVariant="detached"
      />
      <Selector
        label="Default agent"
        value={agentId}
        onChange={(value) => setAgentId(value ?? '')}
        options={[
          { value: '', label: 'Default agent' },
          ...agents.map((agent) => ({ value: agent.id, label: agent.name || 'Unnamed agent' })),
        ]}
      />
      <Selector
        label={inApp ? 'Works in' : 'Sandbox'}
        value={environmentId}
        onChange={(value) => {
          if (value === CHOOSE_FOLDER) {
            void chooseFolder().then((chosen) => {
              if ('environment' in chosen) {
                setEnvironments((list) => [...list.filter((e) => e.id !== chosen.environment.id), chosen.environment])
                setFolder('')
                setFolderError(null)
                setEnvironmentId(chosen.environment.id)
              } else if ('error' in chosen) setError(chosen.error)
            })
            return
          }
          // A folder belongs to one environment's workspace.
          if ((value ?? '') !== environmentId) setFolder('')
          setFolderError(null)
          setEnvironmentId(value ?? '')
        }}
        options={[
          { value: '', label: inApp ? 'Default folder' : 'None' },
          ...environments.filter((environment) => environment.id !== DEFAULT_FOLDER || environmentId === DEFAULT_FOLDER).map((environment) => ({ value: environment.id, label: environment.name || 'Untitled sandbox' })),
          ...(chooseFolderOffered(environments) ? [{ value: CHOOSE_FOLDER, label: chooseFolderEntry.name }] : []),
        ]}
      />
      {environmentId && (
        <VStack gap={1}>
          <Text type="label">Folder</Text>
          <HStack gap={2}>
            <Button
              label={folder ? `/workspace/${folder}` : 'Whole workspace'}
              icon={<Icon icon={FolderIcon} />}
              onClick={() => setPickerOpen(true)}
            />
            {folder && (
              <IconButton
                label="Clear folder"
                icon={<Icon icon={XMarkIcon} />}
                variant="ghost"
                onClick={() => {
                  setFolder('')
                  setFolderError(null)
                }}
              />
            )}
          </HStack>
          <Text type="supporting" color="secondary">Inside /workspace. Created if missing.</Text>
          {folderError && <Text type="supporting" role="alert">{folderError}</Text>}
          <FolderPicker
            rootLabel="/workspace"
            emptyChoiceLabel="Use whole workspace"
            allowNewFolder
            validate={(path) => ('error' in normalizeWorkspaceFolder(path) ? (normalizeWorkspaceFolder(path) as { error: string }).error : null)}
            listFolders={async (path) => (await api.listEnvironmentFolders(environmentId, path)).data}
            value={folder}
            isOpen={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onChoose={(chosen) => {
              setFolder(chosen)
              setFolderError(null)
              setPickerOpen(false)
            }}
          />
        </VStack>
      )}
      <Switch label="Pinned" value={pinned} onChange={setPinned} />
    </FormDialog>
  )
}

/** Moves a chat to one of the active Projects, or back to Unfiled. */
export function MoveProjectDialog({
  session,
  projects,
  onClose,
}: {
  session: MoveSession | null
  projects: OAIProject[]
  onClose(): void
}) {
  const move = useSessionMove()
  const [target, setTarget] = useState('')

  useEffect(() => {
    if (!session) return
    // Only an active Project can receive a chat. An archived (or otherwise
    // unavailable) current target starts as Unfiled, matching the options.
    const available = projects.some((project) => project.id === session.project_id && project.status === 'active')
    setTarget(available ? (session.project_id ?? '') : '')
  }, [session, projects])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!session) return
    if (await move(session, target || null)) onClose()
  }

  return (
    <FormDialog isOpen={session !== null} onClose={onClose} width={440} title="Move to project" onSubmit={save} action={{ label: 'Save' }}>
      <Selector
        label="Project"
        value={target}
        onChange={(value) => setTarget(value ?? '')}
        options={[
          { value: '', label: 'Unfiled' },
          ...projects.filter((project) => project.status === 'active').map((project) => ({ value: project.id, label: project.name })),
        ]}
      />
    </FormDialog>
  )
}

/** Confirms an irreversible Project deletion, like the chat DeleteDialog. */
export function DeleteProjectDialog({ project, onClose, onDeleted }: { project: OAIProject | null; onClose(): void; onDeleted?(): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [files, setFiles] = useState(0)
  useEffect(() => {
    setError(null)
    setFiles(0)
    if (project === null) return
    let alive = true
    // An older API has no project files: the count stays 0.
    api.listProjectFiles(project.id).then((list) => { if (alive) setFiles(list.length) }, () => undefined)
    return () => { alive = false }
  }, [project])

  async function remove() {
    if (!project || busy) return
    setBusy(true)
    try {
      await api.deleteProject(project.id)
      announceProjects()
      announceSessions()
      onClose()
      onDeleted?.()
    } catch (e) {
      if (isSignedOut(e)) {
        window.location.assign('/login')
        return
      }
      // Only an API older than this app still refuses a project with chats.
      setError(e instanceof ApiError && e.code === 'project_has_sessions' ? `“${project.name}” still has chats. Move its chats out first, or archive it.` : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog
      isOpen={project !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Delete project?"
      description={error ?? `“${project?.name ?? ''}” will be permanently deleted${files === 0 ? '' : files === 1 ? ' with its file' : ` with its ${files} files`}. Its chats stay, outside any project.`}
      actionLabel="Delete"
      onAction={() => void remove()}
      isActionLoading={busy}
    />
  )
}

/** Archived Projects and their Unarchive actions, opened from the sidebar. */
export function ArchivedProjectsDialog({ isOpen, onClose }: { isOpen: boolean; onClose(): void }) {
  const toast = useToast()
  const [items, setItems] = useState<OAIProject[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      // Archived Projects can span pages; follow the cursor like the active list.
      const all: OAIProject[] = []
      let after: string | undefined
      for (;;) {
        const page = await api.listProjects({ status: 'archived', ...(after ? { after } : {}) })
        all.push(...page.data)
        if (!page.has_more || !page.last_id || page.last_id === after) break
        after = page.last_id
      }
      setItems(all.filter((project) => project.status === 'archived'))
      setError(null)
    } catch (e) {
      if (isSignedOut(e)) window.location.assign('/login')
      else setError(errorText(e))
    }
  }, [])

  useEffect(() => {
    if (isOpen) void load()
  }, [isOpen, load])

  async function unarchive(project: OAIProject) {
    try {
      await api.unarchiveProject(project.id)
      announceProjects()
      await load()
    } catch (e) {
      if (isSignedOut(e)) window.location.assign('/login')
      else toast({ type: 'error', body: errorText(e), uniqueID: `unarchive-${project.id}` })
    }
  }

  return (
    <Dialog isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogHeader title="Archived projects" onOpenChange={(open) => !open && onClose()} />
      <VStack gap={2}>
        {error && <Text type="supporting">{error}</Text>}
        {items.length === 0 && !error && <Text type="supporting">No archived projects.</Text>}
        {items.map((project) => (
          <HStack key={project.id} gap={2} hAlign="between">
            <Text>{project.name}</Text>
            <Button label="Unarchive" size="sm" onClick={() => void unarchive(project)} />
          </HStack>
        ))}
        <HStack gap={2} hAlign="end">
          <Button label="Close" variant="ghost" onClick={onClose} />
        </HStack>
      </VStack>
    </Dialog>
  )
}
