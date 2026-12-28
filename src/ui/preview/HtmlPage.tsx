'use client'

/**
 * An HTML file of a chat, running in a locked frame (`allow-scripts` only, so it cannot reach this app), with the files
 * beside it put inside (`wholePage`). `onLink` gets the workspace path of a link to another page of the same site.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import { besidePath, wholePage } from '@/preview/html-page'
import { fileUrl } from '@/preview/use-file-bytes'

const styles = stylex.create({
  // A page without colours of its own expects white paper.
  frame: { display: 'block', inlineSize: '100%', blockSize: '100%', borderWidth: 0, backgroundColor: 'white' },
})

type State = { status: 'loading' } | { status: 'missing' } | { status: 'error' } | { status: 'ok'; html: string }

export function HtmlPage({ sessionId, path, reloadKey = 0, onLink, onMissing, onRetry }: {
  sessionId: string
  path: string
  reloadKey?: number
  onLink?: ((path: string) => void) | undefined
  onMissing?: (() => void) | undefined
  onRetry?: (() => void) | undefined
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const load = async () => {
      const res = await fetch(fileUrl(sessionId, path), { signal })
      if (res.status === 404) return setState({ status: 'missing' })
      if (!res.ok) throw new Error(String(res.status))
      const html = await wholePage(await res.text(), path, async (file) => {
        const found = await fetch(fileUrl(sessionId, file), { signal })
        return found.ok ? await found.blob() : undefined
      })
      if (!signal.aborted) setState({ status: 'ok', html })
    }
    load().catch(() => { if (!signal.aborted) setState({ status: 'error' }) })
    return () => controller.abort()
  }, [sessionId, path, reloadKey])

  useEffect(() => { if (state.status === 'missing') onMissing?.() }, [state.status, onMissing])
  useEffect(() => {
    if (onLink === undefined) return
    const listen = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return
      const data = event.data as { type?: unknown; href?: unknown } | null
      const to = data?.type === 'agentry-page-link' && typeof data.href === 'string' ? besidePath(path, data.href) : null
      if (to !== null) onLink(to)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [path, onLink])

  if (state.status === 'loading') return <Skeleton height={160} />
  if (state.status === 'missing') return <Banner status="warning" title="File no longer exists." />
  if (state.status === 'error') return <Banner status="error" title="Could not load the preview." endContent={onRetry ? <Button label="Retry" onClick={onRetry} /> : undefined} />
  return <iframe ref={frame} title={path} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={state.html} {...stylex.props(styles.frame)} />
}
