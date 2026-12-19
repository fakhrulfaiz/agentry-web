import { styleById } from './styles'

export type CreateKind = 'slides' | 'website'

/** True for the `create` query values the new-chat page turns into the create form. */
export const isCreateKind = (value: string | null | undefined): value is CreateKind => value === 'slides' || value === 'website'

/** New-chat URL that shows the create form. */
export const createHref = (kind: CreateKind): string => `/?create=${kind}`

/** The first message of a create form: what to make, then the chosen style as a visible line. */
export function createMessage(kind: CreateKind, topic: string, styleId: string, count?: number): string {
  const style = styleById(styleId)
  const what = kind === 'slides' ? `Make ${count ?? 5} slides about ${topic.trim()}. Show them in the canvas.` : `Build a one-page website for ${topic.trim()}. Show it in the canvas.`
  return `${what}\nStyle: ${style.name}. ${style.brief} Link the fonts from Google Fonts; do not download or test them.`
}

export { draftHref, isDraftKind, type DraftKind } from './draft'
