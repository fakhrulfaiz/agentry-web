'use client'

/**
 * The frame for a shared page shown in Bot mode (Routines, Files, Apps, Computers, Published): the Bot dock beside
 * it (the Inbox opens there) and, with `scoped`, the page narrowed to the bots through `PageScopeProvider`.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import type { ReactNode } from 'react'
import { PageScopeProvider } from '@/ui/shared/page-scope'
import { BotDock } from './BotDock'
import { useBotScope } from './use-bot-scope'

function Scoped({ children }: { children: ReactNode }) {
  const { scope, error, retry } = useBotScope()
  if (scope !== null) return <PageScopeProvider scope={scope}>{children}</PageScopeProvider>
  return (
    <VStack padding={6} gap={3} hAlign="center">
      {error !== null
        ? <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={retry} />} />
        : <Spinner label="Loading…" aria-label="Loading" />}
    </VStack>
  )
}

export function BotPageFrame({ scoped = true, children }: { scoped?: boolean; children: ReactNode }) {
  return <BotDock scrollContent>{scoped ? <Scoped>{children}</Scoped> : children}</BotDock>
}
