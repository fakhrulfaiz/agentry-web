'use client'

/**
 * The view chips of a chat (Chat, Trajectory), small toggle buttons that float
 * over the top of the conversation so they take no height. Hidden with fewer
 * than two views. The chosen view is remembered per session in this browser
 * (`localStorage`, best effort).
 */
import { HStack } from '@astryxdesign/core/HStack'
import { VStack } from '@astryxdesign/core/VStack'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useState } from 'react'

const styles = stylex.create({
  chips: { position: 'absolute', insetBlockStart: 4, insetInlineStart: 16, zIndex: 2, padding: 3, backgroundColor: colorVars['--color-background-card'], borderRadius: radiusVars['--radius-full'], boxShadow: shadowVars['--shadow-low'] },
  chip: { borderRadius: radiusVars['--radius-full'] },
  // The conversation scrolls under the chips: it fades out before it gets there. Beside the scroll bar, not over it.
  fade: { position: 'absolute', insetBlockStart: 0, insetInlineStart: 0, insetInlineEnd: 14, blockSize: 72, zIndex: 1, pointerEvents: 'none', backgroundImage: `linear-gradient(to bottom, ${colorVars['--color-background-surface']} 35%, transparent)` },
})

export interface ViewOption<V extends string> {
  value: V
  label: string
}

const KEY = (sessionId: string) => `agentry_view:${sessionId}`

export function readView<V extends string>(sessionId: string, allowed: readonly V[], fallback: V): V {
  try {
    const saved = window.localStorage.getItem(KEY(sessionId))
    return saved !== null && (allowed as readonly string[]).includes(saved) ? (saved as V) : fallback
  } catch {
    return fallback
  }
}

function writeView(sessionId: string, view: string): void {
  try {
    window.localStorage.setItem(KEY(sessionId), view)
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}

/** The view of `sessionId`, starting from the saved one, saved on change. */
export function useSessionView<V extends string>(sessionId: string, allowed: readonly V[], fallback: V): [V, (view: V) => void] {
  const [view, setView] = useState<V>(fallback)
  // Read after mount, so the server render and the first client render agree.
  const allowedKey = allowed.join(',')
  useEffect(() => {
    setView(readView(sessionId, allowedKey.split(',') as V[], fallback))
  }, [sessionId, allowedKey, fallback])
  const choose = useCallback(
    (next: V) => {
      setView(next)
      writeView(sessionId, next)
    },
    [sessionId],
  )
  return [view, choose]
}

/** @param hasFade - the content under the chips scrolls, so it fades out toward them. */
export function ViewTabs<V extends string>({ views, value, onChange, hasFade = false }: { views: ViewOption<V>[]; value: V; onChange(view: V): void; hasFade?: boolean }) {
  if (views.length < 2) return null
  return (
    <>
      {hasFade && <VStack aria-hidden="true" xstyle={styles.fade} />}
      <HStack gap={0.5} role="group" aria-label="Views" xstyle={styles.chips}>
        {views.map((v) => (
          <ToggleButton key={v.value} label={v.label} size="sm" isPressed={v.value === value} onPressedChange={() => onChange(v.value)} xstyle={styles.chip} />
        ))}
      </HStack>
    </>
  )
}
