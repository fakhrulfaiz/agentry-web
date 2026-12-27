'use client'

/** A notification was tapped while Agentry is open: the service worker (`public/sw.js`) names the page to show. */
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

export function OpenFromNotification() {
  const router = useRouter()
  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; link?: unknown } | null
      if (data?.type === 'agentry-open' && typeof data.link === 'string' && /^\/(?!\/)/.test(data.link)) router.push(data.link)
    }
    worker?.addEventListener('message', onMessage)
    return () => worker?.removeEventListener('message', onMessage)
  }, [router])
  return null
}
