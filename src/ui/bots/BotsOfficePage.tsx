'use client'

import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { chatHref } from './room-navigation'
import { botRows } from './bot-rows'
import { BotDock } from './BotDock'
import { useBotRoster } from './use-bot-roster'
import { PageTitle } from '@/ui/shared/PageTitle'
import type { OfficeBot } from './office/BotMarker'

const BotsOfficeScene = dynamic(() => import('./office/BotsOfficeScene'), { ssr: false })

export function BotsOfficePage() {
  const router = useRouter()
  const roster = useBotRoster()
  const rows = useMemo(() => {
    const all = botRows({
      bots: roster.bots,
      rooms: roster.rooms,
      statusByRoomId: roster.statusByRoomId,
      lastAtByRoomId: roster.lastAtByRoomId,
      routineByBotId: roster.routineByBotId,
      query: '',
    })
    return [...all].sort((a, b) => Number(Boolean(b.bot.crowned)) - Number(Boolean(a.bot.crowned)))
  }, [roster.bots, roster.rooms, roster.statusByRoomId, roster.lastAtByRoomId, roster.routineByBotId])

  const bots: OfficeBot[] = rows.map((row) => ({
    id: row.bot.id,
    name: row.bot.name,
    status: row.status,
    isCeo: Boolean(row.bot.crowned),
    onSelect: () => router.push(chatHref(row.bot.id)),
  }))

  return (
    <BotDock scrollContent>
      <Layout height="auto" padding={4} contentWidth={1100}>
        <VStack gap={4} paddingBlock={10} paddingInline={4}>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <VStack gap={1}>
              <PageTitle>Office</PageTitle>
              <Text color="secondary">Your bots in one room. Click a bot to open its chat.</Text>
            </VStack>
            <div style={{ flex: 1 }} />
            <Button label="All bots" variant="secondary" onClick={() => router.push('/bots')} />
          </HStack>
          {roster.error && <Banner status="error" title={roster.error} />}
          {!roster.loaded ? <Spinner size="sm" label="Loading your bots…" /> : (
            <>
              <div style={{ width: '100%', height: 'min(74vh, 760px)', minHeight: 440, borderRadius: 16, overflow: 'hidden', border: '1px solid var(--color-border-secondary, #dfe3ea)' }}>
                <BotsOfficeScene bots={bots} />
              </div>
              {bots.length === 0 && (
                <Text color="secondary">No bots yet — create one from the Bots page and it will appear in the office.</Text>
              )}
            </>
          )}
        </VStack>
      </Layout>
    </BotDock>
  )
}
