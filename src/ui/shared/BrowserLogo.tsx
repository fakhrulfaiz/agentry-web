'use client'

/** A browser's logo (Chrome, Edge, Brave, Firefox or the bundled Chromium), from the saved marks in public/logos. */
import { AppLogo } from './AppLogo'

export type BrowserSlug = 'chromium' | 'chrome' | 'edge' | 'brave' | 'firefox'

export function BrowserLogo({ browser, name, size = 32 }: { browser: BrowserSlug; name: string; size?: 16 | 20 | 24 | 32 | 40 }) {
  return <AppLogo slug={browser} name={name} size={size} />
}
