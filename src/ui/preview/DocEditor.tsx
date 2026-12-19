'use client'

/**
 * The document canvas. A document is edited in Univer's editor; the Tiptap editor only shows one that cannot be changed
 * right now (the agent is writing it, or an older version).
 */
import { useState, useSyncExternalStore, type MutableRefObject } from 'react'
import { docHtml } from '@/chat/doc'
import { TiptapDocEditor, type DocSaveResult } from './TiptapDocEditor'
import { UniverDocEditor } from './UniverDocEditor'

export { SAVE_DELAY_MS, type DocSaveResult } from './TiptapDocEditor'

const never = () => () => undefined

export function DocEditor(props: {
  html: string
  live: boolean
  editable: boolean
  onSave: (html: string) => Promise<DocSaveResult>
  onStatus?: (mark: string) => void
  readRef?: MutableRefObject<(() => string) | null>
}) {
  const [failed, setFailed] = useState(false)
  // The server and the hydrating render show the same editor; the choice needs the browser.
  const inBrowser = useSyncExternalStore(never, () => true, () => false)
  const { html, live, editable } = props
  if (failed || !inBrowser || live || !editable) return <TiptapDocEditor {...props} html={docHtml(html)} editable={false} />
  return (
    <UniverDocEditor
      html={html}
      onSave={props.onSave}
      {...(props.onStatus ? { onStatus: props.onStatus } : {})}
      {...(props.readRef ? { readRef: props.readRef } : {})}
      onUnavailable={() => setFailed(true)}
    />
  )
}
