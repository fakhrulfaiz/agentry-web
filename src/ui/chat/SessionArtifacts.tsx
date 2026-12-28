'use client'

/**
 * claude.ai-style file cards at the end of the chat (like Claude Code's
 * trailing attachments): the files the agent delivered with `present` in this chat
 * (`GET /agents/sessions/{id}/deliverables`, re-read whenever the chat goes
 * idle). Clicking a card opens the shared preview dialog with its Download.
 * Each delivery names the turn whose `present` call made it (`turn_id`), so the
 * conversation shows a turn's files right after that turn.
 */
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Text } from '@astryxdesign/core/Text'
import { useToast } from '@astryxdesign/core/Toast'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import {
  ArrowDownTrayIcon,
  CodeBracketIcon,
  DocumentIcon,
  DocumentTextIcon,
  PresentationChartBarIcon,
  TableCellsIcon,
  FilmIcon,
  FolderPlusIcon,
} from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from 'react'
import { api } from '@/api/client'
import type { Artifact } from '@/api/types'
import { artifactContentUrl, deliverableEntries } from '@/artifacts/artifact'
import { artifactKind, artifactUrl, contentTypeForName, previewMode, type ArtifactKind } from '@/artifacts/kind'
import { isPageFile } from '@/preview/html-page'
import { PageCards } from './PageCards'
import { usePreviewPanel } from '@/preview/store'
import { useAddToProject } from '@/ui/projects/ProjectFiles'
import { useChatProject } from './chat-project'

type IconType = ComponentType<SVGProps<SVGSVGElement>>

const KIND_LABEL: Record<ArtifactKind, string> = {
  doc: 'Document',
  slides: 'Presentation',
  sheet: 'Spreadsheet',
  pdf: 'PDF',
  code: 'Code',
  video: 'Video',
  other: 'File',
}

const KIND_ICON: Record<ArtifactKind, IconType> = {
  doc: DocumentTextIcon,
  slides: PresentationChartBarIcon,
  sheet: TableCellsIcon,
  pdf: DocumentIcon,
  code: CodeBracketIcon,
  video: FilmIcon,
  other: DocumentIcon,
}

