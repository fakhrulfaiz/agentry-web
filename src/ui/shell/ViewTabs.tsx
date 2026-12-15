'use client'

/**
 * The view chips of a chat (Chat, Trajectory), small toggle buttons that float
 * over the top of the conversation so they take no height. Hidden with fewer
 * than two views. The chosen view is remembered per session in this browser
 * (`localStorage`, best effort).
 */
import { HStack } from '@astryxdesign/core/HStack'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useState } from 'react'

const styles = stylex.create({
  // Solid behind the chips: conversation text scrolls under them.
  chips: { position: 'absolute', insetBlockStart: 0, insetInlineStart: 16, zIndex: 2, padding: 2, backgroundColor: colorVars['--color-background-surface'], borderRadius: radiusVars['--radius-element'] },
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

export function ViewTabs<V extends string>({ views, value, onChange }: { views: ViewOption<V>[]; value: V; onChange(view: V): void }) {
  if (views.length < 2) return null
  return (
    <HStack gap={1} role="group" aria-label="Views" xstyle={styles.chips}>
      {views.map((v) => (
        <ToggleButton key={v.value} label={v.label} size="sm" isPressed={v.value === value} onPressedChange={() => onChange(v.value)} />
      ))}
    </HStack>
  )
}
