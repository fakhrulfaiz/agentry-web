'use client'

/**
 * The one row at the top of a phone: the menu button, then what the page puts there (`InPhoneBar`: a chat's title and its
 * menu), or Agentry's name on a page that puts nothing.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { MobileNavToggle } from '@astryxdesign/core/MobileNav'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import { usePathname } from 'next/navigation'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AgentryMark } from '@/ui/brand/Wordmark'

const styles = stylex.create({
  bar: { minBlockSize: 52, paddingInline: 8 },
  slot: { display: 'flex', flexGrow: 1, minInlineSize: 0, alignItems: 'center', ':empty': { display: 'none' } },
})

const Slot = createContext<{ slot: HTMLElement | null; setSlot(node: HTMLElement | null): void } | null>(null)

export function PhoneBarProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return <Slot.Provider value={{ slot, setSlot }}>{children}</Slot.Provider>
}

export function PhoneBar() {
  const bar = useContext(Slot)
  const pathname = usePathname() ?? '/'
  return (
    <HStack gap={1} vAlign="center" xstyle={styles.bar} data-phone-bar="">
      <MobileNavToggle label="Open menu" />
      <div ref={bar?.setSlot} data-phone-slot="" {...stylex.props(styles.slot)} />
      {/* The new-chat page has the name in its middle. A page's own row hides this one (`globals.css`). */}
      {pathname !== '/' && (
        <HStack gap={2} vAlign="center" data-phone-brand="">
          <Icon icon={AgentryMark} color="accent" />
          <Text weight="semibold">Agentry</Text>
        </HStack>
      )}
    </HStack>
  )
}

/** Puts its children in the phone's top row; where there is none (a wide screen, a drawer) they stay where they are. */
export function InPhoneBar({ children }: { children: ReactNode }) {
  const bar = useContext(Slot)
  return bar?.slot ? createPortal(children, bar.slot) : <>{children}</>
}
