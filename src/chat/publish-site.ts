/** Reading a `publish_site` tool result from a tool view. Pure; no UI. */
import { shownToolName } from './screen-tools'
import type { PublishDestination, PublishSiteResult } from '@/api/types'
import { hostName } from '@/publish/hosts'
import type { MessageView } from './reducer'

type ToolView = Extract<MessageView, { kind: 'tool' }>

export const PUBLISH_SITE = 'publish_site'

export function isPublishSite(view: MessageView): view is ToolView {
  return view.kind === 'tool' && shownToolName(view.name) === PUBLISH_SITE
}

function object(value: unknown): Record<string, unknown> | undefined {
  let v = value
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { return undefined }
  }
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
}

/** The result of a finished call, or null while it runs, failed, or answered something else (show the normal tool card). */
export function publishResultOf(view: ToolView): PublishSiteResult | null {
  return view.status === 'done' ? publishResult(view.output) : null
}

/** A `publish_site` answer (an object or its JSON), or null when it names no address. */
export function publishResult(output: unknown): PublishSiteResult | null {
  const out = object(output)
  if (out === undefined || typeof out.url !== 'string' || !/^https?:\/\//u.test(out.url)) return null
  return {
    id: typeof out.id === 'string' ? out.id : '',
    name: typeof out.name === 'string' && out.name !== '' ? out.name : 'Your site',
    url: out.url,
    destination: out.destination === 'agentry' || out.destination === 'vercel' ? out.destination : 'netlify',
    files: typeof out.files === 'number' ? out.files : 0,
    size_bytes: typeof out.size_bytes === 'number' ? out.size_bytes : 0,
    skipped: Array.isArray(out.skipped) ? out.skipped.filter((item): item is string => typeof item === 'string') : [],
    republished: out.republished === true,
  }
}

/** Where a site lives, in words. */
export function destinationLabel(destination: PublishDestination): string {
  return hostName(destination)
}

/** "14 files, 380 KB". */
export function siteSize(files: number, bytes: number): string {
  const size = bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${String(files)} ${files === 1 ? 'file' : 'files'}, ${size}`
}
