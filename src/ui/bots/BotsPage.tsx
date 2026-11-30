'use client'

/**
 * The Bot launcher: a calm list of contacts. Talking to one opens its chat.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { Layout } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import type { Bot } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid } from '@/ui/cards/EntityCard'
import { BotContactCard } from './BotContactCard'
import { chatHref } from './room-navigation'
import { useBotRoster } from './use-bot-roster'

export function BotsPage() {
  const router = useRouter()
  const { bots, error, refresh } = useBotRoster()

  const talk = (bot: Bot) => router.push(chatHref(bot.id))
  const shownError = error
  return (
    <Layout height="auto" padding={4} contentWidth={900}>
      <VStack gap={5} paddingBlock={6}>
        <VStack gap={1}>
          <Heading level={1} type="display-2">Bot</Heading>
          <Text color="secondary">Chat with one of your bots.</Text>
        </VStack>
        {shownError !== null && <Banner status="error" title={shownError} endContent={<Text type="supporting">Try again.</Text>} />}
        {bots.length === 0 ? (
          <Text type="supporting" color="secondary">No bots yet.</Text>
        ) : (
          <CardGrid label="Your bots" layout="compact">
            {bots.map((bot) => (
              <BotContactCard
                key={bot.id}
                bot={bot}
                bots={bots}
                onTalk={talk}
                onChanged={() => { void refresh() }}
              />
            ))}
          </CardGrid>
        )}
      </VStack>
    </Layout>
  )
}
