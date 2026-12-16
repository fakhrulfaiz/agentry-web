/** Whether a workflow's triggers run it: a draft, published, or published with newer edits waiting. */
export type PublishState = 'draft' | 'published' | 'changed'

export const publishState = (workflow: { published?: { revision: number; at: number } | null; changed?: boolean }): PublishState =>
  workflow.published === null ? 'draft' : workflow.changed === true ? 'changed' : 'published'

export const PUBLISH_WORDS: Record<PublishState, string> = { draft: 'Draft', published: 'Published', changed: 'Unpublished changes' }
