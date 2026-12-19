'use client'

/** Whether the app is showing its dark theme: the `data-theme` attribute, else the system setting; follows changes. */
import { useSyncExternalStore } from 'react'

export function isDarkNow(): boolean {
  if (typeof document === 'undefined') return false
  const mode = document.documentElement.getAttribute('data-theme')
  return mode === 'dark' || (mode !== 'light' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme-mode', 'data-theme', 'style'] })
  const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined
  media?.addEventListener('change', onChange)
  return () => {
    observer.disconnect()
    media?.removeEventListener('change', onChange)
  }
}

export function useIsDark(): boolean {
  return useSyncExternalStore(subscribe, isDarkNow, () => false)
}
