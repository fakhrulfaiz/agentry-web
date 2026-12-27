/** Notifications in this browser: whether it can, whether it does, and turning them on and off. Browser only. */
import { api } from '@/api/client'
import type { NotificationSettings } from '@/api/types'

/** `install`: an iPhone or iPad, where only an app on the Home Screen may. `insecure`: the address is not https. */
export type PushAbility = 'yes' | 'install' | 'insecure' | 'blocked' | 'no'

const isApple = (agent: string, touches: number): boolean => /iPhone|iPad|iPod/u.test(agent) || (/Macintosh/u.test(agent) && touches > 1)

export function pushAbility(): PushAbility {
  if (!window.isSecureContext) return 'insecure'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isApple(navigator.userAgent, navigator.maxTouchPoints) && !window.matchMedia('(display-mode: standalone)').matches ? 'install' : 'no'
  }
  return Notification.permission === 'denied' ? 'blocked' : 'yes'
}

/** What to call this browser in the list of the person's other devices. */
export function deviceName(agent: string, touches: number): string {
  if (/iPad/u.test(agent) || (/Macintosh/u.test(agent) && touches > 1)) return 'iPad'
  if (/iPhone|iPod/u.test(agent)) return 'iPhone'
  const browser = /Edg/u.test(agent) ? 'Edge' : /Firefox|FxiOS/u.test(agent) ? 'Firefox' : /Chrome|CriOS/u.test(agent) ? 'Chrome' : /Safari/u.test(agent) ? 'Safari' : 'Browser'
  const system = /Android/u.test(agent) ? 'Android' : /Windows/u.test(agent) ? 'Windows' : /Macintosh/u.test(agent) ? 'Mac' : /Linux|X11|CrOS/u.test(agent) ? 'Linux' : ''
  return system === '' ? browser : `${browser} on ${system}`
}

const subscription = async (): Promise<PushSubscription | null> => (await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager?.getSubscription()) ?? null

/** The id the API gives a browser: from the address of its subscription. */
async function idOf(endpoint: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 24)
}

/** This browser's id in `settings.devices`, or `null` when it does not take part. */
export async function thisDevice(): Promise<string | null> {
  const current = await subscription().catch(() => null)
  return current === null ? null : idOf(current.endpoint)
}

/** Asks for permission (call it from a click), subscribes and tells the API. @throws with words for the person. */
export async function turnOnPush(key: string): Promise<NotificationSettings> {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were not allowed.')
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  await navigator.serviceWorker.ready
  // A subscription of before belongs to another key or another person who used this browser.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const made = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const { keys } = made.toJSON()
  try {
    return await api.addNotificationDevice({ endpoint: made.endpoint, keys: { p256dh: keys?.['p256dh'] ?? '', auth: keys?.['auth'] ?? '' }, name: deviceName(navigator.userAgent, navigator.maxTouchPoints) })
  } catch (error) {
    await made.unsubscribe()
    throw error
  }
}

/** Also at sign-out: the next person on this browser must not see them. @returns the settings, or `undefined` when it took no part. */
export async function turnOffPush(): Promise<NotificationSettings | undefined> {
  const current = await subscription()
  if (current === null) return undefined
  const id = await idOf(current.endpoint)
  await current.unsubscribe()
  return api.removeNotificationDevice(id)
}
