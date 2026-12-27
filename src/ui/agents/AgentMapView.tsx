'use client'

/**
 * What an agent is made of as a picture (`src/agents/map.ts` reads it from the settings), with the details of the part you
 * choose beside it, or in its place where there is no room. Edit goes to the section that changes the part; an agent it hands
 * work to opens over the editor, so unsaved changes stay.
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import { AcademicCapIcon, ArrowTopRightOnSquareIcon, BookOpenIcon, ChatBubbleLeftRightIcon, ClockIcon, CodeBracketIcon, ComputerDesktopIcon, CpuChipIcon, CubeIcon, ExclamationTriangleIcon, GlobeAltIcon, PencilIcon, PuzzlePieceIcon, ServerStackIcon, ShieldCheckIcon, UserGroupIcon, UserIcon, UsersIcon, WindowIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AgentMap, MapItem, MapPart, MapTarget } from '@/agents/map'
import { mapPicture } from '@/agents/map-picture'
import type { Harness } from '@/coding/tools'
import { AppLogo } from '@/ui/shared/AppLogo'
import { DefinitionRow } from '@/ui/shared/DefinitionRow'
import { AgentAvatar } from './AgentAvatar'
import { AgentEditorDialog } from './AgentEditorDialog'
import { AgentPicture, type NodeState } from './AgentPicture'
import { brainIcon } from './brain-options'
import { DetailsHead, Part, Words } from './ExternalAgentDetails'
import { ExternalAgentDialog } from './ExternalAgentDialog'

/** The icons a part can name. */
const ICONS = { brain: CpuChipIcon, tools: WrenchScrewdriverIcon, own: WrenchScrewdriverIcon, skills: BookOpenIcon, apps: PuzzlePieceIcon, servers: ServerStackIcon, learning: AcademicCapIcon, browser: GlobeAltIcon, screen: ComputerDesktopIcon, subagents: UsersIcon, agents: UserGroupIcon, coding: CodeBracketIcon, approvals: ShieldCheckIcon, computer: WindowIcon, clock: ClockIcon, messages: ChatBubbleLeftRightIcon, person: UserIcon } as const

const LINE = colorVars['--color-border']
const styles = stylex.create({
  beside: { flexGrow: 1, minBlockSize: 0, minInlineSize: 0, display: 'flex' },
  picture: { display: 'flex', flexDirection: 'column', flexGrow: 1, flexBasis: 0, minInlineSize: 0, minBlockSize: 0 },
  aside: { boxSizing: 'border-box', padding: 24, inlineSize: 320, flexShrink: 0, overflowY: 'auto', borderStyle: 'solid', borderColor: LINE, borderWidth: 0, borderInlineStartWidth: 1 },
  banner: { padding: 16 },
  waiting: { flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28, padding: 32 },
  list: { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 },
  row: { display: 'flex', alignItems: 'flex-start', gap: 10, minInlineSize: 0 },
  words: { flexGrow: 1, minInlineSize: 0, overflowWrap: 'anywhere' },
  slot: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, inlineSize: 22, blockSize: 24 },
  count: { fontVariantNumeric: 'tabular-nums' },
})

/** One width for logos, avatars and icons, so the names line up. */
const iconOf = (part: MapPart, isPicked = false): ReactNode => <span aria-hidden="true" {...stylex.props(styles.slot)}>{pictureOf(part, isPicked)}</span>

function pictureOf(part: MapPart, isPicked: boolean): ReactNode {
  if (part.brain !== undefined) return brainIcon(part.brain, part.title)
  if (part.logo !== undefined) return <AppLogo slug={part.logo} name={part.title} size={16} />
  if (part.avatar !== undefined) return <AgentAvatar avatar={part.avatar} size="xs" />
  return <Icon icon={ICONS[part.icon as keyof typeof ICONS] ?? CubeIcon} size="sm" color={isPicked ? 'accent' : 'secondary'} />
}

function Item({ item, onOpen }: { item: MapItem; onOpen(target: MapTarget): void }) {
  const { open } = item
  return (
    <li {...stylex.props(styles.row)}>
      {item.logo !== undefined ? <AppLogo slug={item.logo} name={item.title} size={16} /> : item.avatar !== undefined ? <AgentAvatar avatar={item.avatar} size="xs" /> : null}
      <span {...stylex.props(styles.words)}>
        <Text display="block">{item.title}</Text>
        {item.note !== undefined && (
          <HStack gap={1} vAlign="start">
            {item.isProblem && <Icon icon={ExclamationTriangleIcon} size="sm" color="warning" />}
            <Text type="supporting" color="secondary" maxLines={2}>{item.note}</Text>
          </HStack>
        )}
      </span>
      {open !== undefined && <Button label={`Open ${item.title}`} size="sm" variant="ghost" {...(open.kind === 'link' ? { href: open.href } : { onClick: () => onOpen(open) })}>Open</Button>}
    </li>
  )
}

