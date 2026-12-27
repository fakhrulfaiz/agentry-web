/**
 * Fetches the Office's 3D code and models while the browser is idle, so the first visit does not wait for them. Importing the scene
 * pulls in `furniture.tsx`, which starts loading every model. Done once; skipped on a connection set to save data.
 */
let started = false

export function preloadOffice(): void {
  if (started || typeof window === 'undefined') return
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData === true) return
  started = true
  void import('./office/BotsOfficeScene').catch(() => { started = false })
}

/** Runs `preloadOffice` when the browser has nothing else to do (or after a few seconds where it cannot say). */
export function preloadOfficeWhenIdle(): () => void {
  if (typeof window === 'undefined') return () => undefined
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void })
  if (idle.requestIdleCallback && idle.cancelIdleCallback) {
    const id = idle.requestIdleCallback(preloadOffice, { timeout: 8000 })
    return () => idle.cancelIdleCallback?.(id)
  }
  const timer = window.setTimeout(preloadOffice, 4000)
  return () => window.clearTimeout(timer)
}
