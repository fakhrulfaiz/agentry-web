/** Small wording helpers shared by the Storage and Monitoring pages. */
import { ApiError, isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'

export const countWords = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/** The API's own message, or `fallback`; a signed-out answer goes to the sign-in page. */
export function failureText(error: unknown, fallback: string): string {
  if (isSignedOut(error)) goToLogin()
  return error instanceof ApiError ? error.message : fallback
}