function PartDetails({ part, canEdit, onEdit, onOpen, onClose }: { part: MapPart; canEdit: boolean; onEdit(section: string): void; onOpen(target: MapTarget): void; onClose(): void }) {
  const { open } = part
  return (
    <VStack gap={5}>
      <DetailsHead title={part.title} icon={iconOf(part)} closeLabel={`Close ${part.title}`} onClose={onClose}>{part.id === 'brain' ? 'Brain' : part.isProblem && part.lists === undefined ? part.note : undefined}</DetailsHead>
      {(open !== undefined || canEdit || part.editHref !== undefined) && (
        <HStack gap={2}>
          {open !== undefined && <IconButton label="Open" tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} size="sm" variant="ghost" {...(open.kind === 'link' ? { href: open.href } : { onClick: () => onOpen(open) })} />}
          {canEdit && <IconButton label="Edit" tooltip="Edit" icon={<Icon icon={PencilIcon} size="sm" />} size="sm" variant="ghost" onClick={() => onEdit(part.edit!)} />}
          {part.editHref !== undefined && <IconButton label="Edit" tooltip="Edit" icon={<Icon icon={PencilIcon} size="sm" />} size="sm" variant="ghost" href={part.editHref} />}
        </HStack>
      )}
      {(part.facts ?? []).length > 0 && <VStack gap={3}>{part.facts!.map((fact) => <DefinitionRow key={fact.label} label={fact.label}>{fact.value}</DefinitionRow>)}</VStack>}
      {(part.texts ?? []).map((text) => <Part key={text.title} title={text.title}><Words isQuote={text.title === 'Instructions'}>{text.body}</Words></Part>)}
      {(part.lists ?? []).map((group) => (
        <VStack key={group.title} gap={3}>
          <HStack gap={2} vAlign="center">
            <StackItem size="fill"><Heading level={4}>{group.title}</Heading></StackItem>
            {group.items.length > 1 && <span {...stylex.props(styles.count)}><Text type="supporting" color="secondary">{group.items.length}</Text></span>}
          </HStack>
          <ul aria-label={group.title} {...stylex.props(styles.list)}>{group.items.map((item, i) => <Item key={i} item={item} onOpen={onOpen} />)}</ul>
        </VStack>
      ))}
    </VStack>
  )
}

export function AgentMapView({ map, label, about, isStacked = false, hasFailed = false, onRetry, canEdit = () => true, onEdit, harnesses, onChanged, states }: {
  /** `null` while what it names is being read. */
  map: AgentMap | null
  label: string
  /** Shown while no part is chosen. */
  about?: ReactNode
  /** One column: the details take the picture's place. */
  isStacked?: boolean
  hasFailed?: boolean
  onRetry?(): void
  /** Whether a section can be opened from here. */
  canEdit?(section: string): boolean
  onEdit(section: string): void
  harnesses: readonly Harness[]
  /** An agent opened from here was saved or deleted. */
  onChanged?(): void
  states?: Readonly<Record<string, NodeState>>
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [opened, setOpened] = useState<MapTarget | null>(null)
  const root = useRef<HTMLDivElement>(null)
  /** The node to give the focus back to once the picture shows again. */
  const back = useRef<string | null>(null)
  const picture = useMemo(() => (map === null ? null : mapPicture(map, isStacked)), [map, isStacked])
  const part = picture?.nodes.find((node) => node.path === selected)?.part
  const close = () => { back.current = selected; setSelected(null) }
  const select = (path: string | null) => {
    setSelected(path)
    if (isStacked && path !== null) root.current?.scrollIntoView?.({ block: 'start' })
  }
  useEffect(() => {
    // One column: the picture was away, or the details just took its place, and the button that had the focus with it.
    if (selected === null && back.current !== null) {
      const path = back.current
      back.current = null
      const nodes = [...root.current?.querySelectorAll<HTMLElement>('[data-path]') ?? []]
      nodes.find((node) => node.dataset.path === path)?.focus()
    } else if (selected !== null && isStacked) root.current?.querySelector<HTMLElement>('[data-part-details] button')?.focus({ preventScroll: true })
  }, [selected, isStacked])

  const banner = hasFailed && <div {...stylex.props(styles.banner)}><Banner status="warning" title="Some names could not be read." endContent={onRetry === undefined ? undefined : <Button label="Try again" size="sm" onClick={onRetry} />} /></div>
  const details = part === undefined ? null : (
    <div role="region" aria-label={part.title} data-part-details="">
      <PartDetails key={part.id} part={part} canEdit={part.edit !== undefined && canEdit(part.edit)} onEdit={onEdit} onOpen={setOpened} onClose={close} />
    </div>
  )
  const drawn = picture === null ? (
    <div role="status" aria-busy="true" aria-label="Loading overview" {...stylex.props(styles.waiting)}>
      <Skeleton width={84} height={26} />
      <Skeleton width={196} height={46} index={1} />
      <Skeleton width={84} height={26} index={2} />
    </div>
  ) : <AgentPicture picture={picture} label={label} selected={part === undefined ? null : selected} onSelect={select} isWhole={isStacked} iconOf={(item, isPicked) => (item.part === undefined ? undefined : iconOf(item.part, isPicked))} {...(states === undefined ? {} : { states })} />
  return (
    <div ref={root} {...stylex.props(!isStacked && styles.beside)}>
      {isStacked ? <VStack gap={4}>{details ?? <>{banner}{drawn}{about}</>}</VStack> : (
        <>
          <div {...stylex.props(styles.picture)}>{banner}{drawn}</div>
          <div {...stylex.props(styles.aside)}>{details ?? about}</div>
        </>
      )}
      <AgentEditorDialog target={opened?.kind === 'agent' ? { kind: 'edit', agentId: opened.id, isOver: true } : null} onClose={() => setOpened(null)} onSaved={(change) => { if (change === 'deleted') setOpened(null); onChanged?.() }} />
      <ExternalAgentDialog id={opened?.kind === 'external' ? opened.id : null} entry={harnesses.find((entry) => opened?.kind === 'external' && entry.id === opened.id)} onClose={() => setOpened(null)} onLookedAgain={() => onChanged?.()} isOverEditor />
    </div>
  )
}
