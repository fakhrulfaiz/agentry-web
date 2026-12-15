/**
 * A Docs or Sheets draft (`/?create=doc|sheet`): the editor shows on blank content with nothing stored. The first real
 * action (an edit that leaves text, or a sent message) turns it into a chat holding the document: `createDraftPromoter`
 * makes the session (no model turn), then the app with the current content, once, however many times it is asked.
 */
import { parseWorkbook, parseRef } from '@/chat/sheet'

export type DraftKind = 'doc' | 'sheet'

export const isDraftKind = (value: string | null | undefined): value is DraftKind => value === 'doc' || value === 'sheet'

/** New-chat URL that opens the draft. */
export const draftHref = (kind: DraftKind): string => `/?create=${kind}`

/** What the app is called until the content has text. */
export const FALLBACK_TITLE: Record<DraftKind, string> = { doc: 'Untitled document', sheet: 'Untitled spreadsheet' }

const TITLE_MAX = 60

const clip = (text: string): string => text.replace(/\s+/gu, ' ').trim().slice(0, TITLE_MAX).trim()

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }

/** The first line of text of a document's HTML (its first heading or paragraph), or null while it has none. */
export function docTitle(html: string): string | null {
  const text = html
    .replace(/<\/(p|h[1-6]|li|blockquote|pre|tr|div)>|<br\s*\/?>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/gu, (_m, name: string) => ENTITIES[name] ?? '')
  for (const line of text.split('\n')) {
    const title = clip(line)
    if (title !== '') return title
  }
  return null
}

/** The first cell with text (a formula is not text), reading row by row, or null. */
export function sheetTitle(json: string): string | null {
  const parsed = parseWorkbook(json)
  if (!parsed.ok) return null
  const cells = Object.entries(parsed.workbook.sheets[0]?.cells ?? {})
    .map(([ref, value]) => ({ at: parseRef(ref), value }))
    .filter((c): c is { at: { row: number; col: number }; value: string | number | boolean } => c.at !== null)
    .sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col)
  for (const { value } of cells) {
    if (typeof value === 'string' && value.startsWith('=')) continue
    const title = clip(String(value))
    if (title !== '') return title
  }
  return null
}

/** The first text of a draft's content, or null. */
export const contentTitle = (kind: DraftKind, content: string): string | null => (kind === 'doc' ? docTitle(content) : sheetTitle(content))

export interface Promoted { sessionId: string; appId: string }

export interface PromoterDeps {
  createSession: (input: { text: string; title: string }) => Promise<{ id: string }>
  createSessionApp: (sessionId: string, body: { title: string; kind: DraftKind; html: string }) => Promise<{ app_id: string }>
  /** Removes a chat whose app could not be stored, so a retry leaves no empty chat behind. */
  deleteSession: (sessionId: string) => Promise<unknown>
}

/**
 * One promoter for one draft. `promote` resolves with the stored session and app, or null when there is nothing to
 * name the chat after yet (an edit with no text, no message). It creates at most one session: a second call while the
 * first runs, or after it worked, gets the same result; after a failure the next call tries again.
 */
export function createDraftPromoter(deps: PromoterDeps) {
  let current: Promise<Promoted> | null = null
  return {
    async promote(input: { kind: DraftKind; content: string; message?: string; sessionOptions?: Record<string, unknown> }): Promise<Promoted | null> {
      if (current !== null) return current
      const fromContent = contentTitle(input.kind, input.content)
      const message = input.message === undefined ? null : clip(input.message.split('\n').find((l) => l.trim() !== '') ?? '')
      const chatTitle = message === null || message === '' ? fromContent : message
      if (chatTitle === null) return null
      const run = (async () => {
        const session = await deps.createSession({ text: '', title: chatTitle, ...input.sessionOptions } as { text: string; title: string })
        const app = await deps.createSessionApp(session.id, { title: fromContent ?? FALLBACK_TITLE[input.kind], kind: input.kind, html: input.content }).catch(async (error: unknown) => {
          await deps.deleteSession(session.id).catch(() => undefined)
          throw error
        })
        return { sessionId: session.id, appId: app.app_id }
      })()
      current = run
      try {
        return await run
      } catch (error) {
        current = null
        throw error
      }
    },
  }
}
