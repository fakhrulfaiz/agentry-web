/**
 * What a draft showed when it became a chat, handed to the chat's page so its canvas draws at once instead of waiting for
 * the API. Dropped as soon as the stored copy has been read. Display only: editing and saving wait for the stored copy.
 */
import type { SessionApp } from '@/api/types'

const seeds = new Map<string, SessionApp>()

export function seedCanvas(app: SessionApp): void {
  seeds.delete(app.app_id)
  seeds.set(app.app_id, app)
  if (seeds.size > 8) seeds.delete(seeds.keys().next().value!)
}

export const canvasSeed = (appId: string | undefined): SessionApp | null => (appId === undefined ? null : (seeds.get(appId) ?? null))

export const dropCanvasSeed = (appId: string): void => { seeds.delete(appId) }
