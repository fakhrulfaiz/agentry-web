'use client'

/**
 * A chat made from Create: what is being made, with the chat beside it or covered. Ask chat opens a floating composer
 * over it; while the chat is covered, the newest reply and anything that needs the person ride on that composer.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type ReactNode } from 'react'
import type { CanvasGroup } from '@/chat/canvas'
import { appViewKey, canvasViewKey, CanvasView } from '@/ui/preview/CanvasView'
import { AppBuilding } from './AppCard'
import { CanvasProgressCard } from './CanvasProgressCard'
import { CanvasSplit, type CanvasLayout } from './CanvasSplit'
import { ReplyPeek } from './ReplyPeek'

const styles = stylex.create({
  frame: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, overflow: 'hidden', paddingBlockStart: 4 },
})

/** The app to show: the one asked for (by id, so a first agent edit does not remount it), else the newest made. */
function viewKeyFor(canvas: CanvasGroup[], wanted: string | null): string | null {
  if (wanted !== null) return appViewKey(wanted)
  const group = canvas.filter((g) => g.kind !== 'app').at(-1)
  return group === undefined ? null : canvasViewKey(group.key)
}

/** The first line of a reply as plain words: no Markdown marks, no tables. */
export function plainLine(reply: string): string {
  const line = reply.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('|')) ?? ''
  return line.replace(/^\s*(?:#{1,6}|[-*>]|\d+\.)\s+/u, '').replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1').replace(/\*\*|__|`/gu, '').trim()
}

export function CanvasFocus({ layout, onLayoutChange, chat, canvas, file, wanted, running, needsYou, reply, onOpenInChat, onStop, composerOpen, onShowComposer, onHideComposer, children }: {
  layout: CanvasLayout
  onLayoutChange(next: CanvasLayout): void
  /** The chat shown beside the canvas in `split`, its composer included. */
  chat: ReactNode
  canvas: CanvasGroup[]
  /** A workspace file to show in place of an app. */
  file?: ReactNode
  /** The app a draft stored; null when the agent is still to make one. */
  wanted: string | null
  running: boolean
  needsYou: boolean
  /** The newest reply's text, if any. */
  reply: string
  onOpenInChat(): void
  onStop(): void
  composerOpen: boolean
  onShowComposer(): void
  onHideComposer(): void
  /** The composer, for floating. */
  children: ReactNode
}) {
  const viewKey = viewKeyFor(canvas, wanted)
  const full = layout === 'full'
  // Beside the chat, a sent message is followed there. Covering it, a reply that just arrived is shown.
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current !== running) (full && !running ? onShowComposer : onHideComposer)()
    wasRunning.current = running
  }, [running, full, onShowComposer, onHideComposer])
  const openInChat = <Button label="Open in chat" size="sm" variant="secondary" onClick={onOpenInChat} />
  return (
    <CanvasSplit
      layout={layout}
      onLayoutChange={onLayoutChange}
      chat={chat}
      canvas={
        <div {...stylex.props(styles.frame)} data-testid="canvas-focus">
          {file !== undefined ? file
            : viewKey !== null ? <CanvasView key={viewKey} viewKey={viewKey} />
            : running ? <AppBuilding title="your canvas" />
            : <EmptyState title="Nothing on the canvas yet" headingLevel={2} />}
        </div>
      }
      ask={children}
      open={composerOpen || (full && needsYou)}
      onOpenChange={(open) => (open ? onShowComposer : onHideComposer)()}
      askHeader={full && (needsYou || (!running && reply !== '')) ? (
          <VStack gap={2}>
            {needsYou && <Banner status="warning" title="Agentry is waiting for your answer" endContent={openInChat} />}
            {!running && reply !== '' && <ReplyPeek key={reply} text={reply} line={plainLine(reply)} onOpenInChat={onOpenInChat} />}
          </VStack>
        ) : undefined}
      status={running && !needsYou ? <CanvasProgressCard label="Working…" live onStop={onStop} /> : undefined}
    />
  )
}
