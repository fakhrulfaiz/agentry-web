'use client'

/** The phone menu's last row: the pages you open now and then, by name, in a sheet from below. */
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { useAppShellMobile } from '@astryxdesign/core/AppShell'
import { Icon } from '@astryxdesign/core/Icon'
import { SideNavItem } from '@astryxdesign/core/SideNav'
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import type { ComponentType, SVGProps } from 'react'

export interface MenuPage {
  label: string
  href: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Its address is also the start of the others'. */
  isExact?: boolean
}

export const isPageOpen = (page: MenuPage, pathname: string): boolean => (page.isExact ? pathname === page.href : pathname.startsWith(page.href))

export function MorePages({ pages, pathname }: { pages: readonly MenuPage[]; pathname: string }) {
  const router = useRouter()
  const { closeMobileNav } = useAppShellMobile()
  const open = pages.find((page) => isPageOpen(page, pathname))
  return (
    <DropdownMenu
      presentation="bottom-sheet"
      renderTrigger={(props) => <SideNavItem {...(props as object)} label={open === undefined ? 'More' : `More: ${open.label}`} size="sm" icon={EllipsisHorizontalIcon} isSelected={open !== undefined} />}
      items={pages.map((page) => ({ label: page.label, icon: <Icon icon={page.icon} />, onClick: () => { closeMobileNav(); router.push(page.href) } }))}
    />
  )
}
