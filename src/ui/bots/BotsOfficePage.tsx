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
import { useMemo, useState } from 'react'
import { chatHref } from './room-navigation'
import { botRows } from './bot-rows'
import { BotDock } from './BotDock'
import { useBotRoster } from './use-bot-roster'
import { PageTitle } from '@/ui/shared/PageTitle'
import { botShapeFor } from './office/bot-shape'
import type { OfficeBot } from './office/BotAvatar'

const BotsOfficeScene = dynamic(() => import('./office/BotsOfficeScene'), { ssr: false })

export function BotsOfficePage() {
  const router = useRouter()
  const roster = useBotRoster()
  const [walkMode, setWalkMode] = useState(false)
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
    // Per-bot shirt colour; the CEO wears a dark suit tint at the exec desk.
    tint: row.bot.crowned ? '#23272f' : botShapeFor(row.bot.id, row.bot.name).color,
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
            <Button
              label={walkMode ? 'Exit walk' : 'Walk in office'}
              variant={walkMode ? 'secondary' : 'primary'}
              onClick={() => setWalkMode((w) => !w)}
            />
            <Button label="All bots" variant="secondary" onClick={() => router.push('/bots')} />
          </HStack>
          {walkMode && (
            <Text color="secondary">
              You are the gold-shirt character by the door. WASD / arrow keys move · Shift runs ·
              drag to look around · scroll to zoom · click a bot (or its desk) to open its chat.
            </Text>
          )}
          {roster.error && <Banner status="error" title={roster.error} />}
          {!roster.loaded ? <Spinner size="sm" label="Loading your bots…" /> : (
            <>
              <div style={{ width: '100%', height: 'min(74vh, 760px)', minHeight: 440, borderRadius: 16, overflow: 'hidden', border: '1px solid var(--color-border-secondary, #dfe3ea)' }}>
                <BotsOfficeScene bots={bots} walkMode={walkMode} />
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
