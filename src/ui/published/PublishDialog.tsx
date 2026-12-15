'use client'

/**
 * The confirmation before an app goes online: where, and under what name. Nothing is sent until Publish is pressed;
 * Cancel, Escape and closing send nothing. The hosts offered are the usable ones (a saved token, or an Agentry link).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Link } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState, type FormEvent } from 'react'
import { api, ApiError } from '@/api/client'
import type { PublishDestination, PublishDestinationList, PublishedSite, PublishSiteResult, VaultSecretList } from '@/api/types'
import { PUBLISH_HOSTS, usableHosts } from '@/publish/hosts'
import { FormDialog } from '@/ui/shared/FormDialog'

/** A safe address name from a title ("My Deck!" becomes "my-deck"). */
export const slugOf = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 40) || 'site'

export function PublishDialog({ isOpen, onClose, sessionId, appId, title, html, vault, sites, destinations, onPublished }: {
  isOpen: boolean
  onClose(): void
  sessionId: string
  appId: string
  title: string
  /** The whole page to put online. */
  html: string
  /** The Vault (null while unknown or off). */
  vault: VaultSecretList | null
  /** Every published site (the ones from this app are told by `app_id`). */
  sites: PublishedSite[]
  /** What the server says can be published to (null when it could not be asked: the Vault and sites guess). */
  destinations?: PublishDestinationList | null
  onPublished(site: PublishSiteResult): void
}) {
  const hosts = usableHosts(vault, sites, destinations)
  const mine = sites.filter((s) => s.app_id === appId).sort((a, b) => b.updated_at - a.updated_at)
  const last = mine[0]
  const [destination, setDestination] = useState<PublishDestination | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const chosen = destination !== null && hosts.some((h) => h.id === destination) ? destination : (last && hosts.some((h) => h.id === last.destination) ? last.destination : hosts[0]?.id)
  const typed = name ?? last?.name ?? slugOf(title)
  const existing = mine.find((s) => s.destination === chosen && s.name === slugOf(typed))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (chosen === undefined) return
    setBusy(true)
    setError(null)
    try {
      const site = await api.publishSessionApp(sessionId, appId, { destination: chosen, name: typed.trim() || slugOf(title), html })
      setName(null)
      onPublished(site)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not publish. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={`Publish ${title}`}
      isBusy={busy}
      hideCancel={false}
      note={hosts.length > 0 ? 'Anyone with the link can open it.' : undefined}
      action={{ label: 'Publish', isLoading: busy, isDisabled: hosts.length === 0 }}
      onSubmit={(event) => void submit(event)}
    >
      {error !== null && <Banner status="error" title={error} />}
      {hosts.length === 0 ? (
        <VStack gap={2}>
          <Text>There is nowhere to publish yet. Connect Netlify or Vercel, or ask the administrator to set AGENTRY_PUBLIC_URL.</Text>
          <Link href="/published">Open Published</Link>
        </VStack>
      ) : (
        <VStack gap={3}>
          <Selector label="Publish to" options={hosts.map((h) => ({ value: h.id, label: h.name }))} value={chosen} onChange={(v) => setDestination(v as PublishDestination)} />
          <TextInput label="Name" value={typed} onChange={setName} autoComplete="off" />
          {existing !== undefined && <Text type="supporting" color="secondary">Updates {existing.url}</Text>}
        </VStack>
      )}
    </FormDialog>
  )
}
