'use client'

/**
 * A mini app the agent showed (`show_app`): runs in a locked frame (`AppFrame`) right in the chat, with Full screen and
 * Download. While the call's arguments still stream it says "Building <title>…". A newer call with the same app id
 * collapses this card to one line (`ReplacedApps` lists the replaced views). Generic: agent chats and bot chats use it.
 * In a chat with a canvas, slides and web pages are a small card that opens it (`ChatApp`).
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { createContext, useContext } from 'react'
import { canvasGroupOf } from '@/chat/canvas'
import { standaloneHtml } from '@/chat/deck'
import { docFileName, docHtml, docToMarkdown } from '@/chat/doc'
import { displayTitle } from '@/chat/display-title'
import { appFileName, type AppKind, type MiniApp } from '@/chat/mini-app'
import { usePanelConversation } from '@/chat/panel-data'
import { usePreviewPanel } from '@/preview/store'
import { AppFrame } from '@/ui/shared/AppFrame'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'

/** View ids of mini apps that a later call replaced. */
export const ReplacedApps = createContext<ReadonlySet<string>>(new Set())

const styles = stylex.create({
  grow: { flexGrow: 1, flexShrink: 1, minInlineSize: 0 },
  fixed: { flexShrink: 0, whiteSpace: 'nowrap' },
  full: { blockSize: '100%', backgroundColor: colorVars['--color-background-card'] },
  well: { overflow: 'hidden', borderRadius: radiusVars['--radius-element'], borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], backgroundColor: colorVars['--color-background-card'] },
})

const KIND_LABEL: Record<AppKind, string> = { app: 'Mini app', slides: 'Slides', page: 'Web page', doc: 'Document', sheet: 'Spreadsheet', deck: 'Editable slides' }

/** Saves bytes or text as a file the browser downloads. */
export function saveBytes(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadApp(app: Pick<MiniApp, 'title' | 'html' | 'kind'>) {
  saveBytes(app.kind === 'doc' ? docFileName(app.title, 'html') : appFileName(app.title), standaloneHtml(app), 'text/html')
}

/** A document as Markdown or as a standalone page. */
export function downloadDoc(app: Pick<MiniApp, 'title' | 'html'>, format: 'md' | 'html') {
  if (format === 'md') saveBytes(docFileName(app.title, 'md'), docToMarkdown(docHtml(app.html)), 'text/markdown')
  else saveBytes(docFileName(app.title, 'html'), standaloneHtml({ ...app, kind: 'doc' }), 'text/html')
}

/** A `show_app` call in an agent chat. */
export function ChatApp({ viewId, callId, app }: { viewId: string; callId: string; app: MiniApp }) {
  const { canvas } = usePanelConversation()
  const { actions } = usePreviewPanel()
  const replaced = useContext(ReplacedApps).has(viewId)
  const group = app.kind === 'app' || replaced ? undefined : canvasGroupOf(canvas ?? [], callId)
  const shown = { ...app, title: displayTitle(app.kind, app.title, app.html) }
  if (group === undefined) return <AppCard viewId={viewId} app={shown} />
  return <CanvasCard title={shown.title} kind={app.kind} onOpen={() => actions.openView(`canvas:${group.key}`, group.title)} />
}

/** The small card of an app that opens in the canvas: its title, what it is, and Open. */
export function CanvasCard({ title, kind, onOpen }: { title: string; kind: AppKind; onOpen: () => void }) {
  return (
    <Card padding={3} width="100%" data-testid="canvas-card">
      <HStack gap={2} vAlign="center" hAlign="between" wrap="nowrap">
        <HStack gap={2} vAlign="center" wrap="nowrap" xstyle={styles.grow}>
          <Text type="label" maxLines={2} xstyle={styles.grow}>{title}</Text>
          <Text type="supporting" color="secondary" xstyle={styles.fixed}>{KIND_LABEL[kind]}</Text>
        </HStack>
        <Button label="Open" size="sm" variant="secondary" onClick={onOpen} />
      </HStack>
    </Card>
  )
}

export function AppCard({ viewId, app }: { viewId: string; app: MiniApp }) {
  const replaced = useContext(ReplacedApps).has(viewId)
  if (replaced) {
    return (
      <Text type="supporting" color="secondary" data-testid="app-replaced">
        {app.title}: Replaced by a newer version below
      </Text>
    )
  }
  return (
    <Card padding={3} width="100%" data-testid="app-card">
      <VStack gap={2}>
        <FullscreenFrame
          stretch
          keepsBar
          title={app.title}
          note={
            <HStack gap={2} vAlign="center">
              <Text type="label">{app.title}</Text>
              <Text type="supporting" color="secondary">{KIND_LABEL[app.kind]}</Text>
            </HStack>
          }
          bar={<Button label="Download" size="sm" variant="secondary" onClick={() => downloadApp(app)} />}
        >
          {(full) => (
            <div {...stylex.props(full ? styles.full : styles.well)}>
              <AppFrame title={app.title} html={app.html} kind={app.kind} fill={full} />
            </div>
          )}
        </FullscreenFrame>
      </VStack>
    </Card>
  )
}

/** Shown while the call's arguments are still arriving. */
export function AppBuilding({ title }: { title: string }) {
  return (
    <HStack gap={2} vAlign="center" data-testid="app-building">
      <Spinner size="sm" />
      <Text type="supporting" color="secondary">Building {title}…</Text>
    </HStack>
  )
}
