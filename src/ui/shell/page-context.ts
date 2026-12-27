/** The page the person is on, for a helper that opens over it. */
import type { RoomPage } from '@/api/types'

/** @returns the page's address and the title it shows, or `undefined` on the new-chat page, which is about nothing yet. */
export function currentPage(): RoomPage | undefined {
  const path = window.location.pathname
  if (path === '/') return undefined
  // Drawers and dialogs have headings of their own; the page's is the first one outside them.
  const heading = [...document.querySelectorAll('h1')].find((one) => one.closest('dialog') === null)
  const title = heading?.textContent?.trim()
  return { path, ...(title ? { title } : {}) }
}
