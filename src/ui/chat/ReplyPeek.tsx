'use client'

/** The newest reply on top of a floating composer: one line, unfolding to the whole reply as Markdown. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import { Markdown } from './Markdown'

const REDUCED = '@media (prefers-reduced-motion: reduce)'
const styles = stylex.create({
  fold: {
    display: 'grid', gridTemplateRows: '0fr', opacity: 0, visibility: 'hidden',
    transitionProperty: { default: 'grid-template-rows, opacity, visibility', [REDUCED]: 'opacity, visibility' },
    transitionDuration: '200ms', transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
  unfolded: { gridTemplateRows: '1fr', opacity: 1, visibility: 'visible', transitionDuration: '300ms' },
  clip: { minBlockSize: 0, overflow: 'hidden' },
  scroll: { maxBlockSize: '45vh', overflowY: 'auto', overscrollBehavior: 'contain', paddingInline: 8, paddingBlockEnd: 4 },
  line: { paddingInlineStart: 8 },
})

export function ReplyPeek({ text, line, onOpenInChat }: { text: string; line: string; onOpenInChat(): void }) {
  const [open, setOpen] = useState(false)
  const label = open ? 'Show less' : 'Show the whole reply'
  return (
    <VStack data-testid="reply-peek">
      <HStack gap={2} vAlign="center" wrap="nowrap" xstyle={styles.line}>
        <StackItem size="fill"><Text type="supporting" color="secondary" maxLines={1}>{open ? '' : line}</Text></StackItem>
        {open && <Button label="Open in chat" size="sm" variant="ghost" onClick={onOpenInChat} />}
        <Button label={label} isIconOnly size="sm" variant="ghost" icon={<Icon icon={open ? ChevronDownIcon : ChevronUpIcon} size="sm" />} aria-expanded={open} onClick={() => setOpen(!open)} />
      </HStack>
      <div {...stylex.props(styles.fold, open && styles.unfolded)}>
        <div {...stylex.props(styles.clip)}>
          <div {...stylex.props(styles.scroll)}><Markdown text={text} /></div>
        </div>
      </div>
    </VStack>
  )
}
