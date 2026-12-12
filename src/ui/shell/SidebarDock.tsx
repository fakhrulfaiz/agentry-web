'use client'

/** The sidebar's icon row above the profile: pages you open now and then, named on hover. A column when the sidebar is collapsed. */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { VStack } from '@astryxdesign/core/VStack'
import Link from 'next/link'
import type { ComponentType, SVGProps } from 'react'

export interface DockItem {
  label: string
  href: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

export function SidebarDock({ items, pathname, isCollapsed }: { items: readonly DockItem[]; pathname: string; isCollapsed: boolean }) {
  const links = items.map((item) => {
    const current = pathname.startsWith(item.href)
    return (
      <IconButton
        key={item.href}
        label={item.label}
        tooltip={item.label}
        icon={<Icon icon={item.icon} size="sm" />}
        href={item.href}
        as={Link}
        size="md"
        variant={current ? 'secondary' : 'ghost'}
        aria-current={current ? 'page' : undefined}
      />
    )
  })
  return (
    <nav aria-label="Library">
      {isCollapsed ? <VStack gap={1} hAlign="center">{links}</VStack> : <HStack gap={1} justify="between">{links}</HStack>}
    </nav>
  )
}
