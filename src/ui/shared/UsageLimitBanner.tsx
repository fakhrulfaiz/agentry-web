'use client'

/** The notice for a turn the API refused because a spending limit is reached, with Change limit (opens Settings → Usage & limits). */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { settingsHref } from '@/ui/settings/settings-index'

export function UsageLimitBanner({ message }: { message: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  return (
    <Banner
      status="warning"
      container="section"
      title={message}
      endContent={<Button label="Change limit" size="sm" onClick={() => router.replace(settingsHref(pathname, params?.toString() ?? '', 'usage'), { scroll: false })} />}
    />
  )
}
