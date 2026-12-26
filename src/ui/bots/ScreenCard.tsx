'use client'

/**
 * A small live screen above a bot chat's composer while a desktop bot works: "<Bot> is using its computer"
 * and a Watch button that opens the larger Watch panel. It shows nothing when the bot is idle, is not a
 * desktop, or the Watch panel is already open.
 */
import { EyeIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import type { Bot } from '@/api/types'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'
import { Entrance } from '@/ui/shared/Entrance'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { RemoteScreen } from '@/ui/shared/RemoteScreen'
import { computerOf, screenUrl, streamUrl } from './computer'
import { botPanel, useBotPanelView } from './panel-store'

const styles = stylex.create({
  screen: { inlineSize: 240, flexShrink: 0 },
})

const noInput = async () => undefined

/** The desktop's environment id when this bot is a desktop bot with a computer made; otherwise null. */
export function desktopEnvironmentOf(bot: Bot | undefined): string | null {
  if (bot === undefined) return null
  const computer = computerOf(bot)
  return computer.kind === 'desktop' ? computer.environment_id : null
}

export function ScreenCard({ bot, isBusy }: { bot: Bot | undefined; isBusy: boolean }) {
  const view = useBotPanelView()
  const reduced = usePrefersReducedMotion()
  const environmentId = desktopEnvironmentOf(bot)
  if (bot === undefined || environmentId === null || !isBusy || view === 'watch') return null
  const card: ReactNode = (
    <Card padding={2}>
      <HStack gap={3} vAlign="center">
        <VStack xstyle={styles.screen}>
          <FullscreenFrame>
          <RemoteScreen
            url={screenUrl(environmentId)}
            streamUrl={streamUrl(environmentId)}
            isLive
            alt={`${bot.name}’s screen`}
            width={1280}
            height={800}
            isControlling={false}
            onInput={noInput}
            label=""
            waitingText="Starting the desktop…"
            failedText="The screen is not answering."
          />
          </FullscreenFrame>
        </VStack>
        <VStack gap={2}>
          <Text type="supporting">{bot.name} is using its computer</Text>
          <IconButton label="Watch" tooltip="Watch" icon={<Icon icon={EyeIcon} size="sm" />} size="sm" variant="secondary" onClick={() => botPanel.open('watch')} />
        </VStack>
      </HStack>
    </Card>
  )
  return reduced ? card : <Entrance>{card}</Entrance>
}
