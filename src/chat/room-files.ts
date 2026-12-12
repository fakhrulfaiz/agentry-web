/** The files of a transcript's `files` line (`{ files: [{ path, description? }] }`), as artifact cards. Pure. */
import { contentTypeForName } from '@/artifacts/kind'
import type { Artifact } from '@/api/types'
import { artifactContentUrl } from '@/artifacts/artifact'

export function filesFromLine(text: string, sessionId: string): Artifact[] {
  let entries: unknown
  try { entries = (JSON.parse(text) as { files?: unknown }).files } catch { return [] }
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry: { path?: unknown; description?: unknown }) => {
    if (typeof entry?.path !== 'string' || entry.path === '') return []
    const { path } = entry
    const name = path.split('/').pop() ?? path
    return [{
      id: `${sessionId}:${path}`,
      name,
      path,
      size: 0,
      mime_type: contentTypeForName(name),
      session_id: sessionId,
      updated_at: '',
      content_url: artifactContentUrl(sessionId, path),
      ...(typeof entry.description === 'string' ? { description: entry.description } : {}),
    }]
  })
}
