'use client'

/** One published site from the office's showroom: open, copy the link, or unpublish. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import Link from 'next/link'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { PublishedSite } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { useFocusFirstControl } from '@/ui/chat/focus'
import { CopyButton } from '@/ui/shared/CopyButton'
import { OfficePanel } from './OfficePanel'

export function SitePanel({ site, publisher, onRemoved, onClose }: {
  site: PublishedSite
  /** The bot that published it, when one did. */
  publisher: string | undefined
  onRemoved(id: string): void
  onClose(): void
}) {
  const actions = useFocusFirstControl<HTMLDivElement>()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const unpublish = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.unpublish(site.id)
      onRemoved(site.id)
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : `Could not unpublish ${site.name}.`)
      setBusy(false)
    }
  }

  return (
    <OfficePanel label={`Published site ${site.name}`} title={site.name} extra={<Link href="/published">All published</Link>} onClose={onClose}>
      <Text color="secondary" wordBreak="break-all">{site.url}</Text>
      <Text type="supporting" color="secondary">
        {publisher ? `${publisher} · ` : ''}{new Date(site.updated_at * 1000).toLocaleString()}
      </Text>
      <div ref={actions}>
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Button label="Open site" variant="primary" onClick={() => window.open(site.url, '_blank', 'noopener,noreferrer')} />
          <CopyButton text={site.url} label="Copy link" />
          {!confirming && <Button label="Unpublish" variant="ghost" onClick={() => setConfirming(true)} />}
        </HStack>
      </div>
      {confirming && (
        <>
          <Text type="supporting">The link stops working for everyone.</Text>
          <HStack gap={2}>
            <Button label="Unpublish it" variant="destructive" isLoading={busy} onClick={() => void unpublish()} />
            <Button label="Keep" variant="secondary" onClick={() => setConfirming(false)} />
          </HStack>
        </>
      )}
      {error && <Banner status="error" title={error} />}
    </OfficePanel>
  )
}
