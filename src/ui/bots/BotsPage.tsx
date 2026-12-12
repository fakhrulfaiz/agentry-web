'use client'

/**
 * The Bot launcher: a calm list of contacts. Talking to one opens its chat.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Bot } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid } from '@/ui/cards/EntityCard'
import { BotContactCard } from './BotContactCard'
import { botComputerRow } from './computer'
import { groupBots } from './bot-sections'
import { DepartmentNameDialog } from './DepartmentDialogs'
import { BotDock } from './BotDock'
import { chatHref } from './room-navigation'
import { useBotRoster } from './use-bot-roster'
import { useNewBot } from './use-new-bot'
import { PageTitle } from '@/ui/shared/PageTitle'

export function BotsPage() {
  const router = useRouter()
  const { bots, departments, computers, error, loaded, refresh } = useBotRoster()
  const [naming, setNaming] = useState(false)
  const [menuError, setMenuError] = useState<string | null>(null)
  const grouped = groupBots(bots, departments)
  const { addBot, error: addError, busy } = useNewBot()

  const talk = (bot: Bot) => router.push(chatHref(bot.id))
  const shownError = addError ?? menuError ?? error
  return (
    <BotDock scrollContent>
    <Layout height="auto" padding={4} contentWidth={900}>
      {/* contentWidth replaces the Layout padding with centring padding (0 on a phone), so the column keeps its own margin. */}
      <VStack gap={5} paddingBlock={10} paddingInline={4}>
        <VStack gap={1}>
          <PageTitle>Bots</PageTitle>
          <Text color="secondary">Chat with one of your bots.</Text>
          <HStack gap={2} wrap="wrap">
            <Button label="New bot" variant="primary" isLoading={busy} onClick={() => void addBot()} />
            <Button label="New department" variant="secondary" onClick={() => setNaming(true)} />
            <Button label="Office" variant="secondary" onClick={() => router.push('/bots/office')} />
          </HStack>
        </VStack>
        {shownError !== null && <Banner status="error" title={shownError} endContent={<Text type="supporting">Try again.</Text>} />}
        {!loaded ? (
          <Spinner size="sm" label="Loading your bots…" />
        ) : bots.length === 0 ? (
          <Text type="supporting" color="secondary">No bots yet.</Text>
        ) : (
          <VStack gap={4}>
            {grouped.crown !== null && (
              <CardGrid label="Agentry" layout="compact">
                <BotContactCard bot={grouped.crown} computer={botComputerRow(computers, grouped.crown.id)} departments={departments} onTalk={talk} onError={setMenuError} />
              </CardGrid>
            )}
            {grouped.sections.map((section) => (
              <VStack key={section.id} gap={2}>
                <Heading level={2}>{section.label}</Heading>
                {section.bots.length === 0
                  ? <Text type="supporting" color="secondary">No bots yet.</Text>
                  : (
                    <CardGrid label={section.label} layout="compact">
                      {section.bots.map((bot) => <BotContactCard key={bot.id} bot={bot} computer={botComputerRow(computers, bot.id)} departments={departments} onTalk={talk} onError={setMenuError} />)}
                    </CardGrid>
                  )}
              </VStack>
            ))}
          </VStack>
        )}
        <DepartmentNameDialog isOpen={naming} department={null} onClose={() => setNaming(false)} onDone={() => void refresh()} />
      </VStack>
    </Layout>
    </BotDock>
  )
}
