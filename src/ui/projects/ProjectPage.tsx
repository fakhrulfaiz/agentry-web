'use client'

/**
 * A project: a message box for a new chat in it, its chats, and what all of them get (instructions, files, skills).
 * On a phone the four parts are tabs under the box.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import type { DropdownMenuOption } from '@astryxdesign/core/DropdownMenu'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError } from '@/api/client'
import type { OAIAgentSession, OAIProject } from '@/api/types'
import { NewChatIn } from '@/ui/chat/NewChat'
import { useCachedState } from '@/ui/page-cache'
import { ago } from '@/ui/sandboxes/overview'
import { PageSkeleton } from '@/ui/shared/PageSkeleton'
import { PageTitle } from '@/ui/shared/PageTitle'
import { sessionTitle } from '@/ui/shell/group'
import { DeleteProjectDialog, ProjectDialog } from '@/ui/shell/project-actions'
import { announceProjects, useProjectChanges } from '@/ui/shell/project-events'
import { SESSIONS_CHANGED } from '@/ui/shell/session-actions'
import { TopBar } from '@/ui/shell/TopBar'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { PanelSectionTitle } from './PanelSectionTitle'
import { ProjectFiles } from './ProjectFiles'
import { ProjectInstructions } from './ProjectInstructions'
import { ProjectSkills } from './ProjectSkills'

const PAGE = 30

const styles = stylex.create({
  scroll: { flexGrow: 1, minBlockSize: 0, overflowY: 'auto' },
  columns: {
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0, 1fr)', '@media (min-width: 1100px)': 'minmax(0, 1fr) 320px' },
    gap: 40,
    width: '100%',
    maxWidth: 1120,
    marginInline: 'auto',
    paddingInline: { default: 16, '@media (min-width: 768px)': 32 },
    paddingBlock: { default: 16, '@media (min-width: 768px)': 40 },
  },
  main: { minWidth: 0 },
  aside: {
    borderInlineStartWidth: { default: 0, '@media (min-width: 1100px)': 1 },
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: colorVars['--color-border'],
    paddingInlineStart: { default: 0, '@media (min-width: 1100px)': 32 },
  },
})

type Part = 'chats' | 'instructions' | 'files' | 'skills'

export function ProjectPage({ projectId }: { projectId: string }) {
  const isPhone = useIsPhone()
  const router = useRouter()
  const [project, setProject] = useCachedState<OAIProject>(`project.${projectId}`)
  const [failure, setFailure] = useState<string | null>(null)
  const [part, setPart] = useState<Part>('chats')
  const [isEditing, setEditing] = useState(false)
  const [isDeleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    try {
      setProject(await api.getProject(projectId))
      setFailure(null)
    } catch (e) {
      setFailure(e instanceof ApiError && e.status === 404 ? 'This project does not exist.' : e instanceof Error ? e.message : 'Something went wrong.')
    }
  }, [projectId, setProject])
  useEffect(() => { void load() }, [load])
  useProjectChanges(() => { if (!isDeleting) void load() })

  if (failure !== null) {
    return (
      <VStack xstyle={styles.scroll} padding={6}>
        <TopBar />
        <EmptyState title={failure} headingLevel={1} actions={<Button label="Try again" variant="secondary" onClick={() => { setFailure(null); void load() }} />} />
      </VStack>
    )
  }
  if (project === null) return <PageSkeleton label="Loading project" />

  const isArchived = project.archived_at !== null
  const change = (run: () => Promise<OAIProject>) => void run().then((next) => { setProject(next); announceProjects() }, (e: unknown) => setFailure(e instanceof Error ? e.message : 'Something went wrong.'))
  const menu: DropdownMenuOption[] = [
    ...(isArchived ? [{ label: 'Unarchive', onClick: () => change(() => api.unarchiveProject(project.id)) }] : [
      { label: 'Edit project', onClick: () => setEditing(true) },
      { label: project.pinned ? 'Unpin' : 'Pin', onClick: () => change(() => api.updateProject(project.id, { pinned: !project.pinned })) },
      { label: 'Archive', onClick: () => change(() => api.archiveProject(project.id)) },
    ]),
    { label: 'Delete', variant: 'destructive', onClick: () => setDeleting(true) },
  ]
  const parts: Record<Part, ReactNode> = {
    chats: <ProjectChats projectId={project.id} hasTitle={!isPhone} />,
    instructions: <ProjectInstructions project={project} onSaved={setProject} isReadOnly={isArchived} />,
    files: <ProjectFiles projectId={project.id} isReadOnly={isArchived} />,
    skills: (
      <VStack as="section" aria-label="Skills" gap={2}>
        <ProjectSkills projectId={project.id} isReadOnly={isArchived} />
      </VStack>
    ),
  }

  const page = (composer: ReactNode) => (
    <>
      {isPhone && <TopBar title={<Heading level={4} accessibilityLevel={1} maxLines={1}>{project.name}</Heading>} menu={menu} />}
      <div {...stylex.props(styles.scroll)} data-testid="project-page">
        <div {...stylex.props(styles.columns)}>
          <VStack gap={6} xstyle={styles.main}>
            {!isPhone && (
              <HStack gap={2} vAlign="center">
                <StackItem size="fill"><PageTitle maxLines={1}>{project.name}</PageTitle></StackItem>
                <MoreMenu label="Project options" items={menu} alignment="end" />
              </HStack>
            )}
            {isArchived ? <Banner status="info" title="This project is archived." /> : composer}
            {isPhone ? (
              <>
                <TabList value={part} onChange={(next) => setPart(next as Part)} layout="fill" hasDivider>
                  <Tab value="chats" label="Chats" />
                  <Tab value="instructions" label="Instructions" />
                  <Tab value="files" label="Files" />
                  <Tab value="skills" label="Skills" />
                </TabList>
                {parts[part]}
              </>
            ) : parts.chats}
          </VStack>
          {!isPhone && <VStack as="aside" aria-label="For every chat in this project" gap={8} xstyle={styles.aside}>{parts.instructions}{parts.files}{parts.skills}</VStack>}
        </div>
      </div>
      <ProjectDialog project={project} isOpen={isEditing} onClose={() => setEditing(false)} />
      <DeleteProjectDialog project={isDeleting ? project : null} onClose={() => setDeleting(false)} onDeleted={() => router.push('/')} />
    </>
  )
  return <NewChatIn projectId={project.id} render={page} />
}

function ProjectChats({ projectId, hasTitle }: { projectId: string; hasTitle: boolean }) {
  const [chats, setChats] = useCachedState<OAIAgentSession[]>(`project.${projectId}.chats`)
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (after?: string) => {
    try {
      const page = await api.listSessions({ projectId, limit: PAGE, ...(after ? { after } : {}) })
      setChats((old) => (after && old ? [...old, ...page.data.filter((chat) => !old.some((one) => one.id === chat.id))] : page.data))
      setCursor(page.has_more ? (page.last_id ?? null) : null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }, [projectId, setChats])
  useEffect(() => {
    void load()
    const again = () => void load()
    window.addEventListener(SESSIONS_CHANGED, again)
    return () => window.removeEventListener(SESSIONS_CHANGED, again)
  }, [load])

  return (
    <VStack as="section" aria-label="Chats" gap={2}>
      {hasTitle && <PanelSectionTitle title="Chats" />}
      {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
      {chats !== null && chats.length === 0 && error === null && <EmptyState title="No chats yet" isCompact />}
      {chats !== null && chats.length > 0 && (
        <List hasDividers edge="outset" aria-label="Chats in this project">
          {chats.map((chat) => <ListItem key={chat.id} label={sessionTitle(chat)} description={ago(chat.last_active_at)} href={`/c/${encodeURIComponent(chat.id)}`} />)}
        </List>
      )}
      {cursor !== null && <HStack hAlign="center"><Button label="More" size="sm" variant="ghost" onClick={() => void load(cursor)} /></HStack>}
    </VStack>
  )
}
