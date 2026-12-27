'use client'

/**
 * A site an agent or bot published (`publish_site`): the address, Open, Copy link, "Updated" when the same name was
 * published again, and the files that were left out under a small disclosure. Generic: any chat can show it.
 */
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Card } from '@astryxdesign/core/Card'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { PublishSiteResult } from '@/api/types'
import { destinationLabel, siteSize } from '@/chat/publish-site'
import { CopyButton } from '@/ui/shared/CopyButton'

export function PublishCard({ site }: { site: PublishSiteResult }) {
  return (
    <Card padding={3} width="100%" data-testid="publish-card">
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text weight="medium">{site.name}</Text>
          <Text type="supporting" color="secondary">{site.republished ? 'Updated' : 'Published'} · {destinationLabel(site.destination)} · {siteSize(site.files, site.size_bytes)}</Text>
        </HStack>
        <HStack gap={2} vAlign="center">
          <StackItem size="fill"><Link href={site.url} target="_blank" rel="noopener noreferrer"><Text maxLines={1}>{site.url}</Text></Link></StackItem>
          <IconButton label="Open" tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} size="sm" variant="ghost" href={site.url} target="_blank" rel="noopener noreferrer" />
          <CopyButton text={site.url} label="Copy link" />
        </HStack>
        {site.skipped.length > 0 && (
          <Collapsible defaultIsOpen={false} trigger={<Text type="supporting" color="secondary">{site.skipped.length === 1 ? '1 file was left out' : `${String(site.skipped.length)} files were left out`}</Text>}>
            <VStack gap={0.5} paddingBlockStart={1}>
              {site.skipped.map((path) => <Text key={path} type="supporting" color="secondary" maxLines={1}>{path}</Text>)}
            </VStack>
          </Collapsible>
        )}
      </VStack>
    </Card>
  )
}
