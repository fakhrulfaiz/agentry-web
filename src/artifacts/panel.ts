/** What the Artifacts page and its section panel share: the kinds, what the page found, and what the panel selected. */
export type ArtifactFilter = 'all' | 'docs' | 'slides' | 'websites' | 'sheets' | 'other'

export const ARTIFACT_FILTERS: { id: ArtifactFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'docs', label: 'Docs' },
  { id: 'slides', label: 'Slides' },
  { id: 'websites', label: 'Websites' },
  { id: 'sheets', label: 'Sheets' },
  { id: 'other', label: 'Other' },
]

/** The page's count of what it loaded, by kind and by project then chat (`null` project: not in one). */
export interface ArtifactsFeed {
  total: number
  kinds: Record<ArtifactFilter, number>
  projects: { id: string | null; count: number; chats: { id: string; title: string; count: number }[] }[]
}

/** The panel's choice; the page shows what matches every part that is set. */
export interface ArtifactsSelection {
  kind: ArtifactFilter
  /** A project id, `'none'` for chats outside any project, or `null` for all. */
  project: string | null
  chat: string | null
}

export const ARTIFACTS_NO_SELECTION: ArtifactsSelection = { kind: 'all', project: null, chat: null }
export const NO_PROJECT = 'none'

/** The feed of rows that each carry the kind, the project and the chat they came from. */
export function artifactsFeed(rows: readonly { kind: Exclude<ArtifactFilter, 'all'>; projectId: string | null; chatId: string; chatTitle: string }[]): ArtifactsFeed {
  const kinds: Record<ArtifactFilter, number> = { all: rows.length, docs: 0, slides: 0, websites: 0, sheets: 0, other: 0 }
  const projects = new Map<string | null, { id: string | null; count: number; chats: Map<string, { id: string; title: string; count: number }> }>()
  for (const row of rows) {
    kinds[row.kind] += 1
    const project = projects.get(row.projectId) ?? { id: row.projectId, count: 0, chats: new Map() }
    project.count += 1
    const chat = project.chats.get(row.chatId) ?? { id: row.chatId, title: row.chatTitle, count: 0 }
    chat.count += 1
    project.chats.set(row.chatId, chat)
    projects.set(row.projectId, project)
  }
  return {
    total: rows.length,
    kinds,
    projects: [...projects.values()].map((project) => ({ id: project.id, count: project.count, chats: [...project.chats.values()] })),
  }
}
