/**
 * Autosave for one workflow: waits for a pause in editing, sends one save at a time on the revision
 * the last one returned, and stops at a revision conflict rather than overwrite someone's work.
 */
import { ApiError } from '@/api/client'
import type { WorkflowGraph } from '@/api/types'

export interface WorkflowDoc { title: string; graph: WorkflowGraph }
export type SaveState = 'saved' | 'saving' | 'error' | 'conflict'

export interface Saver {
  change(doc: WorkflowDoc): void
  /** Saves what is pending now. @returns whether everything is stored. */
  flush(): Promise<boolean>
}

export function createSaver({ revision, save, onState, delay = 800 }: {
  revision: number
  save(doc: WorkflowDoc, baseRevision: number): Promise<number>
  onState(state: SaveState, message?: string): void
  delay?: number
}): Saver {
  let base = revision
  let pending: WorkflowDoc | null = null
  let running: Promise<boolean> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let conflict = false

  const drain = async (): Promise<boolean> => {
    while (pending && !conflict) {
      const doc: WorkflowDoc = pending
      pending = null
      onState('saving')
      try {
        base = await save(doc, base)
      } catch (error) {
        // Kept for the next change or flush, unless newer edits already replaced it.
        pending ??= doc
        conflict = error instanceof ApiError && error.code === 'revision_conflict'
        onState(conflict ? 'conflict' : 'error', error instanceof ApiError ? error.message : 'Could not save.')
        return false
      }
    }
    if (!conflict) onState('saved')
    return !conflict
  }

  const flush = (): Promise<boolean> => {
    clearTimeout(timer)
    if (conflict) return Promise.resolve(false)
    running ??= drain().finally(() => { running = null })
    return running
  }

  return {
    change(doc) {
      pending = doc
      if (conflict) return
      onState('saving')
      clearTimeout(timer)
      timer = setTimeout(() => void flush(), delay)
    },
    flush,
  }
}
