/**
 * A one-shot request "take control of the screen the moment it shows": a sign-in card asks, the DesktopScreen that opens
 * (the Watch panel, a desktop's Screen tab) answers by taking control. Expires after 30 s so a stale ask never grabs the mouse.
 */
const TTL_MS = 30_000
let askedAt = 0
const listeners = new Set<() => void>()

export const screenControlRequest = {
  ask(): void {
    askedAt = Date.now()
    for (const listener of listeners) listener()
  },
  /** True once per ask, within the time limit. */
  consume(): boolean {
    const fresh = askedAt !== 0 && Date.now() - askedAt < TTL_MS
    askedAt = 0
    return fresh
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}
