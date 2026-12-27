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
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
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
