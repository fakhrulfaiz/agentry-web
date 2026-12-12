import type { ActionRecord } from '@/api/types'

const OUTCOME = { approved: 'Approved', denied: 'Denied', answered: 'Answered', skipped: 'Skipped', cancelled: 'Cancelled' } as const

/** One quiet line for a past question: the prompt, then how it ended. */
export function actionRecordLine(prompt: string, action: ActionRecord | undefined): string {
  if (action?.status === undefined) return prompt
  return `${prompt} · ${action.answer || OUTCOME[action.status]}`
}
