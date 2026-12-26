'use client'

/** The phone's menu, from the left: the pages on top, a list that scrolls by itself, and the profile that always stays at the bottom. */
import { Divider } from '@astryxdesign/core/Divider'
import { MobileNav } from '@astryxdesign/core/MobileNav'
import { VStack } from '@astryxdesign/core/VStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Cog6ToothIcon } from '@heroicons/react/24/outline'
import { showSettings } from '@/ui/settings/settings-index'
import * as stylex from '@stylexjs/stylex'
import { useAppShellMobile } from '@astryxdesign/core/AppShell'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'

const styles = stylex.create({
  menu: { blockSize: '100%', minBlockSize: 0 },
  fixed: { flexShrink: 0 },
  // The end of the list touches the line above the profile, so it reads as going on under it.
  gap: { flexShrink: 0, blockSize: 8 },
  list: { flexGrow: 1, flexBasis: 0, minBlockSize: 0, overflowY: 'auto', overscrollBehavior: 'contain' },
  foot: { flexShrink: 0, paddingBlockEnd: 'env(safe-area-inset-bottom)' },
})

/** The gear at the bottom of the menu: closes the menu and opens the settings. */
export function MenuSettings() {
  const { closeMobileNav } = useAppShellMobile()
  return <IconButton label="Settings" icon={<Icon icon={Cog6ToothIcon} />} variant="ghost" onClick={() => { closeMobileNav(); showSettings('general', 'push') }} />
}

/** @param mode - Chats or Bots: going to another page closes the menu, switching between the two does not. */
export function PhoneMenu({ mode, header, pages, listHeader, foot, children }: { mode: string; header: ReactNode; pages: ReactNode; listHeader?: ReactNode; foot: ReactNode; children: ReactNode }) {
  const { closeMobileNav } = useAppShellMobile()
  const pathname = usePathname()
  const last = useRef({ pathname, mode })
  useEffect(() => {
    if (last.current.pathname !== pathname && last.current.mode === mode) closeMobileNav()
    last.current = { pathname, mode }
  }, [pathname, mode, closeMobileNav])
  // The open page's own row goes nowhere, but tapping it still means "take me there".
  const onClick = (event: MouseEvent) => { if ((event.target as Element).closest('a[href]')) closeMobileNav() }
  return (
    <MobileNav side="start" label="Menu" header={header}>
      <VStack xstyle={styles.menu} data-phone-menu="" onClick={onClick}>
        <VStack gap={0.5} xstyle={styles.fixed}>{pages}</VStack>
        {!listHeader && <VStack xstyle={styles.gap} />}
        {listHeader && <VStack xstyle={styles.fixed}>{listHeader}</VStack>}
        <VStack xstyle={styles.list} data-testid="phone-menu-list">{children}</VStack>
        <VStack gap={2} xstyle={styles.foot}>
          <Divider />
          {foot}
        </VStack>
      </VStack>
    </MobileNav>
  )
}
