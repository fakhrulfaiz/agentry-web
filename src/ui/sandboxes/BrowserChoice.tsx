'use client'

/**
 * Browser choices for desktops: the main browser as a set of selectable cards with the browsers' logos (Chromium is
 * always there; the others only when the admin allows them), Firefox as an extra app, and the admin's list of what
 * desktops may use. All of them are Chromium-based except Firefox, so the bot drives the main browser over DevTools.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { SelectableCard } from '@astryxdesign/core/SelectableCard'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { AllowedBrowser, DesktopBrowserId, SandboxEnvironment } from '@/api/types'
import { DESKTOP_IMAGE } from './format'
import { BrowserLogo, type BrowserSlug } from '@/ui/shared/BrowserLogo'

export const DESKTOP_TEMPLATE_ID = 'tpl_builtin_desktop'

export const isDesktopEnv = (env: Pick<SandboxEnvironment, 'template_id' | 'sandbox'>): boolean =>
  env.template_id === DESKTOP_TEMPLATE_ID || env.sandbox?.image === DESKTOP_IMAGE

interface BrowserInfo { id: BrowserSlug; name: string; line: string }

export const BROWSERS: BrowserInfo[] = [
  { id: 'chromium', name: 'Chromium', line: 'Bundled. Starts at once; nothing is downloaded.' },
  { id: 'chrome', name: 'Google Chrome', line: 'Plays more video, fewer bot checks. Downloaded once (about a minute).' },
  { id: 'edge', name: 'Microsoft Edge', line: 'Microsoft’s browser. Downloaded once (about a minute). Intel and AMD only.' },
  { id: 'brave', name: 'Brave', line: 'Blocks ads and trackers. Downloaded once (about a minute).' },
]
export const FIREFOX: BrowserInfo = { id: 'firefox', name: 'Firefox', line: 'Your bot can’t drive it; you and its desktop tools can.' }

export const browserName = (id: string): string => BROWSERS.find((b) => b.id === id)?.name ?? id

/** The browsers the admin allows (everyone may read it); `null` until `enabled` and loaded, empty when none or unreadable. */
export function useAllowedBrowsers(enabled = true): AllowedBrowser[] | null {
  const [allowed, setAllowed] = useState<AllowedBrowser[] | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    api.getDesktopOptions().then((o) => { if (live) setAllowed(o.allowed_browsers) }, () => { if (live) setAllowed([]) })
    return () => { live = false }
  }, [enabled])
  return allowed
}

function Card({ info, isSelected, isDisabled, onChange, note }: { info: BrowserInfo; isSelected: boolean; isDisabled?: boolean; onChange(on: boolean): void; note?: string }) {
  return (
    <SelectableCard label={info.name} isSelected={isSelected} isDisabled={isDisabled === true} onChange={onChange} padding={3}>
      <HStack gap={3} vAlign="center">
        <BrowserLogo browser={info.id} name={info.name} />
        <VStack gap={0.5}>
          <Text weight="medium">{info.name}</Text>
          <Text type="supporting" color="secondary">{note ?? info.line}</Text>
        </VStack>
      </HStack>
    </SelectableCard>
  )
}

const NOT_ALLOWED = 'Not allowed by your admin'

/** Pick the main browser (one card) and whether Firefox is added. `allowed` is the admin's list (`null` while loading). */
export function BrowserChoice({ browser, firefox, allowed, onBrowser, onFirefox }: {
  browser: DesktopBrowserId
  firefox: boolean
  allowed: readonly AllowedBrowser[] | null
  onBrowser(browser: DesktopBrowserId): void
  onFirefox(on: boolean): void
}) {
  const ok = (id: string) => id === 'chromium' || (allowed?.includes(id as AllowedBrowser) ?? false)
  return (
    <VStack gap={3}>
      <VStack gap={2} role="radiogroup" aria-label="Browser">
        {BROWSERS.map((info) => (
          <Card key={info.id} info={info} isSelected={browser === info.id} isDisabled={!ok(info.id)} onChange={(on) => on && onBrowser(info.id as DesktopBrowserId)} {...(ok(info.id) ? {} : { note: NOT_ALLOWED })} />
        ))}
      </VStack>
      <Card info={FIREFOX} isSelected={firefox} isDisabled={!ok('firefox')} onChange={onFirefox} {...(ok('firefox') ? {} : { note: NOT_ALLOWED })} />
      <Text type="supporting" color="secondary">A new browser is installed on the desktop when it next starts. Switching means signing in to sites again.</Text>
    </VStack>
  )
}

const ADMIN_BROWSERS: BrowserInfo[] = [...BROWSERS.filter((b) => b.id !== 'chromium'), { ...FIREFOX, name: 'Firefox (extra app)' }]

/** The admin's checkboxes: which browsers desktops may use. */
export function AllowedBrowsersEditor({ value, onChange }: { value: readonly AllowedBrowser[]; onChange(next: AllowedBrowser[]): void }) {
  return (
    <VStack gap={2} role="group" aria-label="Browsers desktops may use">
      {ADMIN_BROWSERS.map((info) => (
        <Card
          key={info.id}
          info={info}
          isSelected={value.includes(info.id as AllowedBrowser)}
          onChange={(on) => onChange(on ? [...value, info.id as AllowedBrowser] : value.filter((b) => b !== info.id))}
        />
      ))}
    </VStack>
  )
}

/** The short note when a desktop chose a browser the admin no longer allows. */
export function NotAllowedNote({ browser }: { browser: string }) {
  return <Banner status="warning" title={`Using Chromium: ${browserName(browser)} is not allowed`} />
}
