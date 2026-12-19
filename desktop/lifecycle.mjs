// Window and quit rules: closing the window hides it while the children keep running; only quit() stops them.
/**
 * @param {{ getWindow(): any, createWindow(): any, stopChildren(): Promise<void>, exit(code: number): void }} deps
 */
export function createLifecycle(deps) {
  let quitting = false
  let quitPromise = null
  return {
    isQuitting: () => quitting,
    /** `close` event of the window. */
    onWindowClose(event) {
      if (quitting) return
      event.preventDefault()
      deps.getWindow()?.hide()
    },
    /** A second launch: show the first window (making one if it was never opened). */
    onSecondInstance() {
      const win = deps.getWindow() ?? deps.createWindow()
      if (win.isMinimized?.()) win.restore()
      win.show()
      win.focus()
    },
    quit() {
      quitting = true
      quitPromise ??= (async () => {
        try { await deps.stopChildren() } finally { deps.exit(0) }
      })()
      return quitPromise
    },
  }
}
