'use client'

/**
 * The canvas: a website or slides beside the chat, shown while the model writes them (`CanvasView`, a tab of the
 * preview panel) and opened by itself for a call being written (`CanvasAutoOpen`). Reads the chat's `canvas` groups.
 */
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import { canvasGroupOf } from '@/chat/canvas'
import { usePanelConversation } from '@/chat/panel-data'
import { usePreviewPanel } from '@/preview/store'
import { AppBuilding, downloadApp } from '@/ui/chat/AppCard'
import { AppFrame } from '@/ui/shared/AppFrame'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'

const PREFIX = 'canvas:'
export const canvasViewKey = (groupKey: string): string => `${PREFIX}${groupKey}`
export const isCanvasViewKey = (key: string): boolean => key.startsWith(PREFIX)

const styles = stylex.create({
  header: { paddingBlockEnd: 8, flexShrink: 0 },
  title: { flexGrow: 1, minInlineSize: 0 },
  stage: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
})

/**
 * Opens the canvas once for each `slides` or `page` call being written, as soon as its HTML starts (by then its app id
 * is known). Closing it keeps it closed for that call; finished calls (an old chat) never open it, except the app the
 * address asks for with `?app=<id>` (from the Artifacts page), opened once when the chat has it.
 */
export function CanvasAutoOpen() {
  const { actions } = usePreviewPanel()
  const { canvas } = usePanelConversation()
  const opened = useRef(new Set<string>())
  // `?app=`: `undefined` until read, `null` once opened (or not asked).
  const asked = useRef<string | null | undefined>(undefined)
  // The panel resets itself for a new chat in a parent's effect, which runs after ours: act from the next render.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    if (!mounted) return
    if (asked.current === undefined) asked.current = new URLSearchParams(window.location.search).get('app')
    const wanted = asked.current === null ? undefined : canvas?.find((group) => group.appId === asked.current)
    if (wanted) {
      asked.current = null
      actions.openView(canvasViewKey(wanted.key), wanted.title)
    }
    for (const group of canvas ?? []) {
      const call = group.live
      if (!call || call.html === '' || group.kind === 'app' || opened.current.has(call.callId)) continue
      opened.current.add(call.callId)
      actions.openView(canvasViewKey(group.key), group.title)
    }
  }, [mounted, canvas, actions])
  return null
}

export function CanvasView({ viewKey }: { viewKey: string }) {
  const { canvas, send } = usePanelConversation()
  const group = canvasGroupOf(canvas ?? [], viewKey.slice(PREFIX.length))
  // A version picked by hand; null follows the newest.
  const [chosen, setChosen] = useState<string | null>(null)
  const liveId = group?.live?.callId
  useEffect(() => {
    if (liveId !== undefined) setChosen(null)
  }, [liveId])
  const stage = useRef<HTMLDivElement>(null)
  // Presenting: the deck gets the keyboard.
  useEffect(() => {
    const focus = () => {
      if (document.fullscreenElement) stage.current?.querySelector('iframe')?.focus()
    }
    document.addEventListener('fullscreenchange', focus)
    return () => document.removeEventListener('fullscreenchange', focus)
  }, [])

  const versions = group ? [...group.versions, ...(group.live ? [group.live] : [])] : []
  const shown = versions.find((v) => v.callId === chosen) ?? versions.at(-1)
  if (!group || !shown) return <EmptyState title="Nothing to show" headingLevel={2} />
  const live = shown === group.live
  const app = { title: group.title, html: shown.html, kind: group.kind }
  const options = versions.map((v, i) => ({ value: v.callId, label: `Version ${String(i + 1)}` }))

  return (
    <FullscreenFrame
      fill
      stretch
      header={(present) => (
        <HStack gap={2} vAlign="center" wrap="wrap" xstyle={styles.header}>
          <Text weight="medium" maxLines={1} xstyle={styles.title}>{group.title}</Text>
          {versions.length > 1 && (
            <Selector label="Version" isLabelHidden size="sm" options={options} value={shown.callId} onChange={(v) => setChosen(v === versions.at(-1)!.callId ? null : v)} />
          )}
          <Button label="Present" size="sm" variant="secondary" isDisabled={shown.html === ''} onClick={present} />
          <IconButton label="Download" tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} isDisabled={live} onClick={() => downloadApp(app)} />
          <Button label="Publish" size="sm" isDisabled={live || send === undefined} onClick={() => send?.(`Publish the page "${group.title}" with publish_site.`)} />
        </HStack>
      )}
    >
      <div ref={stage} data-testid="canvas-stage" {...stylex.props(styles.stage)}>
        {shown.html === '' ? <AppBuilding title={group.title} /> : <AppFrame key={shown.callId} title={group.title} html={shown.html} kind={group.kind} live={live} fill />}
      </div>
    </FullscreenFrame>
  )
}
