'use client'

/**
 * The view chips of a chat (Chat, Trajectory): two icons in a pill for its top
 * row, or (`isFloating`) over the conversation where there is no room for them
 * there. Hidden with fewer than two views. The chosen view is remembered per session in this browser
 * (`localStorage`, best effort).
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useState, type ComponentType, type SVGProps } from 'react'

const styles = stylex.create({
  chips: { position: 'absolute', insetBlockStart: 4, insetInlineStart: 16, zIndex: 2, padding: 3, backgroundColor: colorVars['--color-background-card'], borderRadius: radiusVars['--radius-full'], boxShadow: shadowVars['--shadow-low'] },
  chip: { borderRadius: radiusVars['--radius-full'] },
  row: { padding: 2, backgroundColor: colorVars['--color-background-muted'], borderRadius: radiusVars['--radius-full'] },
})

export interface ViewOption<V extends string> {
  value: V
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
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

export function ViewTabs<V extends string>({ views, value, onChange, isFloating = false }: { views: ViewOption<V>[]; value: V; onChange(view: V): void; isFloating?: boolean }) {
  if (views.length < 2) return null
  return (
    <HStack gap={0.5} role="group" aria-label="Views" xstyle={isFloating ? styles.chips : styles.row}>
      {views.map((v) => (
        <ToggleButton key={v.value} label={v.label} tooltip={v.label} isIconOnly icon={<Icon icon={v.icon} size="sm" />} size="sm" isPressed={v.value === value} onPressedChange={() => onChange(v.value)} xstyle={styles.chip} />
      ))}
    </HStack>
  )
}
