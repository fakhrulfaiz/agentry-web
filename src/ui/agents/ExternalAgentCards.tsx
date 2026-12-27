'use client'

/** The external agents on the Agents page, as cards or rows; each opens in place. */
import { Heading } from '@astryxdesign/core/Heading'
import { Icon } from '@astryxdesign/core/Icon'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import type { MouseEvent } from 'react'
import { externalHref, frameworkName } from '@/agents/external'
import type { Harness } from '@/coding/tools'
import { CardGrid, EntityCard, Fact } from '@/ui/cards/EntityCard'
import { ExternalAgentTile } from './ExternalAgentTile'

export function ExternalAgentCards({ agents, view, openInPlace }: {
  agents: readonly Harness[]
  view: 'grid' | 'list'
  openInPlace(href: string): (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  return (
    <VStack gap={3}>
      <Heading level={3} accessibilityLevel={2}>External agents</Heading>
      <CardGrid label="External agents" layout={view === 'list' ? 'compact' : 'grid'}>
        {agents.map((agent) => (
          <EntityCard
            key={agent.id}
            href={externalHref(agent.id)}
            onClick={openInPlace(externalHref(agent.id))}
            title={agent.name}
            leading={<ExternalAgentTile name={agent.name} framework={agent.framework} size={view === 'list' ? 32 : 40} />}
            trailing={<Text type="supporting" color="secondary" maxLines={1}>{agent.default_model ?? ''}</Text>}
            footer={agent.available ? agent.framework !== undefined && <Text type="supporting" color="secondary">{frameworkName(agent.framework)}</Text> : (
              <Fact icon={<Icon icon={ExclamationTriangleIcon} size="sm" color="warning" />}>{agent.reason ?? 'Not available'}</Fact>
            )}
          >
            <Text type="supporting" color="secondary" maxLines={view === 'list' ? 1 : 2}>{agent.description ?? 'No description yet.'}</Text>
          </EntityCard>
        ))}
      </CardGrid>
    </VStack>
  )
}
