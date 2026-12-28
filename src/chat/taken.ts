/** What a rewind took back stays in the lists, marked. The chat shows the rest, and folds each stretch of it into one line. */

export interface TakenGroup<T> {
  /** Id of what is shown right before the stretch; `null` at the start of the chat. */
  after: string | null
  items: T[]
}

/** @returns `all` without what was taken back, and the taken-back stretches by where they were. */
export function splitTaken<T extends { id: string; taken_back?: true | undefined }>(all: readonly T[]): { live: T[]; taken: TakenGroup<T>[] } {
  const live: T[] = []
  const taken: TakenGroup<T>[] = []
  let open: TakenGroup<T> | undefined
  for (const one of all) {
    if (one.taken_back !== true) {
      live.push(one)
      open = undefined
      continue
    }
    if (open === undefined) taken.push(open = { after: live.at(-1)?.id ?? null, items: [] })
    open.items.push(one)
  }
  return { live, taken }
}
