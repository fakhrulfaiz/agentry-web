'use client'

import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { ThinkingOrb } from 'thinking-orbs'
import { Fragment, useId, type ReactNode } from 'react'
import { toolWords } from '@/chat/tool-words'
import type { MessageView } from '@/chat/reducer'
import type { ChatEntry } from './group-turns'
import { formatDuration } from './group-turns'
import { stepTitle } from './ToolCard'
import { ToolImages } from './ToolImages'
import { useNow } from './use-now'

const styles = stylex.create({
  // Quiet, so that what the agent says stands out; the whole line can be pressed.
  line: {
    appearance: 'none', borderStyle: 'none', backgroundColor: 'transparent', padding: 0, margin: 0, font: 'inherit', textAlign: 'start', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', gap: 6, minBlockSize: 32, maxInlineSize: '100%',
    color: { default: colorVars['--color-text-secondary'], ':hover': colorVars['--color-text-primary'] },
    transitionProperty: 'color', transitionDuration: '120ms',
    borderRadius: radiusVars['--radius-element'],
    outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineColor: colorVars['--color-accent'], outlineOffset: 2,
  },
  // Never cut off, on a phone either.
  failed: { flexShrink: 0, color: colorVars['--color-text-error'] },
  name: { color: colorVars['--color-text-primary'] },
  arrow: { display: 'inline-flex', flexShrink: 0, transitionProperty: 'transform', transitionDuration: { default: '150ms', '@media (prefers-reduced-motion: reduce)': '0s' } },
  arrowOpen: { transform: 'rotate(90deg)' },
})

type Group = Extract<ChatEntry, { type: 'group' }>

/** Kinds of work in the past, by how many (see `toolWords`). The others are counted as tools. */
const DID: Record<string, (n: number) => string> = {
  command: (n) => (n === 1 ? 'ran a command' : `ran ${n} commands`),
  code: () => 'ran code',
  edit: (n) => (n === 1 ? 'edited a file' : `edited ${n} files`),
  read: (n) => (n === 1 ? 'read a file' : `read ${n} files`),
  find: () => 'searched files',
  search: () => 'searched the web',
  page: (n) => (n === 1 ? 'read a page' : `read ${n} pages`),
  browser: () => 'used the browser',
  screen: () => 'used a computer',
  skill: (n) => (n === 1 ? 'loaded a skill' : `loaded ${n} skills`),
  plan: () => 'updated its to-do list',
  present: () => 'handed over files',
  subagent: (n) => (n === 1 ? 'used a helper' : `used ${n} helpers`),
  tool: (n) => (n === 1 ? 'used a tool' : `used ${n} tools`),
}

/** The parts of a line; `name` is a file, when there is only one. */
interface Said { text: string; name?: string }

const failedIn = (views: readonly MessageView[]): number => views.filter((v) => v.kind === 'tool' && v.status === 'failed').length

/** What a stretch of work did, in the order it began: "Ran 3 commands, read notes.md"; with nothing but thoughts, "Thought for 12s". */
export function groupParts(g: Pick<Group, 'views' | 'seconds'>): Said[] {
  const time = g.seconds === undefined ? '' : formatDuration(g.seconds)
  const counts = new Map<string, Set<string>>()
  const names = new Map<string, string>()
  // The list itself is in the panel about the chat; here it is named only when there is nothing else.
  const isList = (v: MessageView) => v.kind === 'tool' && toolWords(v.name, v.args).kind === 'plan'
  const hasOther = g.views.some((v) => v.kind === 'subagent' || (v.kind === 'tool' && !isList(v)))
  for (const v of g.views) {
    if ((v.kind !== 'tool' && v.kind !== 'subagent') || (hasOther && isList(v))) continue
    const words = v.kind === 'tool' ? toolWords(v.name, v.args) : undefined
    const kind = v.kind === 'subagent' ? 'subagent' : words!.kind in DID ? words!.kind : 'tool'
    const file = (kind === 'edit' || kind === 'read') && words?.chip && words.chip !== 'a file' ? words.chip : undefined
    if (file !== undefined) names.set(kind, file)
    // The same file read or changed twice is one file.
    counts.set(kind, (counts.get(kind) ?? new Set()).add(file ?? v.id))
  }
  if (counts.size === 0) return [{ text: time === '' ? 'Thought' : `Thought for ${time}` }]
  const said = [...counts].map(([kind, of]): Said => {
    const name = of.size === 1 ? names.get(kind) : undefined
    return name === undefined ? { text: DID[kind]!(of.size) } : { text: kind === 'edit' ? 'edited' : 'read', name }
  })
  const failed = failedIn(g.views)
  if (failed > 0) said.push({ text: `${String(failed)} failed` })
  said[0] = { ...said[0]!, text: `${said[0]!.text[0]!.toUpperCase()}${said[0]!.text.slice(1)}` }
  return time === '' ? said : [...said.slice(0, -1), said.at(-1)!, { text: `· ${time}` }]
}

