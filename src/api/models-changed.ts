/** Tells open model pickers that the server's providers changed (Settings sits over a page that stays mounted). */
const EVENT = 'agentry:models-changed'

export function announceModelsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT))
}

/** Calls `reload` after every change; returns the unsubscribe. */
export function onModelsChanged(reload: () => void): () => void {
  window.addEventListener(EVENT, reload)
  return () => window.removeEventListener(EVENT, reload)
}
