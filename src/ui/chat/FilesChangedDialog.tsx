'use client'

/** Asks before files that changed again are put back over: after an Undo, or an edited message. */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import * as stylex from '@stylexjs/stylex'

const styles = stylex.create({
  // Keeps the line break in the description; long file names still wrap.
  confirm: { whiteSpace: 'pre-line', overflowWrap: 'anywhere' },
})

const NAMES = 5

/** "a.txt, b.txt and 4 more", and on its own line what going on costs. */
function lost(files: readonly string[]): string {
  const names = files.length > NAMES ? `${files.slice(0, NAMES).join(', ')} and ${String(files.length - NAMES)} more` : files.join(', ')
  return `${names}\nThose later changes will be lost.`
}

export function FilesChangedDialog({ files, answers = 0, isBusy, onCancel, onConfirm }: {
  /** The files that changed; `null`: closed. */
  files: string[] | null
  /** Above 1: only later answers changed them, and one Undo covers that many. */
  answers?: number
  isBusy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <AlertDialog
      isOpen={files !== null}
      onOpenChange={(open) => { if (!open) onCancel() }}
      title={answers > 1 ? 'Later answers changed these files too' : `${String(files?.length ?? 0)} ${files?.length === 1 ? 'file' : 'files'} changed again after this`}
      description={answers > 1 ? (files ?? []).join(', ') : lost(files ?? [])}
      xstyle={styles.confirm}
      cancelLabel="Cancel"
      actionLabel={answers > 1 ? `Undo all ${String(answers)} answers` : 'Put back anyway'}
      onAction={onConfirm}
      isActionLoading={isBusy}
    />
  )
}
