/**
 * Broadcast whenever bot contacts, rooms or their live status change, so every
 * mounted roster view reloads from one source instead of keeping its own copy.
 */
export const BOT_ROSTER_CHANGED = 'agentry:bot-roster-changed'

export function announceBotRosterChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BOT_ROSTER_CHANGED))
}
