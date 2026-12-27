'use client'

/**
 * One machine in the rack: name, a live status line, what it is, a row of facts
 * and its actions, built on the shared entity card (the name link covers the card).
 */
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack } from '@astryxdesign/core/HStack'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Spinner } from '@astryxdesign/core/Spinner'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { VStack } from '@astryxdesign/core/VStack'
import { ChatBubbleLeftEllipsisIcon, PlayIcon, StopIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import type { SandboxEnvironment, SandboxPlace, SandboxTemplate } from '@/api/types'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { useInBotMode, useSectionHref } from '@/ui/shell/section-href'
import { canChatIn } from './format'
import { cardName, imageShort, statusLine, templateFacts, unavailableText } from './overview'

export interface EnvironmentCardProps {
  env: SandboxEnvironment
  template?: SandboxTemplate
  places: SandboxPlace[]
  /** Say where it runs: only worth it when sandboxes run in several places. */
  hasWhere?: boolean
  chats: number | null
  /** The bots working on this computer (Bot mode's list). */
  users?: readonly string[]
  busy: boolean
  onRename(): void
  onDelete(): void
  onLifecycle(action: 'start' | 'stop'): void
}

export function EnvironmentCard({ env, template, places, hasWhere = false, chats, users, busy, onRename, onDelete, onLifecycle }: EnvironmentCardProps) {
  const router = useRouter()
  const href = useSectionHref()
  const inBots = useInBotMode()
  const name = cardName(env)
  const line = statusLine(env, places, Date.now(), hasWhere)
  const state = env.sandbox?.state
  const down = unavailableText(env, places) !== null
  const live = state === 'running' && !down
  const stopped = state === 'stopped' && !down
  const facts = templateFacts(template)
  const image = env.sandbox?.image ?? template?.image
  const gpus = env.sandbox?.gpus ?? template?.gpus
  const gpuText = gpus === 'all' ? 'All GPUs' : typeof gpus === 'number' && gpus > 0 ? `${gpus} ${gpus === 1 ? 'GPU' : 'GPUs'}` : null
  const isElsewhere = env.provider_metadata?.['made_elsewhere'] === '1'
  const origin = isElsewhere ? 'Made elsewhere' : env.template_id ? (template?.name || 'Deleted template') : 'Custom'
  const open = href(`/sandboxes/${env.id}`)
  const menu = [
    { label: 'Open', onClick: () => router.push(open) },
    { label: 'Rename', onClick: onRename },
    { type: 'divider' as const },
    { label: isElsewhere ? 'Remove from here' : 'Delete', variant: 'destructive' as const, onClick: onDelete },
  ]
  const hasFacts = image || facts.cpu || facts.memory || gpuText || facts.internet || (chats ?? 0) > 0
  return (
    <EntityCard
      href={open}
      title={name}
      trailing={
        // Quiet icon actions with tooltips instead of a row of text buttons.
        <HStack gap={1} vAlign="center">
          {canChatIn(env) && !down && !inBots && <IconButton label="New chat here" tooltip="New chat here" size="sm" variant="ghost" icon={<Icon icon={ChatBubbleLeftEllipsisIcon} />} onClick={() => router.push(`/?environment=${encodeURIComponent(env.id)}`)} />}
          {stopped && <IconButton label="Start" tooltip="Start" size="sm" variant="ghost" icon={<Icon icon={PlayIcon} />} isLoading={busy} onClick={() => onLifecycle('start')} />}
          {live && <IconButton label="Stop" tooltip="Stop" size="sm" variant="ghost" icon={<Icon icon={StopIcon} />} isLoading={busy} onClick={() => onLifecycle('stop')} />}
          <MoreMenu label={`More options for ${name}`} size="sm" alignment="end" isDisabled={busy} items={menu} />
        </HStack>
      }
    >
      <VStack gap={2}>
        <HStack gap={2} vAlign="center">
          {busy || line.busy ? <Spinner size="sm" /> : <StatusDot variant={line.variant} isPulsing={line.variant === 'success'} label={down ? 'Place unavailable' : line.variant === 'success' ? 'Running' : line.variant === 'error' ? 'Failed' : 'Not running'} />}
          <Text type="supporting" weight={live || line.busy || line.variant === 'error' ? 'medium' : 'normal'} color={live || line.busy ? 'primary' : 'secondary'} maxLines={2}>{line.text}</Text>
        </HStack>
        <Text type="supporting" color="secondary" maxLines={1}>{origin}</Text>
        {users !== undefined && users.length > 0 && <Text type="supporting" color="secondary" maxLines={2}>Bots: {users.join(', ')}</Text>}
        {hasFacts && (
          <HStack gap={4} vAlign="center" wrap="wrap">
            {image && <Tooltip content={image}><Text type="code" color="secondary" maxLines={1}>{imageShort(image)}</Text></Tooltip>}
            {[facts.cpu, facts.memory, gpuText, facts.internet, (chats ?? 0) > 0 ? `${chats} ${chats === 1 ? 'chat' : 'chats'}` : null]
              .filter((f): f is string => Boolean(f))
              .map((f) => <Text key={f} type="supporting" color="secondary">{f}</Text>)}
          </HStack>
        )}
      </VStack>
    </EntityCard>
  )
}

/** A section of the list: a small heading with its count, then a grid of cards. */
export function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <VStack gap={2} role="group" aria-label={title}>
      <HStack gap={2} vAlign="center">
        <Text type="label" weight="medium">{title}</Text>
        <Text type="supporting" color="secondary">{count}</Text>
      </HStack>
      <CardGrid label={title} layout="rows">{children}</CardGrid>
    </VStack>
  )
}
