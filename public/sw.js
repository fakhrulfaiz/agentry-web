// Shows Agentry's notifications while its page is closed. It keeps no pages or data: everything else goes to the network as before.
self.addEventListener('install', () => { void self.skipWaiting() })
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()) })

self.addEventListener('push', (event) => {
  let message = {}
  try { message = event.data?.json() ?? {} } catch { /* Not ours: still show something, a browser takes the permission back otherwise. */ }
  event.waitUntil(self.registration.showNotification(String(message.title ?? 'Agentry'), {
    body: message.body,
    tag: message.tag,
    icon: '/icons/192.png',
    badge: '/icons/badge.png',
    data: { link: message.link },
    actions: message.actions,
  }))
})

/** Does what a button of a notification says, as the signed-in person. @returns why it could not, or nothing when it did. */
async function press(value) {
  const signedOut = 'Sign in to Agentry first.'
  const unreachable = 'Agentry could not be reached.'
  try {
    const signal = AbortSignal.timeout(20_000)
    // There is no page here to hold the CSRF token.
    const asked = await fetch('/api/auth/csrf-token', { cache: 'no-store', signal })
    if (asked.status === 401) return signedOut
    if (!asked.ok) return unreachable
    const answer = await fetch('/api/agentry/agents/notifications/press', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-agentry-csrf': (await asked.json()).token },
      body: JSON.stringify({ value }),
      signal,
    })
    if (answer.status === 401) return signedOut
    const body = await answer.json()
    if (answer.ok) return body.done ? undefined : body.message
    return body.error?.message ?? unreachable
  } catch {
    return unreachable
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action) {
    const { title, tag, data } = event.notification
    event.waitUntil(press(event.action).then((problem) => problem === undefined ? undefined
      : self.registration.showNotification(title, { body: problem, tag, icon: '/icons/192.png', badge: '/icons/badge.png', data })))
    return
  }
  // Only a page of this Agentry.
  const url = new URL(event.notification.data?.link ?? '/', self.location.origin)
  const link = url.origin === self.location.origin ? url.pathname + url.search : '/'
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' }))[0]
    if (open === undefined) return self.clients.openWindow(link)
    open.postMessage({ type: 'agentry-open', link })
    return open.focus()
  })())
})
