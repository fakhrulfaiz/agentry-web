/**
 * Plugins, Connect agents tab: the agents Agentry may support later, so people can see what is coming.
 * Logos come from Composio's logo host where it has a real one; the rest use a letter avatar.
 */
import { Avatar } from '@astryxdesign/core/Avatar'
import { Card } from '@astryxdesign/core/Card'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { AppLogo } from '@/ui/shared/AppLogo'

interface Later {
  name: string
  /** Composio logo slug, when it has a real logo. */
  logo?: string
  what: string
}

const LATER: readonly Later[] = [
  { name: 'Codex', logo: 'openai', what: "OpenAI's coding agent, with your ChatGPT or OpenAI account" },
  { name: 'Gemini CLI', logo: 'gemini', what: "Google's coding agent in the terminal" },
  { name: 'Cursor', logo: 'cursor', what: "Cursor's agent, run from its command line" },
  { name: 'Grok', logo: 'grok', what: "xAI's agent" },
  { name: 'OpenClaw', logo: 'openclaw', what: 'An open-source personal agent' },
  { name: 'OpenCode', what: 'An open-source coding agent for the terminal' },
  { name: 'Any ACP agent', what: 'Agents that speak the Agent Client Protocol, such as Hermes' },
  { name: 'Your own agents', what: 'LangGraph or CrewAI agents you run yourself' },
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
              startContent={agent.logo ? <AppLogo slug={agent.logo} name={agent.name} size={20} /> : <Avatar name={agent.name} size={20} tooltip={false} />}
              endContent={<Text type="supporting" color="secondary">Later</Text>}
            />
          ))}
        </List>
      </Card>
    </VStack>
  )
}
