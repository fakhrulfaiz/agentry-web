'use client'

/** The notice for a turn the API refused because a spending limit is reached, with Change limit (opens Settings → Usage & limits). */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { showSettings } from '@/ui/settings/settings-index'

export function UsageLimitBanner({ message }: { message: string }) {
  return (
    <Banner
      status="warning"
      container="section"
      title={message}
      endContent={<Button label="Change limit" size="sm" onClick={() => showSettings('usage')} />}
    />
  )
}
