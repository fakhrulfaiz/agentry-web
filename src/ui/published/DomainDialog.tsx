'use client'

/**
 * A published site's own domain: type it, add the DNS records it shows where the domain was bought, and it says when
 * it works. It looks again every 15 seconds while it is open.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, ClockIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { PublishedDomain, PublishedSite } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { hostName } from '@/publish/hosts'
import { CopyButton } from '@/ui/shared/CopyButton'
import { DefinitionRow } from '@/ui/shared/DefinitionRow'
import { FormDialog } from '@/ui/shared/FormDialog'

const AGAIN_MS = 15_000

export function DomainDialog({ site, onClose }: { site: PublishedSite; onClose(): void }) {
  const [found, setFound] = useState<PublishedDomain | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const take = useCallback(async (work: () => Promise<PublishedDomain>) => {
    try {
      setFound(await work())
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not reach Agentry. Try again.')
    }
  }, [])
  const look = useCallback(() => take(() => api.publishedDomain(site.id)), [take, site.id])
  useEffect(() => { void look() }, [look])

  const waits = found !== null && (found.state === 'waiting' || found.state === 'securing')
  useEffect(() => {
    // Not while something else is sent: an old answer would take the place of the new one.
    if (!waits || busy) return
    const timer = setTimeout(() => { if (!document.hidden) void look() }, AGAIN_MS)
    return () => clearTimeout(timer)
  }, [waits, busy, found, look])

  const set = async (domain: string | null) => {
    setBusy(true)
    await take(() => api.setPublishedDomain(site.id, domain))
    setBusy(false)
  }
  const check = async () => {
    setBusy(true)
    await look()
    setBusy(false)
  }
  const chosen = found?.domain ?? null

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="Your own domain"
      subtitle={site.name}
      isBusy={busy}
      note={found?.state === 'waiting' ? 'New records can take up to a day.' : undefined}
      cancel={{ label: 'Close', onClick: onClose }}
      action={chosen === null
        ? { label: 'Use this domain', isLoading: busy, isDisabled: found === null || typed.trim() === '' }
        : { label: 'Check now', isLoading: busy }}
      onSubmit={(event) => { event.preventDefault(); void (chosen === null ? set(typed) : check()) }}
    >
      <VStack gap={4}>
        {error !== null && <Banner status="error" title={error} />}
        {found === null ? error === null && <Skeleton height={44} />
          : chosen === null ? <TextInput label="Domain" placeholder="shop.example.com" value={typed} onChange={setTyped} hasAutoFocus />
            : (
              <>
                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  {found.state === 'live'
                    ? <Link href={`https://${chosen}/`} target="_blank" rel="noopener noreferrer">{chosen}</Link>
                    : <Text weight="medium">{chosen}</Text>}
                  <HStack gap={2} vAlign="center">
                    <Text type="supporting" color="secondary">{found.state === 'live' ? 'Live' : found.state === 'securing' ? `${hostName(site.destination)} is making the certificate` : 'Waiting for the records'}</Text>
                    <Button label="Remove" size="sm" variant="ghost" isDisabled={busy} onClick={() => void set(null)} />
                  </HStack>
                </HStack>
                {found.reason !== null && <Banner status="warning" title={`${hostName(site.destination)}: ${found.reason}`} />}
                {found.state !== 'live' && (
                  <VStack gap={3}>
                    <Text>Add these DNS records where you bought the domain:</Text>
                    {found.records.map((record) => (
                      <VStack key={`${record.type} ${record.host} ${record.value}`} gap={1} role="group" aria-label={`${record.type} record`}>
                        <DefinitionRow label="Type"><HStack gap={1} vAlign="center" hAlign="end">{record.type}<Icon icon={record.found ? CheckCircleIcon : ClockIcon} size="sm" color={record.found ? 'success' : 'secondary'} label={record.found ? 'Found' : 'Not there yet'} /></HStack></DefinitionRow>
                        <DefinitionRow label="Name"><HStack gap={1} vAlign="center" hAlign="end"><Text type="code">{record.host}</Text><CopyButton text={record.host} label={`Copy name of the ${record.type} record`} /></HStack></DefinitionRow>
                        <DefinitionRow label="Value"><HStack gap={1} vAlign="center" hAlign="end"><Text type="code">{record.value}</Text><CopyButton text={record.value} label={`Copy value of the ${record.type} record`} /></HStack></DefinitionRow>
                      </VStack>
                    ))}
                  </VStack>
                )}
              </>
            )}
      </VStack>
    </FormDialog>
  )
}
