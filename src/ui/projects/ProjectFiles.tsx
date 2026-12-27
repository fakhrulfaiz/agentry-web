'use client'

/** A project's files: every chat in the project can read them. Add (pick or drop), open, download, delete. */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowDownTrayIcon, DocumentIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { ProjectFile } from '@/api/types'
import { formatBytes } from '@/chat/attachments'
import { ago } from '@/ui/sandboxes/overview'
import { PanelSectionTitle } from './PanelSectionTitle'

const styles = stylex.create({
  drop: { display: 'flex', flexDirection: 'column', gap: 8, borderRadius: radiusVars['--radius-container'], outlineWidth: 2, outlineOffset: 6, outlineColor: colorVars['--color-accent'] },
  over: { outlineStyle: 'dashed' },
})

const message = (error: unknown): string => (error instanceof Error ? error.message : 'Something went wrong.')

/** Adds a file; when its name is taken, asks once and adds it again as the replacement. */
export function useAddToProject(onAdded: () => void) {
  const [taken, setTaken] = useState<{ name: string; retry: () => Promise<unknown>; done: () => void } | null>(null)
  const [busy, setBusy] = useState(false)
  const latest = useRef(onAdded)
  useEffect(() => { latest.current = onAdded })
  /** Resolves false when the person keeps the old file; a failure is thrown. */
  const add = useCallback(async (name: string, run: (replace: boolean) => Promise<unknown>): Promise<boolean> => {
    try {
      await run(false)
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'file_exists') throw error
      let failure: unknown
      const replaced = await new Promise<boolean>((resolve) => {
        let answered = false
        setTaken({
          name,
          retry: async () => { answered = true; await run(true).catch((e: unknown) => { failure = e }); resolve(true) },
          done: () => { if (!answered) resolve(false) },
        })
      })
      setTaken(null)
      if (failure !== undefined) throw failure
      if (!replaced) return false
    }
    latest.current()
    return true
  }, [])
  const dialog = (
    <AlertDialog
      isOpen={taken !== null}
      onOpenChange={(open) => { if (!open) taken?.done() }}
      title={`Replace ${taken?.name ?? 'file'}?`}
      description="The project already has a file with this name."
      actionLabel="Replace"
      onAction={() => { setBusy(true); void taken?.retry().finally(() => setBusy(false)) }}
      isActionLoading={busy}
      cancelLabel="Cancel"
    />
  )
  return { add, dialog }
}

export function ProjectFiles({ projectId, isReadOnly = false }: { projectId: string; isReadOnly?: boolean }) {
  const [files, setFiles] = useState<ProjectFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<ProjectFile | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      setFiles(await api.listProjectFiles(projectId))
    } catch (e) {
      setFiles((old) => old ?? [])
      setError(e instanceof ApiError && e.status === 404 ? 'Update the Agentry API to add files here.' : message(e))
    }
  }, [projectId])
  useEffect(() => { void load() }, [load])
  const { add, dialog } = useAddToProject(() => void load())

  const addAll = async (picked: readonly File[]) => {
    if (picked.length === 0 || adding !== null) return
    setError(null)
    const failed: string[] = []
    for (const file of picked) {
      setAdding(file.name)
      try {
        const uploaded = await api.uploadFile(file, () => undefined)
        await add(file.name, (replace) => api.addProjectFile(projectId, { file_id: uploaded.id }, replace))
      } catch (e) {
        failed.push(`${file.name}: ${message(e)}`)
      }
    }
    setAdding(null)
    if (failed.length > 0) setError(failed.join('\n'))
  }
  const remove = async () => {
    if (deleting === null) return
    setBusy(true)
    try {
      await api.deleteProjectFile(projectId, deleting.name)
      await load()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  return (
    <section
      aria-label="Files"
      {...stylex.props(styles.drop, over && styles.over)}
      onDragOver={(event) => {
        if (isReadOnly || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(event) => {
        if (isReadOnly || event.dataTransfer.files.length === 0) return
        event.preventDefault()
        setOver(false)
        void addAll([...event.dataTransfer.files])
      }}
    >
      <PanelSectionTitle
        title="Files"
        end={isReadOnly ? undefined : adding !== null ? <Spinner size="sm" aria-label={`Adding ${adding}`} /> : (
          <IconButton label="Add files" tooltip="Add files" size="sm" variant="ghost" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => picker.current?.click()} />
        )}
      />
      <input ref={picker} type="file" multiple hidden aria-label="Files to add" onChange={(event) => { const picked = [...(event.target.files ?? [])]; event.target.value = ''; void addAll(picked) }} />
      {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      {files !== null && files.length === 0 && error === null && <EmptyState title="No files yet" isCompact />}
      {files !== null && files.length > 0 && (
        <List density="compact" edge="outset" aria-label="Project files">
          {files.map((file) => (
            <ListItem
              key={file.name}
              label={file.name}
              description={`${formatBytes(file.bytes)} · ${ago(file.modified_at)}`}
              startContent={<Icon icon={DocumentIcon} size="sm" color="secondary" />}
              href={api.projectFileUrl(projectId, file.name)}
              target="_blank"
              endContent={
                <HStack gap={0}>
                  <IconButton label={`Download ${file.name}`} tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} href={`${api.projectFileUrl(projectId, file.name)}?download`} />
                  {!isReadOnly && <IconButton label={`Delete ${file.name}`} tooltip="Delete" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => setDeleting(file)} />}
                </HStack>
              }
            />
          ))}
        </List>
      )}
      {over && <Text type="supporting" color="secondary">Drop to add</Text>}
      {dialog}
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'file'}?`}
        description="The project’s chats can no longer read it. This cannot be undone."
        actionLabel="Delete"
        onAction={() => void remove()}
        isActionLoading={busy}
        cancelLabel="Cancel"
      />
    </section>
  )
}