const isFailed = (part: Said): boolean => / failed$/.test(part.text)

const joint = (parts: readonly Said[], i: number): string => (i === 0 ? '' : parts[i]!.text.startsWith('·') ? ' ' : ', ')

export function groupLabel(g: Pick<Group, 'views' | 'seconds'>): string {
  const parts = groupParts(g)
  return parts.map((part, i) => `${joint(parts, i)}${part.text}${part.name === undefined ? '' : ` ${part.name}`}`).join('')
}

/** An agent of Agent dock tells its steps as thoughts, each on a line that begins with this; the newest one is what it does now. */
const TOLD = /^▸ (.+?)( done)?( · \d+s)?$/

function stepTold(text: string): string | undefined {
  return TOLD.exec(text.slice(text.lastIndexOf('\n') + 1))?.[1]
}

/** What a running turn is doing right now, in a few words: "Thinking…", "Run the tests", "Subagent: research". */
export function currentStepLabel(view: MessageView | undefined): string {
  if (!view) return 'Working…'
  if (view.kind === 'reasoning') return view.streaming ? stepTold(view.text) ?? 'Thinking…' : 'Thought'
  if (view.kind === 'subagent') return `Subagent: ${view.name}`
  if (view.kind === 'tool') {
    if (view.name === 'wait_agent') return 'Waiting for its subagents'
    const { text, detail } = stepTitle(view)
    return detail === undefined ? text : `${text} ${detail}`
  }
  return 'Working…'
}

/** "Run the tests · 4 steps · 1 failed · 12s" for a running group; `now` is epoch seconds. */
export function runningLabel(group: Pick<Group, 'current' | 'steps' | 'startedAt' | 'now'> & Partial<Pick<Group, 'views'>>, now: number): string {
  const parts = [group.now ?? currentStepLabel(group.current)]
  if (group.steps > 1) parts.push(`${String(group.steps)} steps`)
  const failed = failedIn(group.views ?? [])
  if (failed > 0) parts.push(`${String(failed)} failed`)
  if (group.startedAt !== undefined && now >= group.startedAt) parts.push(formatDuration(now - group.startedAt))
  return parts.join(' · ')
}

/**
 * A stretch of a turn's steps behind one summary row; `children` is the full timeline. A finished one reads
 * "Ran 3 commands, read 2 files"; a running one shows our moving dots and what it is doing now, with a live timer.
 */
export function TurnGroup({ group, open, onOpenChange, children }: { group: Group; open: boolean; onOpenChange(open: boolean): void; children: ReactNode }) {
  const now = useNow(group.running === true)
  const content = useId()
  const images = group.views.flatMap((v) => (v.kind === 'tool' ? v.images ?? [] : []))
  const failed = failedIn(group.views)
  const parts = group.running ? [] : groupParts(group).filter((part) => !isFailed(part))
  return (
    <VStack gap={2} data-testid="turn-group" data-running={group.running ? '' : undefined}>
      <HStack gap={3} vAlign="center">
        <StackItem size="fill">
          <button type="button" aria-expanded={open} aria-controls={open ? content : undefined} onClick={() => onOpenChange(!open)} {...stylex.props(styles.line)}>
            {group.running && <ThinkingOrb state="working" size={20} aria-hidden="true" />}
            <Text color="inherit" maxLines={1}>
              {group.running ? runningLabel(group, now) : parts.map((part, i) => (
                <Fragment key={i}>
                  {joint(parts, i)}{part.text}
                  {part.name !== undefined && <span {...stylex.props(styles.name)}>{` ${part.name}`}</span>}
                </Fragment>
              ))}
            </Text>
            {!group.running && failed > 0 && <span {...stylex.props(styles.failed)}>{`${String(failed)} failed`}</span>}
            <span {...stylex.props(styles.arrow, open && styles.arrowOpen)}><Icon icon={ChevronRightIcon} size="xsm" color="inherit" /></span>
          </button>
        </StackItem>
        {!open && images.length > 0 && <ToolImages images={images} isSmall />}
      </HStack>
      {open && <VStack id={content} gap={2}>{children}</VStack>}
    </VStack>
  )
}