const styles = stylex.create({
  grid: {
    display: 'grid',
    gap: 8,
    gridTemplateColumns: { default: 'minmax(0, 1fr)', '@media (min-width: 640px)': 'repeat(2, minmax(0, 1fr))' },
    maxWidth: 560,
    listStyle: 'none',
    margin: 0,
    padding: 0,
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    paddingInlineEnd: 8,
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-overlay-hover'] },
  },
  open: {
    all: 'unset',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
    padding: 12,
    cursor: 'pointer',
    textAlign: 'start',
    borderRadius: radiusVars['--radius-container'],
    outlineStyle: { default: 'none', ':focus-visible': 'solid' },
    outlineWidth: 2,
    outlineColor: colorVars['--color-accent'],
  },
  tile: {
    flexShrink: 0,
    width: 40,
    height: 40,
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    borderRadius: radiusVars['--radius-inner'],
    backgroundColor: colorVars['--color-background-muted'],
  },
  thumb: { width: '100%', height: '100%', objectFit: 'cover' },
  text: { minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' },
})

/** One file card: icon or image thumbnail, name and type, a download button. Shared with the files on user messages. */
export function FileCard({ artifact, onOpen, end }: { artifact: Artifact; onOpen: () => void; /** One more action before Download. */ end?: ReactNode }) {
  const kind = artifactKind(artifact)
  const ext = artifact.name.includes('.') ? artifact.name.split('.').pop()!.toUpperCase() : ''
  return (
    <li {...stylex.props(styles.card)} data-testid="chat-artifact-card">
      <button type="button" aria-label={`File ${artifact.name}`} onClick={onOpen} {...stylex.props(styles.open)}>
        <span {...stylex.props(styles.tile)}>
          {previewMode(artifact) === 'image' ? (
            // eslint-disable-next-line @next/next/no-img-element -- BFF bytes; next/image does not apply
            <img src={artifactUrl(artifact)} alt="" loading="lazy" {...stylex.props(styles.thumb)} />
          ) : (
            <Icon icon={KIND_ICON[kind]} size="md" />
          )}
        </span>
        <span {...stylex.props(styles.text)}>
          <Text weight="medium" maxLines={1}>
            {artifact.name}
          </Text>
          <Text type="supporting" color="secondary" maxLines={1}>
            {artifact.description ?? (ext ? `${KIND_LABEL[kind]} · ${ext}` : KIND_LABEL[kind])}
          </Text>
        </span>
      </button>
      {end}
      <Button
        label={`Download ${artifact.name}`}
        variant="ghost"
        size="sm"
        isIconOnly
        icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
        href={artifactUrl(artifact, true)}
      />
    </li>
  )
}

/** The files the agent delivered in this chat, grouped by the turn whose `present` call delivered them. */
export interface SessionDeliverables {
  /** Every file, newest first. */
  all: Artifact[]
  /** By `turn_id`, in delivery order ('' for deliveries without one). */
  byTurn: ReadonlyMap<string, Artifact[]>
}

const NONE: SessionDeliverables = { all: [], byTurn: new Map() }

/** `idle` is false while a turn runs; the list is re-read each time it turns true again. */
export function useSessionDeliverables(sessionId: string | null, enabled: boolean, idle = true): SessionDeliverables {
  const [files, setFiles] = useState<SessionDeliverables>(NONE)

  const load = useCallback(async () => {
    if (!sessionId) return
    try {
      const list = await api.listSessionDeliverables(sessionId)
      const turnOf = new Map(list.data.map((entry) => [entry.path, entry.turn_id]))
      const delivered = deliverableEntries(list).map((entry): Artifact & { turnId?: string } => {
        const name = entry.path.split('/').pop() ?? entry.path
        const turnId = turnOf.get(entry.path)
        return {
          id: `${sessionId}:${entry.path}`,
          name,
          path: entry.path,
          size: entry.size ?? 0,
          mime_type: contentTypeForName(name),
          session_id: sessionId,
          updated_at: entry.last_modified ?? '',
          content_url: artifactContentUrl(sessionId, entry.path),
          ...(entry.description ? { description: entry.description } : {}),
          ...(turnId ? { turnId } : {}),
        }
      })
      const byTurn = new Map<string, Artifact[]>()
      // A delivery without a turn id (an older backend) is filed under '', which matches no turn: shown last.
      for (const { turnId = '', ...artifact } of delivered) byTurn.set(turnId, [...(byTurn.get(turnId) ?? []), artifact])
      const all = delivered.map(({ turnId: _turnId, ...artifact }) => artifact).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
      setFiles({ all, byTurn })
    } catch {
      // A session without a workspace, or a fetch hiccup: no cards, silently.
      setFiles(NONE)
    }
  }, [sessionId])

  useEffect(() => {
    // Files only change when a turn runs; reload on every return to idle.
    if (enabled && idle) void load()
  }, [enabled, idle, load])

  return enabled ? files : NONE
}

/** A grid of delivered file cards; clicking one opens it in the side panel. */
export function DeliveredFiles({ files, label = 'Files in this chat', onOpen }: {
  files: readonly Artifact[]
  label?: string
  /** Opens a file somewhere else than the workspace panel. */
  onOpen?: ((artifact: Artifact) => void) | undefined
}) {
  const { actions } = usePreviewPanel()
  const project = useChatProject()
  const toast = useToast()
  const { add, dialog } = useAddToProject(() => undefined)
  const addToProject = (artifact: Artifact) => {
    if (project === null) return
    add(artifact.name, (replace) => api.addProjectFile(project.projectId, { session_id: project.sessionId, path: artifact.path }, replace)).then(
      (added) => { if (added) toast({ body: `${artifact.name} is in the project’s files.`, uniqueID: 'project-file' }) },
      (e: unknown) => toast({ type: 'error', body: e instanceof Error ? e.message : 'Something went wrong.', uniqueID: 'project-file' }),
    )
  }
  if (files.length === 0) return null
  // A page is shown as one; several of one site (or without a chat) stay files.
  const pages = files.filter((f) => isPageFile(f.path) && f.session_id !== undefined)
  return (
    <>
    {pages.length > 0 && <PageCards sessionId={pages[0]!.session_id!} paths={pages.map((f) => f.path)} onOpen={onOpen === undefined ? undefined : (path) => onOpen(pages.find((f) => f.path === path)!)} />}
    <ul {...stylex.props(styles.grid)} aria-label={label} data-testid="chat-artifacts">
      {files.map((artifact) => (
        <FileCard key={artifact.id} artifact={artifact} onOpen={() => onOpen === undefined ? actions.openFile(artifact.path) : onOpen(artifact)}
          end={project === null ? undefined : <Button label={`Add ${artifact.name} to the project`} tooltip="Add to project" variant="ghost" size="sm" isIconOnly icon={<Icon icon={FolderPlusIcon} size="sm" />} onClick={() => addToProject(artifact)} />}
        />
      ))}
    </ul>
    {dialog}
    </>
  )
}

/** Every delivered file of the chat in one grid (newest first). The conversation places them per turn instead. */
export function SessionArtifacts({ sessionId, enabled, idle = true }: { sessionId: string; enabled: boolean; idle?: boolean }) {
  const { all } = useSessionDeliverables(sessionId, enabled, idle)
  return <DeliveredFiles files={all} />
}
