'use client'

/**
 * The right panel slot of a page: the page content with an optional panel at
 * its end. Closed by default (the page owns `isOpen`). From 768px wide it is a
 * docked column beside the content, as wide as the person drags it; below that it is a drawer over the page.
 * Both have one close button: beside the title (a panel that hides the title shows its own).
 */
import { Drawer, DrawerHeader } from '@astryxdesign/core/Drawer'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { Layout, LayoutContent, LayoutPanel } from '@astryxdesign/core/Layout'
import { percent, ResizeHandle, useResizable } from '@astryxdesign/core/Resizable'
import { pixel } from '@astryxdesign/core/Table'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { type ReactNode, type RefObject, useRef } from 'react'

/** Below this width the panel is a drawer (the shell's mobile breakpoint). */
export const NARROW_QUERY = '(max-width: 767.98px)'
const PANEL_WIDTH = 360
const PANEL_MIN = 320
const PANEL_MAX = 960

const styles = stylex.create({
  // Fill the slot and never grow past it: long one-line rows (tool results) truncate instead of widening the page.
  frame: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%', maxInlineSize: '100%' },
  // The page owns the slot's height: content that scrolls itself (the ledger) shrinks
  // to it instead of growing past the shell and adding a second page scrollbar.
  content: { display: 'flex', flexDirection: 'column', minBlockSize: 0, minInlineSize: 0, maxInlineSize: '100%' },
  // A normal page scrolls here (the ledger case above manages its own scroll instead).
  scroll: { minBlockSize: 0, minInlineSize: 0, maxInlineSize: '100%' },
})

/** The docked column. Drag its edge (or use the arrow keys on it); the width is remembered in this browser, for each `sizeId`. */
function DockedPanel({ sizeId, width, title, page, children }: { sizeId: string; width: number; title: string; page: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  // The page beside it keeps at least a third.
  const region = useResizable({ defaultSize: width, minSize: PANEL_MIN, maxSize: percent(66, { max: pixel(PANEL_MAX) }), containerRef: page, autoSaveId: `agentry-${sizeId}` })
  return (
    <>
      <ResizeHandle resizable={region} isReversed hasDivider isAlwaysVisible={false} label={`Resize ${title.toLowerCase()}`} />
      <LayoutPanel resizable={region} isScrollable label={title} role="complementary" padding={4}>{children}</LayoutPanel>
    </>
  )
}

export function SidePanelLayout({
  title,
  isTitleHidden = false,
  width = PANEL_WIDTH,
  sizeId = 'page-panel',
  isOpen,
  onOpenChange,
  panel,
  scrollContent = false,
  children,
}: {
  /** The panel's heading and accessible name. */
  title: string
  /** The panel shows its own heading; `title` still names it. */
  isTitleHidden?: boolean
  /** The docked column's width until the person drags it (the drawer's too); wide content such as a screen asks for more. */
  width?: number
  /** What the dragged width is remembered for; content that needs another width gives its own. */
  sizeId?: string
  isOpen: boolean
  onOpenChange(isOpen: boolean): void
  panel: ReactNode
  /** Let the page scroll here. Off for a page that scrolls itself (the chat ledger). */
  scrollContent?: boolean
  children: ReactNode
}) {
  const narrow = useMediaQuery(NARROW_QUERY)
  const page = useRef<HTMLDivElement>(null)
  return (
    <>
      <Layout
        ref={page}
        xstyle={styles.frame}
        padding={0}
        content={
          <LayoutContent isScrollable={scrollContent} padding={0} xstyle={scrollContent ? styles.scroll : styles.content}>
            {children}
          </LayoutContent>
        }
        end={
          isOpen && !narrow ? (
            <DockedPanel key={sizeId} sizeId={sizeId} width={width} title={title} page={page}>
              <VStack gap={4}>
                {!isTitleHidden && (
                  <HStack gap={2} vAlign="center">
                    <StackItem size="fill"><Heading level={2}>{title}</Heading></StackItem>
                    <IconButton label={`Close ${title.toLowerCase()}`} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} />} onClick={() => onOpenChange(false)} />
                  </HStack>
                )}
                {panel}
              </VStack>
            </DockedPanel>
          ) : undefined
        }
      />
      {narrow && (
        <Drawer isOpen={isOpen} onOpenChange={onOpenChange} label={title} width={width}>
          <Layout header={<DrawerHeader title={title} onOpenChange={onOpenChange} />} content={<LayoutContent>{panel}</LayoutContent>} />
        </Drawer>
      )}
    </>
  )
}
