/**
 * Plugins, Connect agents tab: the agents Agentry may support later, so people can see what is coming.
 * Logos come from Composio's logo host.
 */
import { Card } from '@astryxdesign/core/Card'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { AppLogo } from '@/ui/shared/AppLogo'

interface Later {
  name: string
  /** Composio logo slug. */
  logo: string
  what: string
}

const LATER: readonly Later[] = [
  { name: 'Cursor', logo: 'cursor', what: "Cursor's agent, run from its command line" },
  { name: 'Grok', logo: 'grok', what: "xAI's agent" },
  { name: 'OpenClaw', logo: 'openclaw', what: 'An open-source personal agent' },
]

export function LaterAgents() {
  return (
    <VStack gap={2}>
      <Text weight="semibold">Coming later</Text>
      <Card padding={2}>
        <List hasDividers density="compact" aria-label="Agents coming later">
          {LATER.map((agent) => (
            <ListItem
              key={agent.name}
              label={agent.name}
              description={agent.what}
              startContent={<AppLogo slug={agent.logo} name={agent.name} size={20} />}
              endContent={<Text type="supporting" color="secondary">Later</Text>}
            />
          ))}
        </List>
      </Card>
    </VStack>
  )
}
