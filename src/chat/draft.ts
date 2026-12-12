/**
 * A first message another page has written for a new chat (the composer shows it; the person still presses send).
 * Kept in memory, so it survives the in-app navigation only and can be longer than a `?prompt=` link allows.
 */
let draft: string | null = null

export const setDraft = (text: string): void => {
  draft = text
}
export const peekDraft = (): string | null => draft
export const clearDraft = (): void => {
  draft = null
}
