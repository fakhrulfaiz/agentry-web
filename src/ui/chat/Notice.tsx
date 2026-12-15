'use client'

import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import type { MessageView } from '@/chat/reducer'

type NoticeView = Extract<MessageView, { kind: 'notice' }>

const STATUS = { failed: 'error', interrupted: 'warning', cancelled: 'info' } as const
const TITLE = { failed: 'The turn failed', interrupted: 'The server restarted while this was running', cancelled: 'Stopped' } as const

/** A failed, interrupted or stopped turn: Retry resends the message; a restart-interrupted turn gets Continue, which picks up where it stopped. */
export function Notice({ view, onRetry, onContinue }: { view: NoticeView; onRetry?: () => void; onContinue?: () => void }) {
  const interrupted = view.level === 'interrupted'
  const description = !interrupted && view.message && view.message !== TITLE[view.level] ? view.message : undefined
  return (
    <Banner
      status={STATUS[view.level]}
      title={TITLE[view.level]}
      description={description}
      endContent={interrupted
        ? (onContinue ? <Button label="Continue" size="sm" onClick={onContinue} /> : undefined)
        : (onRetry ? <Button label="Retry" size="sm" onClick={onRetry} /> : undefined)}
    />
  )
}
